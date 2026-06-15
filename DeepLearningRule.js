// DeepLearningRule.js
var DeepLearningRule;

function DeepLearningRuleClass() {
    let factory = dashjs.FactoryMaker;
    let SwitchRequest = factory.getClassFactoryByName('SwitchRequest');
    let DashMetrics = factory.getSingletonFactoryByName('DashMetrics');
    let StreamController = factory.getSingletonFactoryByName('StreamController');
    let Debug = factory.getSingletonFactoryByName('Debug');

    let context = this.context;
    let instance, logger;

    // 预测状态管理
    let predictionCache = new Map(); // 缓存预测结果
    let lastPredictionTime = 0;
    let predictionWorker = null;
    let isWorkerReady = false;

    function setup() {
        logger = Debug(context).getInstance().getLogger(instance);
        initializePredictionWorker();
    }

    function initializePredictionWorker() {
        if (typeof Worker !== 'undefined') {
            predictionWorker = new Worker('./prediction-worker.js');

            predictionWorker.onmessage = function (event) {
                const { type, data, requestId } = event.data;

                if (type === 'ready') {
                    isWorkerReady = true;
                    console.log('[DeepLearningRule] Prediction worker ready');
                } else if (type === 'prediction') {
                    // 缓存预测结果
                    predictionCache.set(requestId, {
                        prediction: data.prediction,
                        timestamp: Date.now()
                    });

                    // 清理过期缓存
                    cleanupPredictionCache();
                } else if (type === 'error') {
                    console.error('[DeepLearningRule] Prediction worker error:', data.error);
                }
            };

            predictionWorker.onerror = function (error) {
                console.error('[DeepLearningRule] Worker error:', error);
            };
        } else {
            console.warn('[DeepLearningRule] Web Workers not supported, falling back to main thread');
        }
    }

    function cleanupPredictionCache() {
        const now = Date.now();
        for (let [key, value] of predictionCache.entries()) {
            if (now - value.timestamp > 5000) { // 5秒过期
                predictionCache.delete(key);
            }
        }
    }

    function getBytesLength(request) {
        return request.trace.reduce(function (accumulator, currentByte) {
            return accumulator + currentByte.b[0];
        }, 0);
    }

    function getMaxIndex(rulesContext) {
        const mediaType = rulesContext.getMediaInfo().type;
        if (mediaType !== 'video') {
            return SwitchRequest(context).create();
        }

        const dashMetrics = DashMetrics(context).getInstance();
        const streamController = StreamController(context).getInstance();
        const abrController = rulesContext.getAbrController();
        const switchRequest = SwitchRequest(context).create();

        // 获取Angular scope
        const appElement = document.querySelector('[ng-controller=DashController]');
        const $scope = angular.element(appElement).scope();



        // 检查资源是否已加载
        if (!$scope.resourcesLoaded) {
            console.warn('[DeepLearningRule] Resources not loaded, using fallback strategy');
            return getFallbackQuality(rulesContext, abrController, switchRequest);
        }

        // 获取当前播放器信息
        const currentQuality = abrController.getQualityFor(mediaType, streamController.getActiveStreamInfo().id);
        const info = abrController.getSettings().info;

        // 计算预测时间窗口
        const currentTime = $scope.players[0].time();
        // 调试：显示当前状态
        debugViewportConversion($scope, currentTime);

        const bufferLevel = dashMetrics.getCurrentBufferLevel('video');
        const predictionHorizon = Math.ceil(bufferLevel); // 预测缓存时长

        // 生成请求ID用于缓存
        const requestId = `${info.face}_${info.row}_${info.col}_${Math.floor(currentTime)}`;

        // 获取预测结果（同步或异步）
        const prediction = getViewportPrediction($scope, info, currentTime, predictionHorizon);

        if (prediction) {
            return computeQualityWithPrediction($scope, info, prediction, currentQuality, switchRequest);
        } else {
            // 预测不可用，使用回退策略
            return getFallbackQuality(rulesContext, abrController, switchRequest);
        }
    }

    function getViewportPrediction($scope, info, currentTime, horizon) {
        const cacheKey = `prediction_${Math.floor(currentTime)}_${horizon}`;

        // 检查缓存
        if (predictionCache.has(cacheKey)) {
            const cached = predictionCache.get(cacheKey);
            if (Date.now() - cached.timestamp < 1000) { // 1秒内有效
                return cached.prediction;
            }
        }

        // 准备预测数据
        const predictionData = preparePredictionData($scope, currentTime, horizon);

        if (isWorkerReady && predictionWorker) {
            // 异步预测
            requestAsyncPrediction(cacheKey, predictionData);
            return null; // 本次请求返回null，下次请求可能就有结果了
        } else {
            // 同步预测（主线程）
            return runSyncPrediction(predictionData);
        }
    }

    function preparePredictionData($scope, currentTime, horizon) {
        // 获取历史视口数据（最近M_WINDOW个点）
        const M_WINDOW = 5;
        const H_WINDOW = Math.min(horizon, 5); // 最大预测5秒

        const historicalPositions = [];
        const historicalSaliencies = [];
        const futureSaliencies = [];

        // 获取历史位置数据（从0.2秒间隔的数据中采样）
        for (let i = M_WINDOW - 1; i >= 0; i--) {
            const historicalTime = currentTime - i * 0.2;
            const position = getPositionAtTime($scope, historicalTime);
            const saliency = getSaliencyAtTime($scope, historicalTime);

            if (position && saliency) {
                historicalPositions.push(position);
                historicalSaliencies.push(saliency);
            }
        }

        // 获取未来显著性数据
        for (let i = 1; i <= H_WINDOW; i++) {
            const futureTime = currentTime + i;
            const saliency = getSaliencyAtTime($scope, futureTime);
            if (saliency) {
                futureSaliencies.push(saliency);
            }
        }

        // 当前解码器位置（最后一个历史位置）
        const decoderPosition = historicalPositions.length > 0 ?
            [historicalPositions[historicalPositions.length - 1]] : [[0, 0, 0]];

        return {
            encoder_pos: historicalPositions,
            encoder_sal: historicalSaliencies,
            decoder_pos: decoderPosition,
            decoder_sal: futureSaliencies
        };
    }

    // 在DeepLearningRule.js中添加调试函数
    function debugViewportConversion($scope, currentTime) {
        console.group('🎯 视口数据转换调试');

        // 1. 显示当前视口状态
        console.log('当前视口状态:');
        console.log('- yaw:', $scope.yaw);
        console.log('- pitch:', $scope.pitch);
        console.log('- 当前时间:', currentTime);

        // 2. 显示历史数据
        console.log('历史视口数据:');
        console.log('- center_viewport_x 长度:', $scope.center_viewport_x?.length);
        console.log('- center_viewport_y 长度:', $scope.center_viewport_y?.length);
        console.log('- frame_array 长度:', $scope.frame_array?.length);

        if ($scope.center_viewport_x && $scope.center_viewport_x.length > 0) {
            console.log('- 最近5个x值:', $scope.center_viewport_x.slice(-5));
            console.log('- 最近5个y值:', $scope.center_viewport_y.slice(-5));
            console.log('- 最近5个时间:', $scope.frame_array.slice(-5));
        }

        // 3. 测试坐标转换
        const testYaw = $scope.yaw || 0;
        const testPitch = $scope.pitch || 0;
        const cartesian = sphericalToCartesian(testYaw, testPitch);
        const backToSpherical = cartesianToSpherical(cartesian);

        console.log('坐标转换测试:');
        console.log('- 原始球面坐标:', { yaw: testYaw, pitch: testPitch });
        console.log('- 转换后笛卡尔坐标:', cartesian);
        console.log('- 转换回球面坐标:', backToSpherical);
        console.log('- 转换误差:', {
            yaw: Math.abs(testYaw - backToSpherical[0]),
            pitch: Math.abs(testPitch - backToSpherical[1])
        });

        // 4. 测试面可见性计算
        const visibleFaces = $scope.get_visible_faces(testYaw, testPitch);
        console.log('面可见性计算:');
        console.log('- 可见面:', visibleFaces);

        console.groupEnd();
    }

    // 修改getPositionAtTime函数，添加调试信息
    function getPositionAtTime($scope, time) {
        console.group(`🕒 获取时间 ${time} 的位置数据`);

        // 方法1: 使用当前实时数据（如果可用）
        if (time === Math.floor($scope.players[0]?.time() || 0)) {
            console.log('使用当前实时视口数据');
            const currentYaw = $scope.yaw || 0;
            const currentPitch = $scope.pitch || 0;
            const position = sphericalToCartesian(currentYaw, currentPitch);
            console.log('实时位置:', position);
            console.groupEnd();
            return position;
        }

        // 方法2: 从历史数据中插值
        if ($scope.frame_array && $scope.frame_array.length > 0) {
            console.log('从历史数据插值');

            // 找到最接近的时间点
            let closestIndex = -1;
            let minDiff = Infinity;

            for (let i = 0; i < $scope.frame_array.length; i++) {
                const diff = Math.abs($scope.frame_array[i] - time);
                if (diff < minDiff) {
                    minDiff = diff;
                    closestIndex = i;
                }
            }

            if (closestIndex !== -1 && minDiff < 0.5) { // 0.5秒内认为有效
                const yaw = $scope.center_viewport_x[closestIndex];
                const pitch = $scope.center_viewport_y[closestIndex];
                const position = sphericalToCartesian(yaw, pitch);
                console.log(`使用历史索引 ${closestIndex}, 时间差 ${minDiff.toFixed(3)}s`);
                console.log('历史位置:', position);
                console.groupEnd();
                return position;
            }
        }

        // 方法3: 使用默认值
        console.log('使用默认位置');
        const defaultPosition = [0, 0, 1]; // 看向正前方
        console.groupEnd();
        return defaultPosition;
    }

    function sphericalToCartesian(yaw, pitch) {
        // 与训练数据相同的坐标系转换
        const x = Math.cos(pitch) * Math.sin(yaw);
        const y = Math.sin(pitch);
        const z = Math.cos(pitch) * Math.cos(yaw);
        return [x, y, z];
    }

    function getSaliencyAtTime($scope, time) {
        // 从预加载的显著性数据中获取
        // 假设显著性数据已经按时间索引存储
        const frameIndex = Math.floor(time * 5); // 5fps的显著性数据

        if ($scope.preloadedSaliencyData && $scope.preloadedSaliencyData[frameIndex]) {
            return $scope.preloadedSaliencyData[frameIndex];
        }

        // 返回默认显著性（全零）
        return new Array(216 * 384).fill(0);
    }

    function requestAsyncPrediction(cacheKey, predictionData) {
        if (predictionWorker && isWorkerReady) {
            predictionWorker.postMessage({
                type: 'predict',
                data: predictionData,
                requestId: cacheKey
            });
        }
    }

    function runSyncPrediction(predictionData) {
        // 在主线程中运行预测（可能阻塞）
        try {
            if (window.ortSession && window.ortSession.modelReady) {
                // 准备ONNX模型输入
                const feeds = prepareONNXInput(predictionData);

                // 同步运行推理（注意：这可能阻塞主线程）
                const results = window.ortSession.run(feeds);
                const outputName = window.ortSession.outputNames[0];
                const prediction = results[outputName].data;

                return Array.from(prediction);
            }
        } catch (error) {
            console.error('[DeepLearningRule] Sync prediction failed:', error);
        }
        return null;
    }

    function prepareONNXInput(predictionData) {
        // 将JavaScript数组转换为ONNX需要的Tensor格式
        return {
            enc_pos: new ort.Tensor('float32',
                flattenArray(predictionData.encoder_pos),
                [1, predictionData.encoder_pos.length, 3]
            ),
            enc_sal: new ort.Tensor('float32',
                flattenArray(predictionData.encoder_sal),
                [1, predictionData.encoder_sal.length, 216, 384, 1]
            ),
            dec_pos: new ort.Tensor('float32',
                flattenArray(predictionData.decoder_pos),
                [1, predictionData.decoder_pos.length, 3]
            ),
            dec_sal: new ort.Tensor('float32',
                flattenArray(predictionData.decoder_sal),
                [1, predictionData.decoder_sal.length, 216, 384, 1]
            )
        };
    }

    function flattenArray(nestedArray) {
        // 将嵌套数组展平为Float32Array
        const flat = [];

        function flatten(arr) {
            for (let i = 0; i < arr.length; i++) {
                if (Array.isArray(arr[i])) {
                    flatten(arr[i]);
                } else {
                    flat.push(arr[i]);
                }
            }
        }

        flatten(nestedArray);
        return new Float32Array(flat);
    }

    function computeQualityWithPrediction($scope, info, prediction, currentQuality, switchRequest) {
        // 将预测的3D坐标转换为球面坐标
        const predictedViewport = cartesianToSpherical(prediction);

        // 计算可见面
        const predictedVisibleFaces = $scope.get_visible_faces(
            predictedViewport[0],
            predictedViewport[1]
        );

        const [isFaceVisible, percentageVisible] = isFaceVisibleOnVP(info, predictedVisibleFaces);

        if (isFaceVisible) {
            if (percentageVisible < 0.15) {
                // 部分可见，选择中等质量
                switchRequest.quality = Math.max(0, currentQuality - 1);
                switchRequest.reason = 'Face partially visible, selecting medium quality';
            } else {
                // 完全可见，选择高质量
                switchRequest.quality = currentQuality;
                switchRequest.reason = 'Face fully visible, selecting high quality';
            }
            switchRequest.priority = SwitchRequest.PRIORITY.STRONG;
        } else {
            // 不可见，选择最低质量
            switchRequest.quality = 0;
            switchRequest.reason = 'Face not visible, selecting lowest quality';
            switchRequest.priority = SwitchRequest.PRIORITY.WEAK;
        }

        return switchRequest;
    }

    function cartesianToSpherical(cartesian) {
        // 3D坐标转换为球面坐标
        const [x, y, z] = cartesian;
        const yaw = Math.atan2(x, z);
        const pitch = Math.asin(y / Math.sqrt(x * x + y * y + z * z));
        return [yaw, pitch];
    }

    function isFaceVisibleOnVP(info, center_viewport) {
        let isFaceVisible = false;
        let percentageVisibleFace = 0;

        for (let face in center_viewport) {
            if (face.includes(info.face)) {
                isFaceVisible = true;
                percentageVisibleFace = center_viewport[face];
                break;
            }
        }
        return [isFaceVisible, percentageVisibleFace];
    }

    function getFallbackQuality(rulesContext, abrController, switchRequest) {
        // 回退策略：基于吞吐量的传统ABR
        const dashMetrics = DashMetrics(context).getInstance();
        const requests = dashMetrics.getHttpRequests('video');

        if (!requests || requests.length === 0) {
            switchRequest.quality = 0;
            return switchRequest;
        }

        // 计算最近吞吐量
        let totalBytes = 0;
        let totalTime = 0;
        let count = 0;

        for (let i = requests.length - 1; i >= Math.max(0, requests.length - 5); i--) {
            const request = requests[i];
            if (request._tfinish && request.trequest && request.trace) {
                const bytes = getBytesLength(request);
                const time = (request._tfinish.getTime() - request.trequest.getTime()) / 1000;

                totalBytes += bytes;
                totalTime += time;
                count++;
            }
        }

        if (totalTime > 0 && count > 0) {
            const bandwidth = (totalBytes * 8) / totalTime;
            const quality = calculateQualityFromBandwidth(abrController, bandwidth);
            switchRequest.quality = quality;
            switchRequest.reason = 'Fallback: bandwidth-based decision';
        } else {
            switchRequest.quality = 0;
        }

        return switchRequest;
    }

    function calculateQualityFromBandwidth(abrController, bandwidth) {
        // 基于可用带宽选择质量等级
        const mediaInfo = abrController.getMediaInfo();
        const bitrateList = mediaInfo.bitrateList;

        for (let i = bitrateList.length - 1; i >= 0; i--) {
            if (bandwidth > bitrateList[i].bandwidth * 1.5) {
                return i;
            }
        }
        return 0;
    }

    instance = {
        getMaxIndex: getMaxIndex
    };

    setup();
    return instance;
}

DeepLearningRuleClass.__dashjs_factory_name = 'DeepLearningRule';
DeepLearningRule = dashjs.FactoryMaker.getClassFactory(DeepLearningRuleClass);