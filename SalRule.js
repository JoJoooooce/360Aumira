var SalRule;

function SalRuleClass() {
    const factory = dashjs.FactoryMaker;
    const SwitchRequest = factory.getClassFactoryByName('SwitchRequest');
    const context = this.context;
    let instance;
    let DashMetrics = factory.getSingletonFactoryByName('DashMetrics');

    // 矩阵数据存储（只加载一次）
    let qualityMatrix = null;
    let isMatrixLoaded = false;
    const MATRIX_URL = 'http://localhost:36001/01_1x6/MAX.json';
    // const MATRIX_URL = 'https://1154843233fb.ngrok-free.app/01_1x6/MAX.json';

    function setup() {
        fetch(MATRIX_URL)
            .then(response => response.json())
            .then(data => {
                qualityMatrix = data.matrix;
                isMatrixLoaded = true;
                console.log('Quality matrix loaded successfully');
            })
            .catch(error => {
                console.error('Failed to load quality matrix:', error);
                isMatrixLoaded = true; // 标记为已加载避免重复尝试
            });
    }

    // 从URL中解析面索引
    function getFaceIndexFromUrl(url) {
        try {
            const faceMatch = url.match(/face(\d+)/);
            return faceMatch ? parseInt(faceMatch[1]) : 0;
        } catch (e) {
            return 0;
        }
    }

    // 从URL中解析segment索引
    function getSegmentIndexFromUrl(url) {
        try {
            const segMatch = url.match(/seg-(\d+)\.m4s/);
            return segMatch ? parseInt(segMatch[1]) : null;
        } catch (e) {
            return null;
        }
    }

    function getMaxIndex(rulesContext) {
        const switchRequest = SwitchRequest(context).create();
        // console.log('Function getMaxIndex called'); // 调试信息

        // 1. 基本验证
        if (!rulesContext || !rulesContext.hasOwnProperty('getMediaInfo') || !rulesContext.hasOwnProperty('getAbrController')) {
            switchRequest.quality = 0;
            switchRequest.reason = 'Invalid context';
            // console.warn('Invalid rulesContext provided');
            return switchRequest;
        }

        const mediaInfo = rulesContext.getMediaInfo();
        const mediaType = mediaInfo.type;
        const abrController = rulesContext.getAbrController();
        // console.log('Media Info:', mediaInfo); // 调试信息

        let dashMetrics = DashMetrics(context).getInstance();
        // const dashMetrics = rulesContext.getDashMetrics();
        // console.log('Dash Metrics:', dashMetrics); // 调试信息

        // 2. 只处理视频类型
        if (mediaType !== "video") {
            return switchRequest;
        }

        // 设置默认的切换请求参数
        switchRequest.quality = 0; // 默认选择第一个码率
        switchRequest.reason = 'Always switching to the saliency bitrate'; // 设置切换原因
        switchRequest.priority = SwitchRequest.PRIORITY.STRONG; // 设置切换优先级为强制

        // 3. 获取比特率列表
        const bitrateList = abrController.getBitrateList(mediaInfo);
        // console.log("Bitrate List:", bitrateList); // 调试信息

        if (!bitrateList || bitrateList.length === 0) {
            switchRequest.quality = 0;
            switchRequest.reason = 'No available bitrates';
            return switchRequest;
        }
        const maxQuality = bitrateList.length - 1;

        // 4. 矩阵未加载时的回退方案
        if (!isMatrixLoaded || !qualityMatrix) {
            switchRequest.quality = maxQuality;
            switchRequest.reason = 'Matrix not loaded, using highest bitrate';
            return switchRequest;
        }

        // 5. 关键改进：使用DashMetrics获取最近的请求信息
        let segmentIndex = null;
        let faceIndex = null;

        // 获取最近的HTTP请求
        // const requests = dashMetrics.getHttpRequests(mediaType);
        let requests = dashMetrics.getHttpRequests(mediaType);

        if (requests && requests.length > 0) {
            // 获取最近的请求URL
            const lastRequest = requests[requests.length - 1];
            const lastUrl = lastRequest.url;

            // 解析面索引
            faceIndex = getFaceIndexFromUrl(lastUrl);

            // 解析segment索引（下一个segment是当前+1）
            const lastSegmentIndex = getSegmentIndexFromUrl(lastUrl);
            if (lastSegmentIndex !== null) {
                segmentIndex = lastSegmentIndex + 1;
            }
        }

        // 6. 回退方案
        if (segmentIndex === null) {
            
            segmentIndex = 0; // 最终回退
            
        }

        // 7. 确保面索引有效
        if (faceIndex < 0 || faceIndex >= qualityMatrix.length) {
            switchRequest.quality = maxQuality;
            switchRequest.reason = `Invalid face index: ${faceIndex}`;
            return switchRequest;
        }

        // 8. 基于矩阵选择质量
        const faceMatrix = qualityMatrix[faceIndex];
        let quality;

        if (segmentIndex < faceMatrix.length) {
            // 矩阵值范围1-4，转换为0-3的索引
            quality = faceMatrix[segmentIndex] - 1;
        } else {
            // 使用最后一列的值
            quality = faceMatrix[faceMatrix.length - 1] - 1;
        }

        // 9. 确保质量在有效范围内
        quality = Math.max(0, Math.min(quality, maxQuality));

        switchRequest.quality = quality;
        switchRequest.reason = `Matrix-based: face ${faceIndex}, segment ${segmentIndex}`;

        // console.log(`[SalRule] Switching to quality ${quality+1} for face ${faceIndex} segment ${segmentIndex}`);
        return switchRequest;
    }

    instance = {
        getMaxIndex: getMaxIndex, // 将 getMaxIndex 方法暴露给外部
    };

    setup();
    return instance;
}

SalRuleClass.__dashjs_factory_name = 'SalRule';
SalRule = dashjs.FactoryMaker.getClassFactory(SalRuleClass);