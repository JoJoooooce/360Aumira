// ========== 全局变量和函数定义 ==========
const TILE_BASE_URL = 'http://localhost:36003/01_6x6/video_size_tiled';
const NUM_FACES = 6;
const NUM_ROWS = 2;
const NUM_COLS = 3;
const NUM_QUALITIES = 6;
const NUM_CHUNKS = 25;
const B_IN_MB = 1000000.0;

// 全局变量存储瓦片质量数据
window.tileQualityData = null;

// 加载瓦片质量数据的函数
async function loadTileQualityData() {
    if (window.tileQualityData) return window.tileQualityData;

    console.log('[Main] Loading tile quality data...');
    const data = {};

    try {
        for (let face = 0; face < NUM_FACES; face++) {
            data[face] = {};

            for (let row = 0; row < NUM_ROWS; row++) {
                for (let col = 0; col < NUM_COLS; col++) {
                    const tileKey = `${row}x${col}`;
                    data[face][tileKey] = {};

                    for (let quality = 1; quality <= NUM_QUALITIES; quality++) {
                        const url = `${TILE_BASE_URL}/face${face}_tile${tileKey}_quality${quality}.txt`;
                        const response = await fetch(url);
                        const text = await response.text();
                        const sizes = text.trim().split('\n').map(size => parseInt(size, 10));
                        data[face][tileKey][quality] = sizes;
                    }
                }
            }
        }

        window.tileQualityData = data;
        console.log('[Main] Tile quality data loaded successfully');
        return data;
    } catch (error) {
        console.error('[Main] Failed to load tile quality data:', error);
        throw error;
    }
}

// 确保ONNX模型已加载
async function ensureModelLoaded() {
    if (window.ortSession && window.ortSession.modelReady) return;

    console.log('[Main] Loading ONNX model...');
    try {
        const MODEL_URL = 'http://localhost:36003/ONNX/model/hybrid_track.onnx';
        console.log('[Main] Model URL:', MODEL_URL);

        // Log fetch attempt
        const response = await fetch(MODEL_URL);
        console.log('[Main] Response status:', response.status);

        if (!response.ok) {
            throw new Error(`Failed to fetch model: ${response.statusText}`);
        }

        window.ortSession = await ort.InferenceSession.create(MODEL_URL, {
            executionProviders: ['wasm']
        });
        window.ortSession.modelReady = true;
        console.log('[Main] ONNX model loaded successfully');
    } catch (error) {
        console.error('[Main] Failed to load ONNX model:', error);
        throw error;
    }
}


var app = angular.module('myapp', [
    'ngRoute'
]);


// Definindo Rotas
app.config(function ($routeProvider, $locationProvider) {
    // Utilizando o HTML5 History API

    $routeProvider
        .when('/', {
            templateUrl: 'pages/home.html',
            controller: 'HomeController'
        })
        .when('/about', {
            templateUrl: 'pages/about.html',
            controller: 'AboutController'
        })
        .when('/contact', {
            templateUrl: 'pages/contact.html',
            controller: 'ContactController'
        })
        .when('/player', {
            templateUrl: 'pages/player.html',
            controller: 'DashController'
        })
});


app.controller('HomeController', function ($scope) {
    $scope.message = 'Routing pages with ngRoute is damn awesome!';
});

app.controller('AboutController', function ($scope) {
    $scope.message = 'You can see more about ngRoute in the oficial website.';
});

app.controller('ContactController', function ($scope) {
    $scope.message = 'No. :P';
});

