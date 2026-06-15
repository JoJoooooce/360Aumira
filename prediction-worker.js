// prediction-worker.js
let ortSession = null;

// 初始化ONNX运行时
async function initializeONNX() {
    try {
        // 加载ONNX模型
        const modelUrl = './models/hybrid_track.onnx';
        ortSession = await ort.InferenceSession.create(modelUrl, {
            executionProviders: ['wasm'] // 使用WASM后端
        });

        self.postMessage({ type: 'ready' });
        console.log('[PredictionWorker] ONNX model loaded successfully');
    } catch (error) {
        self.postMessage({
            type: 'error',
            data: { error: `Failed to load ONNX model: ${error.message}` }
        });
    }
}

// 处理预测请求
async function handlePrediction(requestId, predictionData) {
    if (!ortSession) {
        self.postMessage({
            type: 'error',
            data: { error: 'ONNX session not initialized' },
            requestId: requestId
        });
        return;
    }

    try {
        // 准备输入数据
        const feeds = prepareInputTensors(predictionData);

        // 运行推理
        const results = await ortSession.run(feeds);
        const outputName = ortSession.outputNames[0];
        const prediction = results[outputName].data;

        // 发送预测结果
        self.postMessage({
            type: 'prediction',
            data: { prediction: Array.from(prediction) },
            requestId: requestId
        });
    } catch (error) {
        self.postMessage({
            type: 'error',
            data: { error: `Prediction failed: ${error.message}` },
            requestId: requestId
        });
    }
}

function prepareInputTensors(predictionData) {
    // 确保数据形状正确
    const encPos = ensureShape(predictionData.encoder_pos, [1, 5, 3]);
    const encSal = ensureShape(predictionData.encoder_sal, [1, 5, 216, 384, 1]);
    const decPos = ensureShape(predictionData.decoder_pos, [1, 1, 3]);
    const decSal = ensureShape(predictionData.decoder_sal, [1, 5, 216, 384, 1]);

    return {
        enc_pos: new ort.Tensor('float32', flatten(encPos), [1, 5, 3]),
        enc_sal: new ort.Tensor('float32', flatten(encSal), [1, 5, 216, 384, 1]),
        dec_pos: new ort.Tensor('float32', flatten(decPos), [1, 1, 3]),
        dec_sal: new ort.Tensor('float32', flatten(decSal), [1, 5, 216, 384, 1])
    };
}

function ensureShape(data, shape) {
    // 确保数据符合预期形状，不足时填充默认值
    // 实现细节根据具体需求调整
    return data;
}

function flatten(nestedArray) {
    const result = [];

    function flattenArray(arr) {
        for (const item of arr) {
            if (Array.isArray(item)) {
                flattenArray(item);
            } else {
                result.push(item);
            }
        }
    }

    flattenArray(nestedArray);
    return new Float32Array(result);
}

// 监听消息
self.addEventListener('message', async function (event) {
    const { type, data, requestId } = event.data;

    switch (type) {
        case 'init':
            await initializeONNX();
            break;
        case 'predict':
            await handlePrediction(requestId, data);
            break;
    }
});