/* global dashjs, angular, ort */
// RLRule.js - 基于 ONNX 的强化学习 ABR 规则（三区域：视口/边缘/不可见）

var RLRule;

function RLRuleClass() {
    // ========= dash.js 工厂 =========
    let factory = dashjs.FactoryMaker;
    let SwitchRequest = factory.getClassFactoryByName('SwitchRequest');
    let DashMetrics = factory.getSingletonFactoryByName('DashMetrics');
    let DashManifestModel = factory.getSingletonFactoryByName('DashManifestModel');
    let StreamController = factory.getSingletonFactoryByName('StreamController');
    let Debug = factory.getSingletonFactoryByName('Debug');

    let context = this.context;
    let instance, logger;

    // ========= Angular $scope =========
    const appElement = document.querySelector('[ng-controller=DashController]');
    const $scope = angular.element(appElement).scope();

    // ========= ONNX 模型配置 =========
    const MODEL_URL = './ONNX/model/actor_model.onnx';

    // ========= 训练时的常量（需与训练一致）=========
    const S_INFO = 7;     // 状态维度
    const S_LEN = 8;     // 滚动长度
    const A_DIM = 3;     // 三个区域
    const BITRATE_LEVELS = 6; // 每区域 6 档
    const BUFFER_NORM_FACTOR = 10.0;
    const CHUNK_TIL_VIDEO_END_CAP = 25.0;
    const B_IN_MB = 1000000.0;
    const NUM_FACES = 6;
    const NUM_ROWS = 2;
    const NUM_COLS = 3;
    const MILLISECONDS_IN_SECOND = 1000.0;

    // ========= 全局状态存储（按时间块组织）=========
    const globalState = {
        // 按时间块存储的状态
        chunkStates: new Map(), // chunkIndex -> { throughput: number, downloadTime: number, totalSize: number }

        // 当前时间块的瓦片计数器
        currentChunk: {
            index: -1,
            tileCount: 0,
            totalBytes: 0,
            startTime: null,
            endTime: null
        },

        // 状态历史（用于模型输入）
        stateHistory: {
            throughput: new Array(S_LEN).fill(0),
            downloadTime: new Array(S_LEN).fill(0),
            pointer: 0
        }
    };

    // ========= 规则内部状态（跨 tile 共享）=========
    const session = {
        ortSession: null,    // ONNX Session
        modelReady: false,
        loading: false,      // 正在加载标志
        states: new Map(),   // streamId -> Float32Array(S_INFO*S_LEN)
        lastRegionAction: new Map(),  // streamId -> [vRate, mRate, iRate]，范围 1..6
        lastComputedForSeg: new Map(),// streamId -> { segNo:int, actions:[3] }
        currentChunkActions: new Map(), // chunkIndex -> [vRate, mRate, iRate]
    };

    // 计算缓存
    const computationCache = new Map();

    // 异步加载 ONNX 模型（使用全局预加载的模型）
    async function ensureModelLoaded() {
        if (session.modelReady) return;

        // 如果正在加载，等待加载完成
        if (session.loading) {
            await new Promise(resolve => {
                const check = () => {
                    if (session.modelReady) resolve();
                    else setTimeout(check, 100);
                };
                check();
            });
            return;
        }

        session.loading = true;
        try {
            // 首先尝试使用全局预加载的模型
            if (window.ortSession && window.ortSession.modelReady) {
                session.ortSession = window.ortSession;
                session.modelReady = true;
                console.log('[RLRule] Using preloaded ONNX model');
                session.loading = false;
                return;
            }

            // 如果没有预加载的模型，则自己加载
            console.log('[RLRule] Loading ONNX model locally...');
            session.ortSession = await ort.InferenceSession.create(MODEL_URL, {
                executionProviders: ['wasm']
            });
            session.modelReady = true;
            console.log('[RLRule] ONNX model loaded successfully');

            // 输出模型信息用于调试
            console.log('[RLRule] Model input names:', session.ortSession.inputNames);
            console.log('[RLRule] Model output names:', session.ortSession.outputNames);

        } catch (error) {
            console.error('[RLRule] Failed to load ONNX model:', error);
            session.loading = false;
            throw error;
        }
        session.loading = false;
    }

    function setup() {
        logger = Debug(context).getInstance().getLogger(instance);

        // 预加载模型（如果尚未加载）
        ensureModelLoaded().then(() => {
            logger.debug('[RLRule] ONNX model ready');
        }).catch(error => {
            logger.error('[RLRule] Failed to load model:', error);
        });
    }

    // 取/建滚动状态缓存
    function getStateBuffer(streamId) {
        if (!session.states.has(streamId)) {
            session.states.set(streamId, new Float32Array(S_INFO * S_LEN));
            session.lastRegionAction.set(streamId, [1, 1, 1]);
        }
        return session.states.get(streamId);
    }

    // 将新一帧 state 压入窗口
    function pushState(streamId, stateRowVectors) {
        const buf = getStateBuffer(streamId);

        for (let r = 0; r < S_INFO; r++) {
            // 左移一格
            for (let c = 0; c < S_LEN - 1; c++) {
                buf[r * S_LEN + c] = buf[r * S_LEN + c + 1];
            }

            const rv = stateRowVectors[r];
            if (Array.isArray(rv) && rv.length === BITRATE_LEVELS) {
                // 对于2-4行（区域大小估计），计算平均值
                const avg = rv.reduce((sum, val) => sum + val, 0) / rv.length;
                buf[r * S_LEN + (S_LEN - 1)] = avg;
            } else if (Array.isArray(rv)) {
                // 对于其他数组类型，取第一个值
                buf[r * S_LEN + (S_LEN - 1)] = rv[0] || 0;
            } else {
                buf[r * S_LEN + (S_LEN - 1)] = rv;
            }
        }

        console.log(`[RLRule] Updated state for stream ${streamId}:`,
            Array.from(buf).map(v => v.toFixed(3)));
    }

    // 计算区域大小（使用预加载的瓦片质量数据）
    function calculateRegionSizes(bitRates, chunkIndex) {
        // 首先尝试使用全局预加载的数据
        if (window.tileQualityData) {
            let viewportSize = 0;
            let marginalSize = 0;
            let invisibleSize = 0;

            for (let face = 0; face < NUM_FACES; face++) {
                for (let row = 0; row < NUM_ROWS; row++) {
                    for (let col = 0; col < NUM_COLS; col++) {
                        const tileKey = `${row}x${col}`;
                        const region = getRegionByFixedRule(face, row, col);

                        let rate;
                        if (region === 0) rate = bitRates[0];      // 视口区
                        else if (region === 1) rate = bitRates[1]; // 边缘区
                        else rate = bitRates[2];                   // 不可见区

                        // 获取瓦片大小
                        if (window.tileQualityData[face] &&
                            window.tileQualityData[face][tileKey] &&
                            window.tileQualityData[face][tileKey][rate] &&
                            chunkIndex < window.tileQualityData[face][tileKey][rate].length) {
                            const size = window.tileQualityData[face][tileKey][rate][chunkIndex];

                            if (region === 0) viewportSize += size;
                            else if (region === 1) marginalSize += size;
                            else invisibleSize += size;
                        }
                    }
                }
            }

            // 转换为MB
            return {
                viewport: viewportSize / B_IN_MB,
                marginal: marginalSize / B_IN_MB,
                invisible: invisibleSize / B_IN_MB
            };
        }

        // 如果没有预加载的数据，使用降级策略
        console.warn('[RLRule] Tile quality data not available, using fallback estimation');
        return estimateRegionSizesFallback(bitRates, chunkIndex);
    }

    // 降级策略 - 估算区域大小
    function estimateRegionSizesFallback(bitRates, chunkIndex) {
        // 简单的估算方法
        const totalSize = 2 * 1000000; // 假设每个块大约2MB

        return {
            viewport: totalSize * 0.6 / B_IN_MB,  // 视口区占60%
            marginal: totalSize * 0.3 / B_IN_MB,  // 边缘区占30%
            invisible: totalSize * 0.1 / B_IN_MB  // 不可见区占10%
        };
    }

    // 估算下一块在各档下的区域大小
    function estimateNextRegionSizes(bitrateList, chunkIndex) {
        const viewportSizes = [];
        const marginalSizes = [];
        const invisibleSizes = [];

        for (let i = 0; i < bitrateList.length; i++) {
            const quality = i + 1;
            const sizes = calculateRegionSizes([quality, quality, quality], chunkIndex);
            viewportSizes.push(sizes.viewport);
            marginalSizes.push(sizes.marginal);
            invisibleSizes.push(sizes.invisible);
        }

        return {
            viewport: viewportSizes,
            marginal: marginalSizes,
            invisible: invisibleSizes
        };
    }

    // 解析下一个分片号
    function nextSegmentNumberFromRequests(requests) {
        if (!requests || !requests.length) return null;
        const last = requests[requests.length - 1];
        if (!last || !last.url) return null;
        const m = /seg-(\d+)\.m4s/i.exec(last.url);
        if (!m) return null;
        return parseInt(m[1], 10) + 1;
    }

    // 解析URL获取块号
    function parseChunkNumber(url) {
        const m = /seg-(\d+)\.m4s/i.exec(url);
        if (!m) return -1;
        return parseInt(m[1], 10);
    }

    // 更新全局状态（基于整个时间块的下载）
    function updateGlobalState(chunkIndex, bytes, startTime, endTime) {
        // 如果是新时间块，重置计数器
        if (globalState.currentChunk.index !== chunkIndex) {
            globalState.currentChunk.index = chunkIndex;
            globalState.currentChunk.tileCount = 0;
            globalState.currentChunk.totalBytes = 0;
            globalState.currentChunk.startTime = startTime;
            globalState.currentChunk.endTime = endTime;
        }

        // 更新当前时间块的状态
        globalState.currentChunk.tileCount++;
        globalState.currentChunk.totalBytes += bytes;
        globalState.currentChunk.endTime = Math.max(globalState.currentChunk.endTime, endTime);

        // 如果这是当前时间块的最后一个瓦片，计算整个时间块的状态
        const totalTiles = NUM_FACES * NUM_ROWS * NUM_COLS;
        if (globalState.currentChunk.tileCount >= totalTiles) {
            const downloadTime = (globalState.currentChunk.endTime - globalState.currentChunk.startTime) / 1000.0; // 秒
            const throughput = globalState.currentChunk.totalBytes / downloadTime; // 字节/秒

            // 更新状态历史
            globalState.stateHistory.throughput[globalState.stateHistory.pointer] = throughput / B_IN_MB; // MB/s
            globalState.stateHistory.downloadTime[globalState.stateHistory.pointer] = downloadTime;
            globalState.stateHistory.pointer = (globalState.stateHistory.pointer + 1) % S_LEN;

            // 存储时间块状态
            globalState.chunkStates.set(chunkIndex, {
                throughput: throughput / B_IN_MB, // MB/s
                downloadTime: downloadTime,
                totalSize: globalState.currentChunk.totalBytes
            });

            console.log(`[RLRule] Chunk ${chunkIndex} completed: throughput=${throughput / B_IN_MB} MB/s, downloadTime=${downloadTime}s, totalSize=${globalState.currentChunk.totalBytes} bytes`);
        }
    }

    // 获取历史状态（过去8个时间块）
    function getHistoryState() {
        const throughputHistory = [];
        const downloadTimeHistory = [];

        for (let i = 0; i < S_LEN; i++) {
            const idx = (globalState.stateHistory.pointer + i) % S_LEN;
            throughputHistory.push(globalState.stateHistory.throughput[idx]);
            downloadTimeHistory.push(globalState.stateHistory.downloadTime[idx]);
        }

        return {
            throughput: throughputHistory,
            downloadTime: downloadTimeHistory
        };
    }

    // 运行 ONNX 模型
    async function runActor(streamId, stateVec) {
        try {
            await ensureModelLoaded();

            // 检查 ONNX 会话是否已正确加载
            if (!session.ortSession || !session.ortSession.inputNames || !session.ortSession.inputNames.length) {
                console.error('[RLRule] ONNX session not properly loaded');
                return fallbackStrategy();
            }

            let input;
            let feeds = {};

            // 根据 Netron 分析，我们知道输入形状应该是 [batch_size, S_INFO, S_LEN]
            input = new ort.Tensor('float32', stateVec, [1, S_INFO, S_LEN]);

            feeds[session.ortSession.inputNames[0]] = input;

            const out = await session.ortSession.run(feeds);

            // 获取输出 - 使用第一个输出
            const outputName = session.ortSession.outputNames[0];
            const outputData = out[outputName].data;

            console.log('[RLRule] Model output:', Array.from(outputData).map(v => v.toFixed(3)));

            // 处理输出 - 根据 Netron 分析，输出形状是 [batch_size, 18]
            // 这应该对应于 3 个区域 × 6 个动作
            const actions = [];
            for (let region = 0; region < A_DIM; region++) {
                let maxProb = -Infinity;
                let bestAction = 0;

                for (let action = 0; action < BITRATE_LEVELS; action++) {
                    const index = region * BITRATE_LEVELS + action;
                    const prob = outputData[index];

                    if (prob > maxProb) {
                        maxProb = prob;
                        bestAction = action;
                    }
                }

                actions.push(bestAction + 1);
            }

            session.lastRegionAction.set(streamId, actions);
            return actions;
        } catch (error) {
            console.error('[RLRule] Model inference error:', error);
            return fallbackStrategy();
        }
    }

    // 降级策略
    function fallbackStrategy() {
        return [3, 2, 1];
    }

    // 解析URL获取面、行、列信息
    function parseSegmentUrl(url) {
        // 示例URL: http://localhost:36001/01_6x6/face0/tile_0x1/output/video/vp09/2/seg-1.m4s
        const faceMatch = url.match(/face(\d+)/);
        const tileMatch = url.match(/tile_(\d+)x(\d+)/);

        if (!faceMatch || !tileMatch) {
            console.warn('[RLRule] Cannot parse face or tile from URL:', url);
            return { face: -1, row: -1, col: -1 };
        }

        return {
            face: parseInt(faceMatch[1]),
            row: parseInt(tileMatch[1]),
            col: parseInt(tileMatch[2])
        };
    }

    // 根据固定规则确定区域
    function getRegionByFixedRule(face, row, col) {
        // 视口区 (0): 4面(索引4), 0-1行, 0-1列
        if (face === 4 && row >= 0 && row <= 1 && col >= 0 && col <= 1) {
            return 0;
        }

        // 边缘区 (1):
        // 1. 4面(索引4), 0-1行, 2列
        if (face === 4 && row >= 0 && row <= 1 && col === 2) {
            return 1;
        }

        // 2. 0面(索引0), 0行, 所有列
        if (face === 0 && row === 0) {
            return 1;
        }

        // 3. 1面(索引1), 1行, 所有列
        if (face === 1 && row === 1) {
            return 1;
        }

        // 不可见区 (2): 其他所有情况
        return 2;
    }

    // ========== 规则主体 ==========
    async function getMaxIndex(rulesContext) {
        const switchRequest = SwitchRequest(context).create();
        const mediaType = rulesContext.getMediaInfo().type;
        if (mediaType !== 'video') return switchRequest;

        const dashMetrics = DashMetrics(context).getInstance();
        const dashManifest = DashManifestModel(context).getInstance();
        const streamController = StreamController(context).getInstance();
        const abrController = rulesContext.getAbrController();
        const streamId = streamController.getActiveStreamInfo().id;
        const repInfo = rulesContext.getRepresentationInfo();
        const mediaInfo = rulesContext.getMediaInfo();

        // 获取请求列表
        const reqs = dashMetrics.getHttpRequests('video');
        const lastReq = reqs && reqs.length > 0 ? reqs[reqs.length - 1] : null;

        if (!lastReq) return switchRequest;

        // 解析当前请求的块号
        const currentChunk = parseChunkNumber(lastReq.url);
        if (currentChunk === -1) return switchRequest;

        // 更新全局状态（基于整个时间块的下载）
        if (lastReq._tfinish && lastReq.tresponse && lastReq.trace) {
            const bytes = lastReq.trace.reduce((a, b) => a + (b.b ? b.b[0] : 0), 0);
            const startTime = lastReq.tresponse.getTime();
            const endTime = lastReq._tfinish.getTime();

            updateGlobalState(currentChunk, bytes, startTime, endTime);
        }

        // 检查缓存 - 按时间块缓存
        const cacheKey = `${streamId}_${currentChunk}`;
        if (computationCache.has(cacheKey)) {
            return computationCache.get(cacheKey);
        }

        const bitrateList = abrController.getBitrateList(mediaInfo);
        if (!bitrateList || !bitrateList.length) return switchRequest;

        const segDurationSec = repInfo && repInfo.fragmentDuration ? repInfo.fragmentDuration : 1.0;

        // 解析URL获取面、行、列信息
        const { face, row, col } = parseSegmentUrl(lastReq.url);
        console.log(`[RLRule] Parsed from URL: face=${face}, row=${row}, col=${col}`);

        // 根据固定规则确定区域
        const region = getRegionByFixedRule(face, row, col);
        console.log(`[RLRule] Region by fixed rule:`, region);

        // 获取历史状态（过去8个时间块）
        const historyState = getHistoryState();
        const throughputMBps = historyState.throughput[historyState.throughput.length - 1] || 0;
        const lastDownloadSec = historyState.downloadTime[historyState.downloadTime.length - 1] || 0;

        // 估算下一个块的区域大小
        const nextChunk = currentChunk + 1;
        const nextRegionSizes = estimateNextRegionSizes(bitrateList, nextChunk);

        const lastActs = session.lastRegionAction.get(streamId) || [1, 1, 1];
        const normLastActs = lastActs.map(a => (a - 1) / (BITRATE_LEVELS - 1));

        const bufferSec = DashMetrics(context).getInstance().getCurrentBufferLevel('video') || 0;
        const remain = 10;

        // 构建状态行
        const stateRows = [
            throughputMBps / 10.0,                 // [0] 吞吐量归一化
            lastDownloadSec / 10.0,                // [1] 下载时间归一化
            nextRegionSizes.viewport,              // [2] 视口区6档大小
            nextRegionSizes.marginal,              // [3] 边缘区6档大小
            nextRegionSizes.invisible,             // [4] 不可见区6档大小
            normLastActs,                          // [5] 上一动作归一化
            [bufferSec / BUFFER_NORM_FACTOR, Math.min(remain / CHUNK_TIL_VIDEO_END_CAP, 1.0)] // [6] 缓冲区和剩余分片
        ];

        // 确保状态值有效
        for (let i = 0; i < stateRows.length; i++) {
            if (Array.isArray(stateRows[i])) {
                for (let j = 0; j < stateRows[i].length; j++) {
                    if (isNaN(stateRows[i][j]) || !isFinite(stateRows[i][j])) {
                        stateRows[i][j] = 0;
                    }
                }
            } else if (isNaN(stateRows[i]) || !isFinite(stateRows[i])) {
                stateRows[i] = 0;
            }
        }

        pushState(streamId, stateRows);
        const flatState = getStateBuffer(streamId);

        // 分片级别去重
        const lastTag = session.lastComputedForSeg.get(streamId);
        let regionActions;

        if (lastTag && lastTag.segNo === currentChunk) {
            regionActions = lastTag.actions;
        } else {
            try {
                regionActions = await runActor(streamId, flatState);
            } catch (e) {
                const curBWbps = throughputMBps * 1000000.0 * 8.0;
                let fallback = 1;
                for (let i = 0; i < bitrateList.length; i++) {
                    const b = bitrateList[i].bandwidth || bitrateList[i].bitrate || 0;
                    if (b <= curBWbps) fallback = i + 1;
                }
                regionActions = [fallback, Math.max(1, fallback - 1), 1];
            }
            session.lastComputedForSeg.set(streamId, { segNo: currentChunk, actions: regionActions });
        }

        console.log(`[RLRule] regionActions=`, regionActions);

        // 将区域决策映射到当前 tile
        const info = abrController.getSettings().info;
        console.log(`[RLRule] current tile info=`, info);

        // 使用从URL解析的区域而不是预测的区域
        const chosenRate = regionActions[region];
        const qualityIndex = Math.max(0, Math.min(bitrateList.length - 1, chosenRate - 1));

        switchRequest.quality = qualityIndex;
        console.log(`[RLRule] face=${face} region=${region} -> qualityIndex=${qualityIndex}`);
        switchRequest.priority = SwitchRequest.PRIORITY.STRONG;
        switchRequest.reason = 'RLRule: region-aware action from ONNX policy';

        // 缓存结果
        computationCache.set(cacheKey, switchRequest);
        setTimeout(() => {
            computationCache.delete(cacheKey);
        }, 1000);

        return switchRequest;
    }

    instance = { getMaxIndex };
    setup();
    return instance;
}

RLRuleClass.__dashjs_factory_name = 'RLRule';
RLRule = dashjs.FactoryMaker.getClassFactory(RLRuleClass);