app.controller('DashController', ['$scope', '$interval', '$timeout', function ($scope, $interval, $timeout) {
    //$interval(function () {}, 1);

    // 在控制器顶部添加预加载状态变量
    $scope.resourcesLoaded = false;
    $scope.loadingProgress = 0;
    $scope.loadingMessage = "准备加载资源...";

    // 在控制器中添加预加载显著性数据
    $scope.preloadedSaliencyData = null;

    // 修改预加载函数
    $scope.preloadResources = async function () {
        try {
            $scope.loadingMessage = "正在加载显著性数据...";


            // 预加载显著性数据
            await $scope.preloadSaliencyData();
            $scope.loadingProgress = 30;


            $scope.loadingMessage = "正在加载瓦片质量数据...";
            await loadTileQualityData();
            $scope.loadingProgress = 60;


            $scope.loadingMessage = "正在加载ONNX模型...";
            await ensureModelLoaded();
            $scope.loadingProgress = 100;


            $scope.resourcesLoaded = true;
            $scope.loadingMessage = "资源加载完成!";

            // 只在最后调用一次 $apply 来更新视图
            if (!$scope.$$phase) {
                $scope.$apply();
            }
        } catch (error) {
            console.error('资源加载失败:', error);
            $scope.loadingMessage = "资源加载失败: " + error.message;
            // 错误情况下也只调用一次 $apply
            if (!$scope.$$phase) {
                $scope.$apply();
            }
        }
    };

    // 简单高效的显著性数据解码
    function decodeSimpleSaliency(frameData) {
        const width = frameData.shape[1] || 384;
        const height = frameData.shape[0] || 216;
        const totalPixels = width * height;

        // 创建全零数组
        const saliencyMap = new Array(totalPixels).fill(0);

        // 如果有非零数据，填充它们
        if (frameData.non_zero_indices && frameData.non_zero_values) {
            const indices = frameData.non_zero_indices;
            const values = frameData.non_zero_values;

            for (let i = 0; i < indices.length; i++) {
                saliencyMap[indices[i]] = values[i];
            }
        }

        return saliencyMap;
    }

    // 预加载显著性数据
    $scope.preloadSaliencyData = async function () {
        try {
            const videoId = $scope.contents.videoId || '01';
            console.log(`正在加载视频 ${videoId} 的显著性数据...`);

            // 构建URL - 指向saliency_JavaScript文件夹
            const saliencyUrl = `http://localhost:36003/saliency/${videoId}/${videoId}.json`;

            const response = await fetch(saliencyUrl);
            if (response.ok) {
                const data = await response.json();

                if (data.format === 'simple_sparse') {
                    $scope.saliencyData = data;
                    $scope.saliencyFormat = 'simple_sparse';

                    const frameCount = Object.keys(data.frames).length;
                    console.log(`视频 ${videoId} 的显著性数据加载完成，共 ${frameCount} 帧`);
                    console.log(`数据格式: ${data.format}, 阈值: ${data.threshold}`);

                    return;
                } else {
                    throw new Error(`未知的数据格式: ${data.format}`);
                }
            } else {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

        } catch (error) {
            console.warn('显著性数据预加载失败:', error);

            // 使用默认数据
            $scope.saliencyData = generateDefaultSaliencyData();
            $scope.saliencyFormat = 'default';
        }
    };

    // 生成默认显著性数据
    function generateDefaultSaliencyData() {
        const defaultData = {
            format: 'default',
            frames: {}
        };

        const numFrames = 300;
        const width = 384, height = 216;

        for (let i = 0; i < numFrames; i++) {
            defaultData.frames[i.toString()] = {
                shape: [height, width],
                non_zero_indices: [],
                non_zero_values: []
            };
        }

        return defaultData;
    }

    // 获取指定时间的显著性数据
    function getSaliencyAtTime($scope, time) {
        if (!$scope.saliencyData || !$scope.saliencyData.frames) {
            return new Array(216 * 384).fill(0);
        }

        // 计算帧索引
        const frameIndex = Math.floor(time / 0.2).toString();
        const frameData = $scope.saliencyData.frames[frameIndex];

        if (frameData) {
            if ($scope.saliencyFormat === 'simple_sparse') {
                return decodeSimpleSaliency(frameData);
            } else {
                // 默认格式
                return new Array(216 * 384).fill(0);
            }
        } else {
            console.warn(`显著性数据帧 ${frameIndex} 不存在，使用默认值`);
            return new Array(216 * 384).fill(0);
        }
    }

    // 性能测试函数
    function testDecodePerformance() {
        if (!$scope.saliencyData || !$scope.saliencyData.frames) {
            console.log('没有显著性数据可用于测试');
            return;
        }

        const testFrames = 100;
        const frameKeys = Object.keys($scope.saliencyData.frames);

        if (frameKeys.length === 0) {
            console.log('没有帧数据可用于测试');
            return;
        }

        const sampleFrame = $scope.saliencyData.frames[frameKeys[0]];

        console.time(`简单格式解码 ${testFrames} 帧`);
        for (let i = 0; i < testFrames; i++) {
            decodeSimpleSaliency(sampleFrame);
        }
        console.timeEnd(`简单格式解码 ${testFrames} 帧`);

        // 输出帧信息
        console.log(`样本帧信息: ${sampleFrame.non_zero_indices.length} 个非零值`);
    }



    // 修改控制器初始化部分的预加载调用
    // 在控制器初始化时开始预加载资源，但使用 $timeout 来避免 digest 冲突
    // $timeout(function () {
    //     $scope.preloadResources();
    // }, 0);


    // 在控制器顶部导入配置
    //// 全局变量存储
    $scope.players = [];  // 播放器的容器，便于操作它们。
    $scope.playerCount = 0;
    // 在播放开始时由动态编辑文件填充的值
    $scope.videoFrameRate = 0;
    $scope.frameNumber = 0;
    $scope.buffer_empty_flag = [];  // 播放器的标志，显示播放器是否被冻结。
    $scope.lon = 90, $scope.lat = 0;  // 球面坐标中的经度和纬度。
    $scope.pointerX, $scope.pointerY;  // 鼠标点击的位置
    $scope.contents = {};  // 来自 JSON 文件的内容
    $scope.startupTime = new Date().getTime();  // 初始化启动时间
    $scope.totalQOE = 0;  // 计算所有播放瓦片的 QoE
    $scope.viewerQOE = 0;  // 计算视场内瓦片的 QoE
    $scope.contentQOE = 0;  // 计算视场内带内容瓦片的 QoE

    $scope.player_ready = 0;

    $scope.auto_play_vr = false; // 设置当视频准备好时自动进入 VR 模式

    $scope.json_output = [];
    $scope.download_started = false;

    $scope.normalizedTime = 0;  // 将最快的媒体播放器时间线设置为标准化时间
    $scope.totalThroughput = 0;  // 来自监控monitor的数据
    $scope.playerBufferLength = [];  // 来自监控的数据
    $scope.playerAverageThroughput = [];  // 来自监控的数据
    $scope.playerTime = [];  // 来自监控的数据
    $scope.playerDownloadingQuality = [];  // 来自监控的数据
    $scope.playerFOVScore = [];  // 来自监控的数据
    $scope.playerContentScore = [];  // 来自监控的数据
    $scope.playerPastDownloadingQuality = [];  // 来自监控的 playerDownloadingQuality 数据
    $scope.playerCatchUp = [];  // 来自播放控制器的数据
    $scope.playerDivation = [];  // 来自 QoE 计算的数据

    $scope.playerBitrateList = [];  // 来自比特率列表的数据
    $scope.requestList = [];  // 来自所有 HTTP 请求的数据
    $scope.ssresults = {};  // 来自内容分析 CSV 文件的数据


    $scope.selectedItem = {  // 保存选定的媒体源
        type: "json",
        value: "http://localhost:36003/01_6x6/01.json"

        // value: "https://1154843233fb.ngrok-free.app/01_12x6/01_ngrok.json"
    };
    $scope.optionButton = "Show Options";  // 保存选项按钮的状态
    $scope.selectedRule = "FOVEditRule";  // 保存选定的媒体源
    $scope.stats = [];  // 保存需要放入图表的所有统计数据
    $scope.chartData_quality = [];  // 保存需要放入图表的质量数据
    $scope.chartData_buffer = [];  // 保存需要放入图表的缓冲数据
    $scope.chartData_throughput = [];  // 保存需要放入图表的吞吐量数据

    function generateDistinctColors(count) {
        const colors = [];
        const hueStep = 360 / count;

        for (let i = 0; i < count; i++) {
            const hue = Math.floor(i * hueStep);
            colors.push(`hsl(${hue}, 70%, 60%)`);
        }

        return colors;
    }

    // 改为动态生成
    $scope.chartState = { quality: {}, buffer: {}, throughput: {} };

    // 生成 36 个视频播放器 + 1 个音频播放器
    const videoColors = generateDistinctColors(36); // 生成36种不同颜色
    const audioColor = '#1100ff';

    // 为三种数据类型初始化
    ['quality', 'buffer', 'throughput'].forEach(type => {
        // 添加视频播放器
        for (let i = 0; i < 36; i++) {
            $scope.chartState[type][`video_${i}`] = {
                data: [],
                color: videoColors[i],
                label: `video_${i}`
            };
        }

        // 添加音频播放器
        $scope.chartState[type]['audio'] = {
            data: [],
            color: audioColor,
            label: 'audio'
        };
    });


    //// 全局变量（灵活）
    $scope.mycanvas = {  // [用于捕获每一帧] 设置画布的宽度和高度
        "width": "120",
        "height": "120"
    };
    $scope.drawmycanvas = {  // [用于捕获每一帧] 设置捕获图片的宽度和高度
        "width": "300",
        "height": "150"
    };
    $scope.requestDuration = 3000;  // [用于计算总吞吐量] 设置我们考虑的持续时间（毫秒）
    $scope.requestLayBack = 0;  // [用于计算总吞吐量] 设置避免正在进行的请求的延迟时间（毫秒）
    $scope.rotateRatio = 0.1148;  // [用于聚焦视场] 设置切换视角时旋转的比例
    $scope.playerBufferToKeep = 3;  // [用于初始化媒体播放器] 允许您修改保存在源缓冲区中的缓冲区时间（秒）
    $scope.playerStableBufferTime = 3;  // [用于初始化媒体播放器] 启动/跳转后内部缓冲目标的时间（非最高质量）
    $scope.playerBufferTimeAtTopQuality = 3;  // [用于初始化媒体播放器] 播放最高质量时内部缓冲目标的时间
    $scope.playerMinDrift = 0.02;  // [用于初始化媒体播放器] 允许的最小延迟偏差
    $scope.lambdaQOE = 1.0;  // [用于计算QoE] 质量切换常数的值
    $scope.miuQOE = 4.3;  // [用于计算QoE] 卡顿权重
    $scope.omegaQOE = 4.3;  // [用于计算QoE] 内容权重
    $scope.qQOE = 'log';  // [用于计算QoE] 将分块比特率转换为用户感知质量的映射函数（线性 || 对数）
    $scope.a1QOE = 0.7;  // [用于计算QoE] Zone 1 质量的影响
    $scope.a2QOE = 0.3;  // [用于计算QoE] Zone 2 质量的影响
    $scope.a3QOE = 0.0;  // [用于计算QoE] Zone 3 质量的影响
    $scope.content_curTile_bias = 0.1;  // [用于计算QoE] 用于计算内容得分的瓦片偏差
    $scope.availableStreams = [  // [用于设置媒体源] 所有可用的预设媒体源
        {
            name: "LVOD",
            json: "http://localhost/CMPVP907/aframeVP907.json",
        },
        {
            name: "SVOD",
            json: "http://115.156.159.94:8800/CMPVP907/aframeVP907.json",
        },
        {
            name: "LIVE",
            json: "http://222.20.77.111/dash/default.json",
        },
        {
            name: "BUNNY",
            url: "https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd"
        }
    ];
    //IMPORTANT - ABR 规则列表
    $scope.rules = ["FOVRule", "HighestBitrateRule", "LowestBitrateRule", "FOVEditRule", "DefaultRule", "SalRule", "SalFOVRule", "RLRule", "DeepLearningRule"];  // [用于设置 ABR 规则] 所有可用的预设 ABR 规则
    $scope.chartOptions = {  // [用于绘制图表] 设置图表的样式
        legend: {
            labelBoxBorderColor: '#ffffff',
            placement: 'outsideGrid',
            container: '#legend-wrapper',
            // labelFormatter: function (label, series) {
            //     return '<div  style="cursor: pointer;" id="' + series.type + '.' + series.id + '" onclick="legendLabelClickHandler(this)">' + label + '</div>';
            // }
        },
        series: {
            lines: {
                show: true,
                lineWidth: 2,
                shadowSize: 1,
                steps: false,
                fill: false,
            },
            points: {
                radius: 4,
                fill: true,
                show: true
            }
        },
        grid: {
            clickable: false,
            hoverable: false,
            autoHighlight: true,
            color: '#136bfb',
            backgroundColor: '#ffffff'
        },
        axisLabels: {
            position: 'left'
        },
        xaxis: {
            tickFormatter: function tickFormatter(value) {
                return $scope.players[0].convertToTimeCode(value);
            },
            tickDecimals: 0,
            color: '#136bfb',
            alignTicksWithAxis: 1
        },
        yaxis: {
            min: 0,
            tickLength: 0,
            tickDecimals: 0,
            color: '#136bfb',
            position: 'right',
            axisLabelPadding: 20,
        },
        yaxes: []
    };
    $scope.maxPointsToChart = 30;  // [用于绘制图表] 设置图表上显示的最大点数
    $scope.IntervalOfSetNormalizedTime = 10;  // [用于设置间隔] 将最快的媒体播放器时间线设置为标准化时间
    $scope.IntervalOfDynamicEdit = 10; // [用于设置间隔] 设置与标准化时间相同的间隔以保持同步
    $scope.IntervalOfComputetotalThroughput = 1000;  // [用于设置间隔] 根据最近的 HTTP 请求计算总吞吐量
    $scope.IntervalOfComputeQoE = 1000;  // [用于设置间隔] 计算 QoE
    $scope.IntervalOfUpdateStats = 100;  // [用于设置间隔] 在监视器中显示数据
    $scope.IntervalOfUpdateFigures = 1000;  // [用于设置间隔] 在图表中显示数据
    $scope.IntervalOfCaptures = 500;  // [用于设置间隔] 从媒体播放器捕获图片

    $scope.center_viewport_x = []; // 存储视口中心 x 轴的数组，样本大小在 viewportUtils.js 中定义
    $scope.center_viewport_y = []; // 存储视口中心 y 轴的数组，样本大小在 viewportUtils.js 中定义
    $scope.frame_array = []; // 存储时间数组，样本大小在 viewportUtils.js 中定义
    $scope.current_center_viewport_x = 0; // 当前视口中心的 x 坐标
    $scope.current_center_viewport_y = 0; // 当前视口中心的 y 坐标
    $scope.yaw = 0; // 偏航角
    $scope.pitch = 0; // 俯仰角
    $scope.hasEditScheduledValue = false; // 是否有编辑计划的标志
    $scope.editHappenedValue = false; // 是否发生编辑的标志
    $scope.radiansRotationValue = 0; // 旋转的弧度值
    $scope.editTypeValue = "null"; // 编辑类型的值

    // 根据是否使用 ridge 输入，使用线性回归或岭回归
    $scope.predict_center_viewport = function (prediction_frame, ridge = false) {
        // 如果 ridge 输入为 true，则执行岭回归
        // 使用 lambda 作为岭回归的常量
        //############## 线性回归 ##############//

        function linear_function(a, b, x) {
            return a * x + b;
        }

        function linearRegression(y, x) {
            // 定义线性回归函数，计算回归的斜率和截距
            var lr = {}; // 存储回归结果
            var n = y.length; // 数据点数量
            var sum_x = 0; // x 的总和
            var sum_y = 0; // y 的总和
            var sum_xy = 0; // x*y 的总和
            var sum_xx = 0; // x^2 的总和
            var sum_yy = 0; // y^2 的总和
            var lambda = 0; // 岭回归的常量

            for (var i = 0; i < y.length; i++) {
                // 遍历数据点，计算各项总和
                sum_x += x[i];
                sum_y += y[i];
                sum_xy += (x[i] * y[i]);
                sum_xx += (x[i] * x[i]);
                sum_yy += (y[i] * y[i]);
            }

            if (ridge) {
                // 使用一个 lambda，其值始终为 sum_xx 变量的 5%，以便在表达式值增加时能够跟随变化；
                lambda = sum_xx * 0.05;
            }
            lr['slope'] = (n * sum_xy - sum_x * sum_y) / (n * (sum_xx + lambda) - sum_x * sum_x);        // 计算回归斜率
            lr['intercept'] = ((sum_xx + lambda) * sum_y - sum_x * sum_xy) / (n * (sum_xx + lambda) - sum_x * sum_x)        // 计算回归截距
            // lr['intercept'] = (sum_y - lr.slope * sum_x)/n;
            // lr['r2'] = Math.pow((n*sum_xy - sum_x*sum_y)/Math.sqrt((n*sum_xx-sum_x*sum_x)*(n*sum_yy-sum_y*sum_y)),2);
            return lr;
        }

        function convert_normalized_to_radians(cvp_norm) {        // 将归一化值转换为弧度值
            return 2 * Math.PI * cvp_norm - Math.PI;
        };

        function convert_radians_to_normalized_from_array(cvp_radians) {        // 将弧度数组转换为归一化值数组
            return cvp_radians.map(cvp => cvp / (2 * Math.PI) + 0.5);
        };

        if ($scope.frame_array.length < $scope.videoFrameRate)        // 如果帧数组长度小于视频帧率，直接返回
            return;

        lr_width = linearRegression(convert_radians_to_normalized_from_array($scope.center_viewport_x), $scope.frame_array);    // 对视口的 x 坐标进行线性回归

        lr_height = linearRegression(convert_radians_to_normalized_from_array($scope.center_viewport_y), $scope.frame_array);    // 对视口的 y 坐标进行线性回归

        new_yaw = linear_function(lr_width.slope, lr_width.intercept, $scope.frame_array[$scope.frame_array.length - 1] + prediction_frame);    // 使用线性函数预测新的 yaw 值
        new_pitch = linear_function(lr_height.slope, lr_height.intercept, $scope.frame_array[$scope.frame_array.length - 1] + prediction_frame);    // 使用线性函数预测新的 pitch 值

        new_yaw = convert_normalized_to_radians(new_yaw);    // 将预测的 yaw 值从归一化转换为弧度
        new_pitch = convert_normalized_to_radians(new_pitch);    // 将预测的 pitch 值从归一化转换为弧度

        if (new_yaw > Math.PI) {        // 如果 yaw 超过 π，进行调整
            new_yaw = -Math.PI + new_yaw % Math.PI;
        }
        else if (new_yaw < -Math.PI) {        // 如果 yaw 小于 -π，进行调整
            new_yaw = Math.PI + new_yaw % Math.PI;
        }

        if (new_pitch > Math.PI) {        // 如果 pitch 超过 π，进行调整
            new_pitch = new_pitch - Math.floor(new_pitch / Math.PI) * Math.PI;
        }
        else if (new_pitch < -Math.PI) {        // 如果 pitch 小于 -π，进行调整
            new_pitch = new_pitch + Math.floor(new_pitch / Math.PI) * Math.PI;
        }

        return [new_yaw, new_pitch];    // 返回预测的 yaw 和 pitch 值
    }




    $scope.get_visible_faces = function (cvp_x_radians, cvp_y_radians) {
        var frameObj = document.getElementById('frame'); // 获取页面中 ID 为 'frame' 的元素
        var scene = frameObj.contentWindow.document.querySelector('a-scene'); // 获取嵌入的 A-Frame 场景
        var camera = scene.camera; // 获取场景中的相机对象
        var camera_reference = scene.children[2]; // 获取场景中的第三个子元素（假设是相机参考对象）

        let faceStructureModified = camera_reference.faceStructure; // 获取相机参考对象的面结构（可能已被修改）
        var visibleObjects = {}; // 初始化一个空对象，用于存储可见的面

        if (camera && faceStructureModified) { // 如果相机和面结构存在
            camera.updateMatrix(); // 更新相机的矩阵
            camera.updateMatrixWorld(); // 更新相机的世界矩阵

            // 复制当前相机以模拟旋转，确保原始相机不受影响
            var cameraAux = camera.clone();

            var frustum = new THREE.Frustum();// 创建一个视锥体对象

            // 创建一个视锥体以确定相机视野中的内容
            frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
            // console.log("-----------------------------------------------------")

            // 使用 faceStructureModified，因为它可能在播放过程中被编辑
            for (var face in faceStructureModified) { // 遍历面结构中的每个面
                let countPointsVisible = 0; // 初始化可见点计数
                let numberPoints = faceStructureModified[face].length; // 获取当前面的点数量
                for (var position = 0; position < numberPoints; position++) // 遍历当前面的所有点
                    if (frustum.containsPoint(faceStructureModified[face][position])) // 如果点在视锥体内
                        countPointsVisible++; // 增加可见点计数

                if (countPointsVisible > 0) { // 如果有点可见
                    let numberTruncaded = Math.floor((countPointsVisible / numberPoints) * 1000) / 1000; // 计算可见点比例并截断到小数点后三位
                    visibleObjects[face] = numberTruncaded; // 将比例存储到 visibleObjects 中
                }
            }

            // 使用四元数模拟相机旋转
            // 注意到相机对象在渲染过程后不会改变其四元数值
            // 因此，通过将相机旋转到视口中心的给定位置来进行模拟，就像相机处于初始位置一样
            const quaternion_x = new THREE.Quaternion(); // 创建一个用于 X 轴旋转的四元数
            const quaternion_y = new THREE.Quaternion(); // 创建一个用于 Y 轴旋转的四元数

            // 乘以 -1，因为四元数旋转的参考方向与从 update_center_viewport() 函数接收到的方向相反
            quaternion_x.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -1 * cvp_x_radians); // 根据 X 轴旋转角度设置四元数// 水平旋转

            // 将视口的 Y 中心除以 2，因为它的范围是 -PI 到 +PI，而在该轴上的旋转范围是 -PI/2 到 +PI/2
            quaternion_y.setFromAxisAngle(new THREE.Vector3(1, 0, 0), cvp_y_radians / 2); // 根据 Y 轴旋转角度设置四元数// 垂直旋转（范围减半）



            // 确保从初始位置开始
            cameraAux.quaternion = new THREE.Quaternion(0, 0, 0, 1); // 重置辅助相机的四元数
            cameraAux.quaternion.multiply(quaternion_x).multiply(quaternion_y); // 应用旋转

            cameraAux.updateMatrix(); // 更新辅助相机的矩阵
            cameraAux.updateMatrixWorld(); // 更新辅助相机的世界矩阵

            // 创建一个新的视锥体以确定相机视野模拟中的内容
            var frustum2 = new THREE.Frustum();

            frustum2.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cameraAux.projectionMatrix, cameraAux.matrixWorldInverse));

            visibleObjects = {};// 重置可见对象

            // 使用 faceStructure，因为该值在渲染时不会更新
            for (var face in faceStructure) { // 遍历面结构中的每个面
                let countPointsVisible = 0; // 初始化可见点计数
                let numberPoints = faceStructure[face].length; // 获取当前面的点数量
                for (var position = 0; position < numberPoints; position++) // 遍历当前面的所有点
                    if (frustum2.containsPoint(faceStructure[face][position])) // 如果点在模拟视锥体内
                        countPointsVisible++; // 增加可见点计数

                if (countPointsVisible > 0) { // 如果有点可见
                    let numberTruncaded = Math.floor((countPointsVisible / numberPoints) * 1000) / 1000; // 计算可见点比例并截断到小数点后三位
                    visibleObjects[face] = numberTruncaded; // 将比例存储到 visibleObjects 中
                }
            }
        }
        return visibleObjects; // 返回可见的面对象
    }

    //UI 和选项的变量和函数
    // 用于设置媒体源的变量和函数
    $scope.setStream = function (item) {
        if (item.json) {
            $scope.selectedItem.type = "json";
            $scope.selectedItem.value = item.json;
        } else {
            $scope.selectedItem.type = "url";
            $scope.selectedItem.value = item.url;
        }
    };
    $scope.changeStream = function () {
        console.log($scope.selectedItem.value.slice(-4));
        if ($scope.selectedItem.value.length > 5 && $scope.selectedItem.value.slice(-4) == "json") {
            $scope.selectedItem.type = "json";
        } else {
            $scope.selectedItem.type = "url";
        }
    };

    // For setting up the ABR rule
    $scope.showoption = function () {
        if ($scope.optionButton == "Show Options") {
            document.getElementById('option').style = "background-color: #e2e1e4; z-index: 1000; position: absolute;";
            $scope.optionButton = "Hide Options";
        } else {
            document.getElementById('option').style = "display: none;";
            $scope.optionButton = "Show Options";
        }
    };
    $scope.changeABRStrategy = function (strategy) {
        for (let i = 0; i < $scope.rules.length; i++) {
            let d = document.getElementById($scope.rules[i]);
            d.checked = false;
        }
        document.getElementById(strategy).checked = true;
        $scope.selectedRule = strategy;
    };

    // 用于绘制图表
    $scope.pushData = function (id, type) {
        switch (type) {
            case "quality":
                var data = {
                    id: id,
                    data: $scope.chartState[type][id].data,
                    label: $scope.chartState[type][id].label,
                    color: $scope.chartState[type][id].color,
                    yaxis: $scope.chartData_quality.length + 1,
                    type: type
                };
                $scope.chartData_quality.push(data);
                $scope.chartOptions.yaxes.push({
                    axisLabel: data.label
                });
                break;
            case "buffer":
                var data = {
                    id: id,
                    data: $scope.chartState[type][id].data,
                    label: $scope.chartState[type][id].label,
                    color: $scope.chartState[type][id].color,
                    yaxis: $scope.chartData_buffer.length + 1,
                    type: type
                };
                $scope.chartData_buffer.push(data);
                $scope.chartOptions.yaxes.push({
                    axisLabel: data.label
                });
                break;
            case "throughput":
                var data = {
                    id: id,
                    data: $scope.chartState[type][id].data,
                    label: $scope.chartState[type][id].label,
                    color: $scope.chartState[type][id].color,
                    yaxis: $scope.chartData_throughput.length + 1,
                    type: type
                };
                $scope.chartData_throughput.push(data);
                $scope.chartOptions.yaxes.push({
                    axisLabel: data.label
                });
                break;
        }
        $scope.chartOptions.legend.noColumns = Math.min($scope.chartData_quality.length, 5);
    };
    $scope.plotPoint = function (name, type, value, time) {
        var specificChart = $scope.chartState[type];
        if (specificChart) {
            var data = specificChart[name].data;
            data.push([time, value]);
            if (data.length > $scope.maxPointsToChart) {
                data.splice(0, 1);
            }
        }
    };
    $scope.clearchartData_quality = function () {
        for (var key in $scope.chartState) {
            for (var i in $scope.chartState[key]) {
                $scope.chartState[key][i].data.length = 0;
            }
        }
    };
    $scope.initChartingByMediaType = function (type) {
        var arr = $scope.chartState[type];
        for (var key in arr) {
            var obj = arr[key];
            $scope.pushData(key, type);
        }
    };

    //加载源
    // 通过 HTTP 请求获取内容
    function getContents(url, callback) {
        var xhr = new XMLHttpRequest(); // 创建一个新的 XMLHttpRequest 对象，用于发送 HTTP 请求

        xhr.open("GET", url, true); // 使用 GET 方法打开指定的 URL，设置为异步请求
        xhr.onload = callback; // 当请求完成时，调用传入的回调函数
        xhr.send(); // 发送 HTTP 请求
    }

    // 如果 json 可用，则读取 json 文件
    $scope.openJSON = function (url) {
        $scope.players = []; // 初始化玩家数组
        $scope.buffer_empty_flag = []; // 初始化缓冲区标志数组
        $scope.playerCount = 0; // 初始化玩家计数
        $scope.lon = 90; // 初始化经度
        $scope.lat = 0; // 初始化纬度
        $scope.contents = {}; // 初始化内容对象
        getContents(url, function () { // 通过 HTTP 请求获取 JSON 文件内容
            $scope.contents = JSON.parse(this.responseText); // 将响应的 JSON 数据解析为对象并赋值给 $scope.contents
            if ($scope.contents.ssresults && $scope.contents.ssresults != "") { // 如果 ssresults 存在且不为空
                getContents($scope.contents.baseUrl + $scope.contents.ssresults, function () { // 再次通过 HTTP 请求获取 ssresults 文件
                    $scope.ssresults = JSON.parse(this.responseText); // 解析 ssresults 文件内容
                });
            }
            if ($scope.contents.edits) { // 如果 edits 存在
                console.log($scope.contents.edits); // 打印 edits 内容到控制台
            }
            document.getElementById('Link').style = "display: none;"; // 隐藏 Link 元素
            document.getElementById('Render').style = "display: inline;"; // 显示 Render 元素
        });
    };

    // 如果 JSON 文件不可用，则读取默认的 JSON 文件，然后更改资源路径（srcs）
    $scope.openURLs = function (url) {
        $scope.contents = {}; // 初始化内容对象
        getContents('./default.json', function () { // 通过 HTTP 请求获取默认的 JSON 文件
            $scope.contents = JSON.parse(this.responseText); // 将响应的 JSON 数据解析为对象并赋值给 $scope.contents
            let urls = url.split(/[(\n)\n]+/); // 将传入的 URL 字符串按换行符分割为数组
            for (let i = 0; i < $scope.contents.face; i++) { // 遍历 face 属性
                for (let j = 0; j < $scope.contents.row; j++) { // 遍历 row 属性    行
                    for (let k = 0; k < $scope.contents.col; k++) { // 遍历 col 属性    列
                        // 根据索引设置 tiles 的 src 属性，如果超出 urls 数组长度，则使用最后一个 URL
                        $scope.contents.tiles[i][j][k].src = (i * $scope.contents.row * $scope.contents.col + j * $scope.contents.col + k) < urls.length ? urls[i * $scope.contents.row * $scope.contents.col + j * $scope.contents.col + k] : urls[urls.length - 1];
                    }
                }
            }
            document.getElementById('Link').style = "display: none;"; // 隐藏 Link 元素
            document.getElementById('Render').style = "display: inline;"; // 显示 Render 元素
        });
    }


/*

    //// 初始化 aframe 页面
    // 根据面数、行数和列数打开 iframe
    $scope.aframe_init = function () {
        if ($scope.contents == {}) {
            return;
        }

        const frame = document.getElementById('frame');

        // 添加加载完成监听器
        frame.onload = function () {
            console.log('iframe 加载完成，准备初始化播放器');

            // 启用 Load 按钮
            document.getElementById('Load').classList.remove('btn-default');
            document.getElementById('Load').classList.add('btn-primary');
            document.getElementById('Load').disabled = false;

            // 可以在这里直接调用初始化，或者等待用户点击 Load 按钮
            console.log('iframe 已就绪，可以点击 Load 按钮初始化播放器');
        };

        // 设置 iframe 源
        frame.src = "./pages/" + $scope.contents.face + "_" + $scope.contents.row + "_" + $scope.contents.col + ".html";
        $scope.lon = 90;
        $scope.lat = 0;
        document.getElementById('Render').style = "display: none;";

        // 禁用 Load 按钮直到 iframe 加载完成
        document.getElementById('Load').style.display = "inline";
        document.getElementById('Load').classList.remove('btn-primary');
        document.getElementById('Load').classList.add('btn-default');
        document.getElementById('Load').disabled = true;
    };

    //// 构建媒体播放器
    // 暂停所有播放器
    $scope.pause_all = function () {
        for (let i = 0; i < $scope.playerCount; i++) {
            $scope.players[i].pause();  // 暂停所有播放器
            //console.log("Player_" + i + " pauses.");
        }
        if ($scope.contents.audio && $scope.contents.audio != "") {
            $scope.players[$scope.playerCount].pause();  // 暂停音频
            //console.log("Audio pauses.");
        }
        // 更新按钮显示状态
        document.getElementById('Pause').style = "display: none;";  // 隐藏暂停按钮
        document.getElementById('Play').style = "display: inline;";  // 显示播放按钮
    };

    // Play in all the players
    $scope.play_all = function () {
        for (let i = 0; i < $scope.playerCount; i++) {
            $scope.players[i].play();  // 播放所有播放器
            //console.log("Player_" + i + " plays.");
        }
        if ($scope.contents.audio && $scope.contents.audio != "") {
            $scope.players[$scope.playerCount].play();  // 播放音频
            //console.log("Audio plays.");
        }
        // 更新按钮显示状态
        document.getElementById('Play').style = "display: none;";  // 隐藏播放按钮
        document.getElementById('Pause').style = "display: inline;";  // 显示暂停按钮
    };


    // 当任意播放器的缓冲区为空时触发，停止所有播放器并等待重新缓冲。
    function buffer_empty_event(e) {
        $scope.buffer_empty_flag[e.info.count] = true;
        $scope.pause_all();  // 暂停所有播放器
    }


    // 当任意播放器的缓冲区重新加载时触发，当所有播放器准备就绪时启动所有播放器。
    function buffer_loaded_event(e) {
        if ($scope.buffer_empty_flag[e.info.count] == true) {
            $scope.buffer_empty_flag[e.info.count] = false;  // 重置缓冲标志

            // 检查是否所有播放器的缓冲区都加载完毕
            for (let i = 0; i < $scope.playerCount; i++) {
                if ($scope.buffer_empty_flag[i] == true) {
                    return;  // 如果还有播放器缓冲区为空，提前返回
                }
            }

            // 如果音频播放器也准备好，则开始播放
            if ($scope.contents.audio && $scope.contents.audio != "" && $scope.buffer_empty_flag[$scope.playerCount] == true) {
                return;
            }

            console.log("$scope.player_ready: ", $scope.player_ready);
            if ($scope.player_ready >= 35) {  // 确保所有36个播放器都准备好
                $scope.play_all();  // 播放所有播放器
            }
        }
    }


    function can_play_event(e) {
        $scope.player_ready++;
        if ($scope.player_ready >= 35) {  // 如果所有播放器都准备好了
            console.log("PLAY");
            // $scope.play_all();  // 播放所有播放器

            // 如果启用了自动播放VR，进入VR模式
            if ($scope.auto_play_vr) {
                console.log("AUTO PLAY VR");
                document.getElementById('frame').contentWindow.document.querySelector('a-scene').enterVR();
            }
        }
    }
*/
    //// Initialize the aframe page
    // Open the iframe according to the number of faces, rows and cols
    $scope.aframe_init = function () {
        if ($scope.contents == {}) {
            return;
        }
        document.getElementById('frame').src = "./pages/" + $scope.contents.face + "_" + $scope.contents.row + "_" + $scope.contents.col + ".html";
        $scope.lon = 90;
        $scope.lat = 0;
        document.getElementById('Render').style = "display: none;";
        document.getElementById('Load').style = "display: inline;";
    }
    //// Building mediaplayers
    // Pause in all the players
    $scope.pause_all = function () {
        for (let i = 0; i < $scope.playerCount; i++) {
            $scope.players[i].pause();
            console.log("Player_" + i + " pauses.");
        }
        if ($scope.contents.audio && $scope.contents.audio != "") {
            $scope.players[$scope.playerCount].pause();
            console.log("Audio pauses.");
        }
        document.getElementById('Pause').style = "display: none;";
        document.getElementById('Play').style = "display: inline;";
    };

    // Play in all the players
    $scope.play_all = function () {
        for (let i = 0; i < $scope.playerCount; i++) {
            $scope.players[i].play();
            console.log("Player_" + i + " plays.");
        }
        if ($scope.contents.audio && $scope.contents.audio != "") {
            $scope.players[$scope.playerCount].play();
            console.log("Audio plays.");
        }
        document.getElementById('Play').style = "display: none;";
        document.getElementById('Pause').style = "display: inline;";
    };

    // Triggered when any player's buffer is empty, which to stop all the players and wait for rebuffering.
    function buffer_empty_event(e) {
        $scope.buffer_empty_flag[e.info.count] = true;
        $scope.pause_all();
    }

    // Triggered when any player's buffer is loaded (again), which to start all the players when all-set.
    function buffer_loaded_event(e) {
        if ($scope.buffer_empty_flag[e.info.count] == true) {
            $scope.buffer_empty_flag[e.info.count] = false;
            for (let i = 0; i < $scope.playerCount; i++) {
                if ($scope.buffer_empty_flag[i] == true) {
                    return;
                }
            }
            if ($scope.contents.audio && $scope.contents.audio != "" && $scope.buffer_empty_flag[$scope.playerCount] == true) {
                return;
            }
            console.log("$scope.player_ready: ", $scope.player_ready);
            if ($scope.player_ready >= 35) {
                $scope.play_all();
            }

        }
    }

    function can_play_event(e) {
        $scope.player_ready++
        if ($scope.player_ready >= 35) {
            console.log("PLAY")
            $scope.play_all();
            //AUTO-PLAY
            if ($scope.auto_play_vr) {
                console.log("AUTO PLAY VR");
                document.getElementById('frame').contentWindow.document.querySelector('a-scene').enterVR();
            }
        }
    }

    function download_csv(e) {
        console.log(e);
        console.log("END OF PLAYBACK REACHED!!")
        console.log("DOWNLOAD CSV WAS TRIGGERED!!!")
        // var json_pre = '[{"Id":1,"UserName":"Sam Smith"},{"Id":2,"UserName":"Fred Frankly"},{"Id":1,"UserName":"Zachary Zupers"}]';;
        console.log("$scope.json_output: ", $scope.json_output);
        var json_pre = $scope.json_output;
        var json = json_pre;
        if (!$scope.download_started) {
            console.log("downloading CSV...")
            var csv = JSON2CSV(json, true);
            var downloadLink = document.createElement("a");
            var blob = new Blob(["\ufeff", csv]);
            var url = URL.createObjectURL(blob);

            downloadLink.id = "download_csv";
            downloadLink.href = url;
            downloadLink.download = "data.csv";

            document.body.appendChild(downloadLink);
            downloadLink.click();
            document.body.removeChild(downloadLink);

            $scope.download_started = true;
        }


        function JSON2CSV(objArray, header = false) {
            var array = typeof objArray != 'object' ? JSON.parse(objArray) : objArray;
            var str = '';
            var line = '';

            if (header) {
                head = objArray[0];
                for (var key in head) {

                    str += key + ',';
                }
                str = str.slice(0, -1);
                str += '\r\n';
            }

            if ($("#labels").is(':checked')) {
                var head = array[0];
                if ($("#quote").is(':checked')) {
                    for (var index in array[0]) {
                        var value = index + "";
                        line += '"' + value.replace(/"/g, '""') + '",';
                    }
                } else {
                    for (var index in array[0]) {
                        line += index + ',';
                    }
                }

                line = line.slice(0, -1);
                str += line + '\r\n';
            }

            for (var i = 0; i < array.length; i++) {
                var line = '';

                if ($("#quote").is(':checked')) {
                    for (var index in array[i]) {
                        var value = array[i][index] + "";
                        line += '"' + value.replace(/"/g, '""') + '",';
                    }
                } else {
                    for (var index in array[i]) {
                        line += array[i][index] + ',';
                    }
                }

                line = line.slice(0, -1); //download_csv
                str += line + '\r\n';
            }
            return str;
        }
    }

    // 加载视频时初始化
    $scope.initial = async function () {
        
        // 检查 iframe 是否已加载
        const frame = document.getElementById('frame');
        if (!frame || !frame.contentWindow || !frame.contentWindow.document) {
            console.error('iframe 未就绪，无法初始化播放器');
            alert('请等待页面加载完成后再点击 Load 按钮');
            return;
        }

        // 检查 A-Frame 场景是否已加载
        const scene = frame.contentWindow.document.querySelector('a-scene');
        if (!scene || !scene.hasLoaded) {
            console.error('A-Frame 场景未加载完成');
            alert('请等待 VR 场景加载完成后再点击 Load 按钮');
            return;
        }

        console.log('开始初始化播放器...');

        // 资源已加载，继续初始化播放器
        // 初始化图表，按媒体类型分别初始化质量、缓冲和吞吐量的图表
        $scope.initChartingByMediaType('quality'); // 初始化质量图表
        $scope.initChartingByMediaType('buffer'); // 初始化缓冲图表
        $scope.initChartingByMediaType('throughput'); // 初始化吞吐量图表

        let video, url; // 定义变量 video 和 url，用于后续操作

        // 视频部分：遍历内容的每个面、行和列
        for (let i = 0; i < $scope.contents.face; i++) { // 遍历立方体的每个面
            for (let j = 0; j < $scope.contents.row; j++) { // 遍历每个面的行
                for (let k = 0; k < $scope.contents.col; k++) { // 遍历每行的列
                    // 获取视频元素
                    // video = document.getElementById('frame').contentWindow.document.querySelector("#" + "video_" + [i * $scope.contents.row * $scope.contents.col + j * $scope.contents.col + k]);
                    // 确保 iframe 内容可访问
                    video = frame.contentWindow.document.querySelector("#video_" + (i * $scope.contents.row * $scope.contents.col + j * $scope.contents.col + k));

                    if (!video) {
                        console.error(`找不到视频元素: video_${i * $scope.contents.row * $scope.contents.col + j * $scope.contents.col + k}`);
                        continue;
                    }

                    // 重要 - 为立方体的每个面和每个面上的每个瓦片创建一个播放器
                    $scope.players[$scope.playerCount] = new dashjs.MediaPlayer().create(); // 创建 dash.js 播放器实例
                    url = $scope.contents.baseUrl + $scope.contents.tiles[i][j][k].src; // 获取当前瓦片的视频 URL
                    $scope.buffer_empty_flag[$scope.playerCount] = true; // 初始化缓冲为空标志


                    // 不使用 dash.js 的默认规则
                    // 更新播放器设置，不使用默认规则
                    $scope.players[$scope.playerCount].updateSettings({
                        'info': { // 设置播放器的基本信息
                            'id': "video_" + [i * $scope.contents.row * $scope.contents.col + j * $scope.contents.col + k], // 视频 ID
                            'count': $scope.playerCount, // 播放器计数
                            'face': i, // 当前面
                            'row': j, // 当前行
                            'col': k, // 当前列
                            'duration': $scope.contents.duration, // 视频时长
                            'width': $scope.contents.tiles[i][j][k].width, // 视频宽度
                            'height': $scope.contents.tiles[i][j][k].height, // 视频高度
                            'location': { 'x': $scope.contents.tiles[i][j][k].x, 'y': $scope.contents.tiles[i][j][k].y, 'z': $scope.contents.tiles[i][j][k].z }, // 视频位置
                            'rotation': { 'rx': $scope.contents.tiles[i][j][k].rx, 'ry': $scope.contents.tiles[i][j][k].ry, 'rz': $scope.contents.tiles[i][j][k].rz }, // 视频旋转
                            'totalThroughputNeeded': true // 是否需要总吞吐量
                        },
                        'streaming': { // 设置流媒体相关参数
                            'abr': { 'useDefaultABRRules': false }, // 禁用默认 ABR 规则
                            'buffer': { // 缓冲设置
                                'bufferToKeep': $scope.playerBufferToKeep, // 保留缓冲区大小
                                'stableBufferTime': $scope.playerStableBufferTime, // 稳定缓冲时间
                                'bufferTimeAtTopQuality': $scope.playerBufferTimeAtTopQuality, // 顶级质量缓冲时间
                                'fastSwitchEnabled': true // 启用快速切换
                            },
                            'delay': { 'liveDelay': 0 }, // 设置直播延迟
                            'liveCatchup': { // 设置直播追赶
                                'enabled': true, // 启用追赶
                                'minDrift': $scope.playerMinDrift // 最小漂移
                            }
                        }
                    });

                    // 重要 - 添加要使用的 ABR（自适应比特率）算法
                    // 更多信息请参考 https://cdn.dashjs.org/latest/jsdoc/module-MediaPlayer.html
                    // 添加自定义质量切换规则，查看 [].js 以了解自定义规则的结构
                    // 根据选择的规则添加自定义 ABR 算法
                    switch ($scope.selectedRule) {
                        case "FOVRule": // 添加 FOV 规则
                            $scope.players[$scope.playerCount].addABRCustomRule('qualitySwitchRules', 'FOVRule', FOVRule);
                            break;
                        case "HighestBitrateRule": // 添加最高比特率规则
                            $scope.players[$scope.playerCount].addABRCustomRule('qualitySwitchRules', 'HighestBitrateRule', HighestBitrateRule);
                            break;
                        case "LowestBitrateRule": // 添加最低比特率规则
                            $scope.players[$scope.playerCount].addABRCustomRule('qualitySwitchRules', 'LowestBitrateRule', LowestBitrateRule);
                            break;
                        case "FOVEditRule": // 添加 FOV 编辑规则
                            $scope.players[$scope.playerCount].addABRCustomRule('qualitySwitchRules', 'FOVEditRule', FOVEditRule);
                            break;
                        case "SalRule": // 新增 Sal 规则
                            $scope.players[$scope.playerCount].addABRCustomRule('qualitySwitchRules', 'SalRule', SalRule);
                            break;
                        case "SalFOVRule": // 新增 SalFOV 规则
                            $scope.players[$scope.playerCount].addABRCustomRule('qualitySwitchRules', 'SalFOVRule', SalFOVRule);
                            break;
                        case "RLRule": // 新增 SalFOV 规则
                            $scope.players[$scope.playerCount].addABRCustomRule('qualitySwitchRules', 'RLRule', RLRule);
                            break;
                        case "DeepLearningRule": // 新增 DeepLearningRule 规则
                            $scope.players[$scope.playerCount].addABRCustomRule('qualitySwitchRules', 'DeepLearningRule', DeepLearningRule);
                            break;
                        default: // 使用默认 ABR 规则
                            $scope.players[$scope.playerCount].updateSettings({
                                'streaming': {
                                    'abr': { 'useDefaultABRRules': true }
                                }
                            });
                            break;
                    }

                    // 添加事件监听器
                    $scope.players[$scope.playerCount].on(dashjs.MediaPlayer.events["BUFFER_EMPTY"], buffer_empty_event); // 缓冲为空事件
                    $scope.players[$scope.playerCount].on(dashjs.MediaPlayer.events["BUFFER_LOADED"], buffer_loaded_event); // 缓冲加载事件
                    $scope.players[$scope.playerCount].on(dashjs.MediaPlayer.events["CAN_PLAY"], can_play_event); // 可以播放事件
                    $scope.players[$scope.playerCount].on(dashjs.MediaPlayer.events["PLAYBACK_ENDED"], download_csv); // 播放结束事件

                    // 初始化播放器
                    $scope.players[$scope.playerCount].initialize(video, url, false); // 初始化播放器
                    $scope.playerBufferLength[$scope.playerCount] = $scope.players[$scope.playerCount].getBufferLength(); // 获取缓冲长度
                    $scope.playerAverageThroughput[$scope.playerCount] = $scope.players[$scope.playerCount].getAverageThroughput("video"); // 获取平均吞吐量
                    $scope.playerTime[$scope.playerCount] = $scope.players[$scope.playerCount].time(); // 获取当前播放时间
                    $scope.playerDownloadingQuality[$scope.playerCount] = $scope.players[$scope.playerCount].getQualityFor("video"); // 获取当前下载质量
                    $scope.playerFOVScore[$scope.playerCount] = NaN; // 初始化 FOV 分数
                    $scope.playerContentScore[$scope.playerCount] = NaN; // 初始化内容分数
                    $scope.playerBitrateList[$scope.playerCount] = []; // 初始化比特率列表
                    $scope.playerCatchUp[$scope.playerCount] = false; // 初始化追赶状态

                    $scope.playerCount++; // 播放器计数加一
                }
            }
        }

        // Audio part
        if ($scope.contents.audio && $scope.contents.audio != "") {
            var audio = document.getElementById('frame').contentWindow.document.querySelector("#audio");
            $scope.players[$scope.playerCount] = new dashjs.MediaPlayer().create();
            url = $scope.contents.baseUrl + $scope.contents.audio;
            $scope.buffer_empty_flag[$scope.playerCount] = true;

            $scope.players[$scope.playerCount].updateSettings({
                'info': {
                    'id': "audio",
                    'count': $scope.playerCount,
                    'duration': $scope.contents.duration
                }
                //   'debug': {
                //     'logLevel': dashjs.Debug.LOG_LEVEL_DEBUG
                // }
            });

            // 启用事件监听器并为触发器添加操作
            $scope.players[$scope.playerCount].on(dashjs.MediaPlayer.events["BUFFER_EMPTY"], buffer_empty_event);
            $scope.players[$scope.playerCount].on(dashjs.MediaPlayer.events["BUFFER_LOADED"], buffer_loaded_event);

            // Initializing
            $scope.players[$scope.playerCount].initialize(audio, url, false);
            $scope.playerBufferLength[$scope.playerCount] = $scope.players[$scope.playerCount].getBufferLength();;
            $scope.playerAverageThroughput[$scope.playerCount] = $scope.players[$scope.playerCount].getAverageThroughput("audio");
            $scope.playerTime[$scope.playerCount] = $scope.players[$scope.playerCount].time();
            $scope.playerDownloadingQuality[$scope.playerCount] = $scope.players[$scope.playerCount].getQualityFor("audio");
            $scope.playerCatchUp[$scope.playerCount] = false;
        }

        $scope.startupTime = new Date().getTime();

        // 将最快的媒体播放器的时间轴设置为标准化时间
        requestAnimationFrame(setNormalizedTime);

        // 使用 setInterval 作为备选方法设置标准化时间（已注释）
        // setInterval(setNormalizedTime, $scope.IntervalOfSetNormalizedTime);

        // 根据最近的 HTTP 请求计算总吞吐量
        setInterval(computetotalThroughput, $scope.IntervalOfComputetotalThroughput);
        // Compute QoE
        //setInterval(computeQoE, $scope.IntervalOfComputeQoE);
        // // Show the data in monitor
        //setInterval(updateStats, $scope.IntervalOfUpdateStats);
        // // Show the data in figures
        // setInterval(updateFigures, $scope.IntervalOfUpdateFigures);
        // //Capture the pictures from mediaplayers
        // setInterval(function () {
        //     for (let i = 0; i < $scope.playerCount; i++) {
        //         let capture_face = document.getElementById("capture_" + i);
        //         if (capture_face)
        //             document.getElementById("capture_" + i).getContext('2d').drawImage(document.getElementById( "frame" ).contentWindow.document.querySelector("#" + "video_" + i), 0, 0, $scope.drawmycanvas.width, $scope.drawmycanvas.height);
        //         // img.src = canvas.toDataURL("image/png");
        //     }
        // }, $scope.IntervalOfCaptures);



        requestAnimationFrame(dynamicEditClass);

        //requestAnimationFrame(update_center_viewport);//viewportUtils.js
        requestAnimationFrame(update_center_viewport);


        // // 修改后
        // const frame = document.getElementById('frame');
        // frame.onload = function () {
        //     // 等待 A-Frame 场景就绪
        //     const scene = frame.contentWindow.document.querySelector('a-scene');
        //     scene.addEventListener('loaded', function () {
        //         // 确保场景完全加载后启动追踪
        //         requestAnimationFrame(dynamicEditClass);
        //         requestAnimationFrame(update_center_viewport);
        //     });
        // };


        requestAnimationFrame(updateOutputFile);


        document.getElementById('Load').style = "display: none;";
        document.getElementById('Play').style = "display: inline;";
    };


    function updateOutputFile() {
        let numPlayer = $scope.players.length;
        let stringListQuality = "[";
        //Gets only de videos, not the audio
        let predicted_visible_faces = $scope.get_visible_faces($scope.yaw, $scope.pitch);
        for (let i = 0; i < numPlayer - 1; i++)
            stringListQuality += $scope.players[i].getQualityFor('video') + ";";

        stringListQuality = stringListQuality.slice(0, stringListQuality.length - 1);
        stringListQuality += "]"

        visibleFaces = "["
        percentageVisibleFaces = "["
        for (face in predicted_visible_faces) {
            visibleFaces += face.slice(-1) + ";";
            percentageVisibleFaces += predicted_visible_faces[face] + ";";
        }

        visibleFaces = visibleFaces.slice(0, visibleFaces.length - 1);
        visibleFaces += "]";


        percentageVisibleFaces = percentageVisibleFaces.slice(0, percentageVisibleFaces.length - 1);
        percentageVisibleFaces += "]";

        let frame_data = {
            frame: $scope.frameNumber != 0 ? $scope.frameNumber.get() : 0,
            totalThroughput: $scope.totalThroughput,
            listQuality: stringListQuality,
            visibleFaces: visibleFaces,
            percentageVisibleFaces: percentageVisibleFaces,
            yaw: Number.parseFloat($scope.yaw).toFixed(4),
            pitch: Number.parseFloat($scope.pitch).toFixed(4),
            hasEditScheduled: $scope.hasEditScheduledValue,
            editHappened: $scope.editHappenedValue,
            radiansRotation: Number.parseFloat($scope.radiansRotationValue).toFixed(4),
            editType: $scope.editTypeValue
        }

        $scope.json_output.push(frame_data);

        if ($scope.editTypeValue === "instant") {
            $scope.editTypeValue = "null";
            $scope.radiansRotationValue = 0;
            $scope.hasEditScheduledValue = false;
            $scope.editHappenedValue = false;
        }

        requestAnimationFrame(updateOutputFile);
    }

    // // 将最快的媒体播放器的时间轴设置为标准化时间
    // function setNormalizedTime() {
    //     $scope.normalizedTime = $scope.players[0].time();
    //     for (let i = 0; i < $scope.playerCount; i++) {
    //         if ($scope.players[i].time() > $scope.normalizedTime) {
    //             $scope.normalizedTime = $scope.players[i].time();
    //         }
    //     }
    //     if ($scope.contents.audio && $scope.contents.audio != "") {
    //         if ($scope.players[$scope.playerCount].time() > $scope.normalizedTime) {
    //             $scope.normalizedTime = $scope.players[$scope.playerCount].time();
    //         }
    //     }
    //     $scope.$apply();

    //     requestAnimationFrame(setNormalizedTime);
    // }

    function setNormalizedTime() {
        $scope.normalizedTime = $scope.players[0].time();
        for (let i = 0; i < $scope.playerCount; i++) {
            if ($scope.players[i].time() > $scope.normalizedTime) {
                $scope.normalizedTime = $scope.players[i].time();
            }
        }
        if ($scope.contents.audio && $scope.contents.audio != "") {
            if ($scope.players[$scope.playerCount].time() > $scope.normalizedTime) {
                $scope.normalizedTime = $scope.players[$scope.playerCount].time();
            }
        }

        // 新增同步逻辑：强制落后播放器追赶
        for (let i = 0; i < $scope.playerCount; i++) {
            const timeDiff = $scope.normalizedTime - $scope.players[i].time();
            // 如果时间差超过阈值，强制跳转
            if (timeDiff > 0.2) { // 200ms阈值
                $scope.players[i].seek($scope.normalizedTime);
                // console.log(`强制同步播放器 ${i}: 跳转 ${timeDiff.toFixed(2)}秒`);
            }
        }

        $scope.$apply();
        requestAnimationFrame(setNormalizedTime);
    }


    // 根据最近的 HTTP 请求计算总吞吐量（在一秒内的总数据量）
    function computetotalThroughput() {
        const precurTime = new Date().getTime();  // Get current time
        const curTime = precurTime - $scope.requestLayBack;
        let TotalDataInAnInterval = 0;  // Byte
        let TotalTimeInAnInterval = $scope.requestDuration;  // ms
        let requestListLength = $scope.requestList.length;
        let requestListIndex = requestListLength - 1;
        let requestTimeIndex = curTime;
        while (requestListLength > 0 && requestListIndex >= 0) {
            let requestFinishTime = $scope.requestList[requestListIndex]._tfinish.getTime();
            let requestResponseTime = $scope.requestList[requestListIndex].tresponse.getTime();
            if (requestFinishTime > curTime - $scope.requestDuration && requestResponseTime < curTime) {
                // Accumulate the downloaded data (Byte)
                let requestDownloadBytes = $scope.requestList[requestListIndex].trace.reduce((a, b) => a + b.b[0], 0);
                if (requestResponseTime > curTime - $scope.requestDuration) {
                    if (requestFinishTime <= curTime) {
                        TotalDataInAnInterval += requestDownloadBytes;
                    } else {
                        TotalDataInAnInterval += (requestDownloadBytes * ((curTime - requestResponseTime) / (requestFinishTime - requestResponseTime)));
                    }
                } else {
                    if (requestFinishTime <= curTime) {
                        TotalDataInAnInterval += (requestDownloadBytes * ((requestFinishTime - (curTime - $scope.requestDuration)) / (requestFinishTime - requestResponseTime)));
                    } else {
                        TotalDataInAnInterval += (requestDownloadBytes * ($scope.requestDuration / (requestFinishTime - requestResponseTime)));
                    }
                }
                // Subtract the free time (ms)
                if (requestTimeIndex > requestFinishTime) {
                    TotalTimeInAnInterval -= (requestTimeIndex - requestFinishTime);
                }
                // More the time index forward
                if (requestTimeIndex > requestResponseTime) {
                    requestTimeIndex = requestResponseTime;
                }
            }
            requestListIndex--;
        }
        if (curTime - $scope.requestDuration < requestTimeIndex) {
            TotalTimeInAnInterval -= (requestTimeIndex - (curTime - $scope.requestDuration));
        }
        if (TotalDataInAnInterval != 0 && TotalTimeInAnInterval != 0) {
            $scope.totalThroughput = Math.round((8 * TotalDataInAnInterval) / (TotalTimeInAnInterval / 1000));  // bps
        }
    }

    // Compute QoE
    function computeQoE() {
        if ($scope.playerPastDownloadingQuality.length == 0 || $scope.playerDownloadingQuality.length == 0) {
            $scope.totalQOE = NaN;
            $scope.viewerQOE = NaN;
            $scope.contentQOE = NaN;
            $scope.playerPastDownloadingQuality = $scope.playerDownloadingQuality;
            return;
        }
        let pretotalQOE = 0;  // = Quality - miu * Stalls - lambda * Quality switches
        let previewerQOE = 0;  // = FOVScore * (Quality - miu * Stalls - lambda * Quality switches)
        let precontentQOE = 0;  // = FOVScore * ContentScore * (Quality - miu * Stalls - lambda * Quality switches + omega * Content score)
        for (let i = 0; i < $scope.playerCount; i++) {
            // Compute divation between angle of view and location of tile
            let playerSettings = $scope.players[i].getSettings().info;
            let r = Math.sqrt(playerSettings.location.x * playerSettings.location.x + playerSettings.location.y * playerSettings.location.y + playerSettings.location.z * playerSettings.location.z);
            let tile_theta = Math.acos(playerSettings.location.y / (r == 0 ? 1 : r));
            let tile_phi = Math.atan(playerSettings.location.x / (playerSettings.location.z == 0 ? 1 : playerSettings.location.z));
            let view_theta = (90 - $scope.lat) * (Math.PI / 180);
            let view_phi = (270 - $scope.lon >= 0 ? 270 - $scope.lon : 270 - $scope.lon + 360) * (Math.PI / 180);
            let tile_z = Math.sin(tile_theta) * Math.cos(tile_phi);
            tile_z = playerSettings.location.z < 0 ? tile_z < 0 ? tile_z : -tile_z : tile_z;
            let tile_x = Math.sin(tile_theta) * Math.sin(tile_phi);
            let tile_y = Math.cos(tile_theta);
            let view_z = Math.sin(view_theta) * Math.cos(view_phi);
            let view_x = Math.sin(view_theta) * Math.sin(view_phi);
            let view_y = Math.cos(view_theta);
            $scope.playerDivation[i] = Math.acos((tile_z * view_z + tile_x * view_x + tile_y * view_y) / (Math.sqrt(tile_z * tile_z + tile_x * tile_x + tile_y * tile_y) * Math.sqrt(view_z * view_z + view_x * view_x + view_y * view_y))) * (180 / Math.PI);
        }
        for (let i = 0; i < $scope.playerCount; i++) {
            // Computing FOV score
            $scope.playerFOVScore[i] = 100 * (($scope.playerDivation[i] - Math.min.apply(Math, $scope.playerDivation)) / (Math.max.apply(Math, $scope.playerDivation) - Math.min.apply(Math, $scope.playerDivation)));
            // Computing content score
            let info = $scope.players[i].getSettings().info;
            if ($scope.ssresults) {
                // gains from current segment's level
                let currentTime = parseInt($scope.playerTime[i] + $scope.playerBufferLength[i]);
                let currentIndex = parseInt(currentTime / info.duration) + 1;
                let currentIndexString = info.face.toString() + "_" + (info.row * $scope.contents.col + info.col).toString() + "_" + currentIndex.toString();
                if ($scope.ssresults[currentIndexString] != NaN && $scope.ssresults['maximum'] != NaN && $scope.ssresults['minimum'] != NaN) {
                    let currentResult = $scope.ssresults[currentIndexString];
                    let MaximumResult = $scope.ssresults['maximum'];
                    let MinimumResult = $scope.ssresults['minimum'];
                    let RankingResult = (currentResult - MinimumResult) / (MaximumResult - MinimumResult);
                    // gains from tile's level
                    let curTileIndexString = info.face.toString() + "_" + (info.row * $scope.contents.col + info.col).toString();
                    if ($scope.ssresults[curTileIndexString] != NaN || $scope.ssresults['average'] != NaN) {
                        let curTileResult = $scope.ssresults[curTileIndexString];
                        let AverageResult = $scope.ssresults['average'];
                        if (curTileResult >= AverageResult) {
                            RankingResult = Math.min(RankingResult + $scope.content_curTile_bias, 1);
                        } else {
                            RankingResult = Math.max(RankingResult - $scope.content_curTile_bias, 0);
                        }
                    }
                    $scope.playerContentScore[i] = RankingResult.toFixed(2) * 100;
                }
            }
            //无论 stall 如何，只有 totalQOE //////////////////////////////////
            switch ($scope.qQOE) {
                case 'linear':
                    pretotalQOE = pretotalQOE + ($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate - $scope.playerBitrateList[i][0].bitrate) - $scope.lambdaQOE * Math.abs($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate - $scope.playerBitrateList[i][$scope.playerPastDownloadingQuality[i]].bitrate);
                    previewerQOE = previewerQOE + $scope.playerFOVScore[i] * (($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate - $scope.playerBitrateList[i][0].bitrate) - $scope.lambdaQOE * Math.abs($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate - $scope.playerBitrateList[i][$scope.playerPastDownloadingQuality[i]].bitrate));
                    precontentQOE = precontentQOE + $scope.playerFOVScore[i] * $scope.playerContentScore[i] * (($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate - $scope.playerBitrateList[i][0].bitrate) - $scope.lambdaQOE * Math.abs($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate - $scope.playerBitrateList[i][$scope.playerPastDownloadingQuality[i]].bitrate));
                    break;
                case 'log':
                    pretotalQOE = pretotalQOE + Math.log(($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate - $scope.playerBitrateList[i][0].bitrate) + 1) - $scope.lambdaQOE * Math.abs(Math.log($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate + 1) - Math.log($scope.playerBitrateList[i][$scope.playerPastDownloadingQuality[i]].bitrate + 1));
                    previewerQOE = previewerQOE + $scope.playerFOVScore[i] * (Math.log(($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate - $scope.playerBitrateList[i][0].bitrate) + 1) - $scope.lambdaQOE * Math.abs(Math.log($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate + 1) - Math.log($scope.playerBitrateList[i][$scope.playerPastDownloadingQuality[i]].bitrate + 1)));
                    precontentQOE = precontentQOE + $scope.playerFOVScore[i] * $scope.playerContentScore[i] * (Math.log(($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate - $scope.playerBitrateList[i][0].bitrate) + 1) - $scope.lambdaQOE * Math.abs(Math.log($scope.playerBitrateList[i][$scope.playerDownloadingQuality[i]].bitrate + 1) - Math.log($scope.playerBitrateList[i][$scope.playerPastDownloadingQuality[i]].bitrate + 1)));
                    break;
                default:
                    break;
            }
        }
        $scope.totalQOE = pretotalQOE;
        $scope.viewerQOE = previewerQOE;
        $scope.contentQOE = precontentQOE;
        $scope.playerPastDownloadingQuality = $scope.playerDownloadingQuality;
    }

    // 在 Monitor 中显示数据
    function updateStats() {
        $scope.stats.splice(0, $scope.stats.length);
        for (let i = 0; i <= $scope.playerCount; i++) {
            if (i == $scope.playerCount) {
                if ($scope.contents.audio && $scope.contents.audio != "") {
                    $scope.playerBufferLength[i] = $scope.players[i].getBufferLength("audio");
                    $scope.playerAverageThroughput[i] = $scope.players[i].getAverageThroughput("audio");
                    $scope.playerTime[i] = $scope.players[i].time();
                    $scope.playerDownloadingQuality[i] = $scope.players[i].getQualityFor("audio");
                    $scope.stats.push({
                        playerid: "audio",
                        bufferlevel: $scope.playerBufferLength[i].toFixed(2) + " s",
                        throughput: $scope.playerAverageThroughput[i].toFixed(0) + " bps",
                        time: $scope.playerTime[i].toFixed(2) + " s",
                        quality: $scope.players[i].getQualityFor("audio").toFixed(0),
                        fovscore: NaN,
                        playerContentScore: NaN,
                        totaltime: ($scope.playerBufferLength[i] + $scope.playerTime[i]).toFixed(2) + " s",
                        playerCatchUp: ($scope.playerCatchUp[$scope.i] ? "Catching up" : "Synchronizing")
                    });
                }
            } else {
                if (i < $scope.playerCount && $scope.playerBitrateList[i].length == 0) {
                    $scope.playerBitrateList[i] = $scope.players[i].getBitrateInfoListFor("video");
                }
                $scope.playerBufferLength[i] = $scope.players[i].getBufferLength("video");
                $scope.playerAverageThroughput[i] = $scope.players[i].getAverageThroughput("video");
                $scope.playerTime[i] = $scope.players[i].time();
                $scope.playerDownloadingQuality[i] = $scope.players[i].getQualityFor("video");
                $scope.stats.push({
                    playerid: "video_" + i,
                    bufferlevel: $scope.playerBufferLength[i].toFixed(2) + " s",
                    throughput: $scope.playerAverageThroughput[i].toFixed(0) + " bps",
                    time: $scope.playerTime[i].toFixed(2) + " s",
                    quality: $scope.playerDownloadingQuality[i].toFixed(0),
                    fovscore: $scope.playerFOVScore[i].toFixed(0),
                    playerContentScore: $scope.playerContentScore[i].toFixed(0),
                    totaltime: ($scope.playerBufferLength[i] + $scope.playerTime[i]).toFixed(2) + " s",
                    playerCatchUp: ($scope.playerCatchUp[i] ? "Catching up" : "Synchronizing")
                });
            }
        }
    }

    // Show the data in figures
    function updateFigures() {
        let time = getTimeForPlot();
        for (let i = 0; i < $scope.playerCount; i++) {
            //$.plot(plotArea, scope.dataset, scope.options)
            $scope.plotPoint("video_" + i, 'quality', $scope.playerDownloadingQuality[i], time);
            $scope.plotPoint("video_" + i, 'buffer', $scope.playerBufferLength[i], time);
            $scope.plotPoint("video_" + i, 'throughput', $scope.playerAverageThroughput[i], time);
        }
        if ($scope.contents.audio && $scope.contents.audio != "") {
            $scope.plotPoint("audio", 'quality', $scope.playerDownloadingQuality[$scope.playerCount], time);
            $scope.plotPoint("audio", 'buffer', $scope.playerBufferLength[$scope.playerCount], time);
            $scope.plotPoint("audio", 'throughput', $scope.playerAverageThroughput[$scope.playerCount], time);
        }
    }
    function getTimeForPlot() {
        let now = new Date().getTime() / 1000;
        return Math.max(now - $scope.startupTime / 1000, 0);
    }


    /*  在 iframe 中启用 FOV 事件侦听器
     document.getElementById（'frame'）.onload = function （） {
         document.getElementById（'frame'）.contentDocument.addEventListener（ 'pointerdown'， onPointerDown ）;
     }*/

    function onPointerDown(event) {
        if (event.isPrimary === false) return;
        $scope.pointerX = event.clientX;
        $scope.pointerY = event.clientY;
        document.getElementById('frame').contentDocument.addEventListener('pointermove', onPointerMove);
        document.getElementById('frame').contentDocument.addEventListener('pointerup', onPointerUp);
        console.log("Pointer downs. lon: " + $scope.lon + "; lat: " + $scope.lat + ".");
    }

    function onPointerMove(event) {
        if (event.isPrimary === false) return;
        $scope.lon += (event.clientX - $scope.pointerX) * $scope.rotateRatio;  // In Chrome, turn right then the lon increases.
        $scope.lon > 360 ? $scope.lon = $scope.lon - 360 : null;
        $scope.lon < 0 ? $scope.lon = $scope.lon + 360 : null;
        $scope.lat -= (event.clientY - $scope.pointerY) * $scope.rotateRatio;  // In Chrome, turn up then the lat increases.
        $scope.lat > 90 ? $scope.lat = 90 : null;
        $scope.lat < -90 ? $scope.lat = -90 : null;
        $scope.pointerX = event.clientX;
        $scope.pointerY = event.clientY;
        console.log("Pointer moves. lon: " + $scope.lon + "; lat: " + $scope.lat + ".");
    }

    function onPointerUp() {
        if (event.isPrimary === false) return;
        document.getElementById('frame').contentDocument.removeEventListener('pointermove', onPointerMove);
        document.getElementById('frame').contentDocument.removeEventListener('pointerup', onPointerUp);
        console.log("Pointer ups. lon: " + $scope.lon + "; lat: " + $scope.lat + ".");
    }


}]);