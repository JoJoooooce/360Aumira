var SalFOVRule;

function SalFOVRuleClass() {

    let factory = dashjs.FactoryMaker;
    let SwitchRequest = factory.getClassFactoryByName('SwitchRequest');
    let DashMetrics = factory.getSingletonFactoryByName('DashMetrics');
    let DashManifestModel = factory.getSingletonFactoryByName('DashManifestModel');

    let StreamController = factory.getSingletonFactoryByName('StreamController');
    let Debug = factory.getSingletonFactoryByName('Debug');

    let context = this.context;
    let next_edit = 0;
    let instance,
        logger;

    // 矩阵数据存储（只加载一次）
    let qualityMatrix = null;
    let isMatrixLoaded = false;
    const MATRIX_URL = 'http://localhost:36001/01_1x6/MAX.json';
    // const MATRIX_URL = 'https://1154843233fb.ngrok-free.app/01_1x6/MAX.json';
    
    function setup() {
        logger = Debug(context).getInstance().getLogger(instance);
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

    // 定义 `getBytesLength` 函数，计算请求的字节长度。
    // 使用 `reduce` 遍历 `request.trace` 数组，将每个字节的第一个元素累加。
    function getBytesLength(request) {
        return request.trace.reduce(function (accumulator, currentByte) {
            return accumulator + currentByte.b[0];
        }, 0);
    }

    function getMaxIndex(rulesContext) {

        let mediaType = rulesContext.getMediaInfo().type;

        let dashMetrics = DashMetrics(context).getInstance();    // 获取 DashMetrics 的单例实例，用于获取 DASH 相关的指标数据。
        let streamController = StreamController(context).getInstance();    // 获取 StreamController 的单例实例，用于管理流信息。
        let dashManifest = DashManifestModel(context).getInstance();    // 获取 DashManifestModel 的单例实例，用于处理 DASH 清单。
        let abrController = rulesContext.getAbrController();    // 从 `rulesContext` 中获取 ABR（自适应比特率）控制器。
        let current = abrController.getQualityFor(mediaType, streamController.getActiveStreamInfo().id);    // 获取当前流的质量级别。
        let mediaInfo = rulesContext.getMediaInfo();    // 获取媒体信息（例如编码格式、比特率等）。

        var appElement = document.querySelector('[ng-controller=DashController]');    // 获取 AngularJS 应用的根元素，假设使用了 `DashController` 控制器。
        var $scope = angular.element(appElement).scope();    // 获取 AngularJS 的 `$scope` 对象，用于访问控制器中的数据。

        var currentFrame = $scope.frameNumber.get();    // 获取当前视频帧号。
        var currentBuffer = dashMetrics.getCurrentBufferLevel('video');    // 获取当前视频缓冲区的级别（单位可能是秒）。

        let frameRate = $scope.videoFrameRate;    // 获取视频的帧率。

        let editInfoJSON = $scope.contents.edits.edit;    // 获取编辑信息的 JSON 数据。
        let editInfo = editInfoJSON[next_edit];    // 获取当前编辑操作的详细信息。
        let nextEditedFrame = editInfo && editInfo["frame"];    // 获取下一个编辑操作对应的帧号。
        let segmentWithEdit = nextEditedFrame && Math.ceil(nextEditedFrame / frameRate);    // 计算包含编辑操作的段号（通过帧号除以帧率）。
        // Segment being displayed on video
        let currentSegmentPlayback = currentFrame && Math.ceil(currentFrame / frameRate)    // 计算当前正在播放的段号。
        // Current segment being requested
        let currentSegmentNumber;

        // 声明一系列变量，用于存储请求数据、带宽信息、切换逻辑等。
        let requests = dashMetrics.getHttpRequests(mediaType),
            lastRequest = null,
            currentRequest = null,
            downloadTime,
            totalTime,
            calculatedBandwidth,
            currentBandwidth,
            latencyInBandwidth,
            switchUpRatioSafetyFactor,
            currentRepresentation,
            count,
            bandwidths = [],
            i,
            q = SwitchRequest.NO_CHANGE,
            p = SwitchRequest.PRIORITY.DEFAULT,
            totalBytesLength = 0;


        latencyInBandwidth = true;    // 初始化变量 `latencyInBandwidth`，表示是否将延迟考虑在带宽计算中。
        switchUpRatioSafetyFactor = 1.5;    // 初始化变量 `switchUpRatioSafetyFactor`，表示切换到更高质量时的安全系数。

        // 获取最后一个请求的 URL
        let lastSegmentUrl = requests[requests.length - 1]["url"];

        // console.log("🚀 ~ file: FOVEditRule.js:71 ~ getMaxIndex ~ lastSegment", lastSegmentUrl);//http://localhost:36001/Guitar_Man/face0/output/video/vp09/2/seg-1.m4s
        // console.log("🚀 ~ file: FOVEditRule.js:55 ~ getMaxIndex ~ segmentWithEdit", segmentWithEdit)//35

        // 定义正则表达式，用于提取段编号
        const re = /seg-(\d+).m4s/gm;

        // 从最后一个请求的 URL 中提取段编号
        let lastSegmentNumber = re.exec(lastSegmentUrl);
        // console.log("🚀 ~ file: FOVEditRule.js:75 ~ getMaxIndex ~ lastSegmentNumber", lastSegmentNumber);//['seg-1.m4s', '1', index: 60, input: 'http://localhost:36001/Guitar_Man/face0/output/video/vp09/2/seg-1.m4s', groups: undefined]


        // console.log("[CustomRules][" + mediaType + "][FOVEditRule] Checking download ratio rule... (current = " + current + ")");


        // 如果请求列表为空，直接返回默认的切换请求
        if (!requests) {
            // console.log("[CustomRules][" + mediaType + "][FOVEditRule] No metrics, bailing.");
            return SwitchRequest(context).create();
        }

        //currentRequest
        //_tfinish = 请求完成的实际时间。
        // trequest = 发送请求的实际时间。
        // tresponse = 收到响应的第一个字节的实际时间。
        // trace = 吞吐量跟踪，仅适用于成功的请求。

        //lastSegment最后请求——指请求数组requests中最新的请求（即数组最后一个元素）。

        // Get last valid request
        // 遍历请求列表，找到lastRequest最后一个有效的请求——从后向前遍历请求数组，第一个找到的具备完整性能指标的请求。
        i = requests.length - 1;
        while (i >= 0 && lastRequest === null) {
            currentRequest = requests[i];
            if (currentRequest._tfinish && currentRequest.trequest && currentRequest.tresponse && currentRequest.trace && currentRequest.trace.length > 0) {
                lastRequest = requests[i];
            }
            i--;
        }

        // 如果没有找到有效的请求，返回默认的切换请求
        if (lastRequest === null) {
            // console.log("[CustomRules][" + mediaType + "][FOVEditRule] No valid requests made for this stream yet, bailing.");
            return SwitchRequest(context).create();
        }

        // 如果最后一个请求不是媒体段，返回默认的切换请求
        if (lastRequest.type !== 'MediaSegment') {
            // console.log("[CustomRules][" + mediaType + "][FOVEditRule] Last request is not a media segment, bailing.");
            return SwitchRequest(context).create();
        }

        // 计算总时间和下载时间（以秒为单位）
        totalTime = (lastRequest._tfinish.getTime() - lastRequest.trequest.getTime()) / 1000;//总耗时：从发起请求(trequest) 到 完成接收(_tfinish) 的全过程
        downloadTime = (lastRequest._tfinish.getTime() - lastRequest.tresponse.getTime()) / 1000;//下载耗时：从收到第一个响应字节(tresponse) 到 完成接收(_tfinish) 的阶段

        // 如果总时间小于等于 0，返回默认的切换请求
        if (totalTime <= 0) {
            // console.log("[CustomRules][" + mediaType + "][FOVEditRule] Don't know how long the download of the last fragment took, bailing.");
            return SwitchRequest(context).create();
        }
        // console.log("LAST REQUEST", lastRequest)

        // 获取最后一个请求的字节长度
        totalBytesLength = getBytesLength(lastRequest);

        // console.log("[CustomRules][" + mediaType + "][FOVEditRule] DL Lasr Request: " + Number(downloadTime.toFixed(3)) + "s, Total: " + Number(totalTime.toFixed(3)) + "s, Length: " + totalBytesLength);

        // Take average bandwidth over 5 requests
        // 计算过去 5 个请求的平均带宽
        count = 1;
        // console.log("requests LENGTH", requests.length)
        while (i >= 0 && count < 5) {
            currentRequest = requests[i];

            if (currentRequest._tfinish && currentRequest.trequest && currentRequest.tresponse && currentRequest.trace && currentRequest.trace.length > 0) {

                let _totalTime = (currentRequest._tfinish.getTime() - currentRequest.trequest.getTime()) / 1000;

                let _downloadTime = (currentRequest._tfinish.getTime() - currentRequest.tresponse.getTime()) / 1000;

                // console.log("[CustomRules][" + mediaType + "][FOVEditRule] DL Average [" + count + "]: " + Number(_downloadTime.toFixed(3)) + "s, Total: " + Number(_totalTime.toFixed(3)) + "s, Length: " + getBytesLength(currentRequest));
                // console.log("currentRequest IF", currentRequest)
                totalTime += _totalTime;
                downloadTime += _downloadTime;
                totalBytesLength += getBytesLength(currentRequest);//累加多个请求的字节总量
            }
            else {
                // console.log("[CustomRules][" + mediaType + "][FOVEditRule] Not a valid Request [" + count + "]");
                // console.log("currentRequest ELSE", currentRequest)
            }
            i--;
        }

        // Set length in bits
        // 将字节长度转换为比特长度
        totalBytesLength *= 8;

        // 根据是否考虑延迟计算带宽
        //变量 `latencyInBandwidth`，表示是否将延迟考虑在带宽计算中。true则左面公式，false则右面公式
        calculatedBandwidth = latencyInBandwidth ? (totalBytesLength / totalTime) : (totalBytesLength / downloadTime);

        // console.log("[CustomRules][" + mediaType + "][FOVEditRule] BW = " + Math.round(calculatedBandwidth / 1000) + " kb/s");


        // 如果计算的带宽无效，返回默认的切换请求
        if (isNaN(calculatedBandwidth)) {
            return SwitchRequest(context).create();
        }

        // 获取当前媒体信息和表示信息
        count = rulesContext.getMediaInfo().representationCount;
        currentRepresentation = rulesContext.getRepresentationInfo();
        currentBandwidth = dashManifest.getBandwidth(currentRepresentation);//	当前正在使用的视频分段的码率（bps）

        // 获取所有表示的带宽列表
        for (i = 0; i < count; i += 1) {
            bandwidths.push(rulesContext.getMediaInfo().bitrateList[i].bandwidth);//本质：视频所有可用码率等级的带宽值数组  顺序：从低到高升序排列（索引0 = 最低码率）
            // console.log("bandwidths[i]:", bandwidths[i]);
            /*  就是mpd文件里的带宽
            bandwidths[i]: 131504
            bandwidths[i]: 505402
            bandwidths[i]: 1686385
            bandwidths[i]: 19220779
            */
        }

        // 根据计算的带宽决定切换逻辑
        if (calculatedBandwidth <= currentBandwidth) {     //实测带宽 ≤ 当前码率    当网络变差时（向下切换）
            for (i = current - 1; i > 0; i -= 1) {      //current当前流的质量级别       目标：找到不超过实测带宽的最高码率
                if (bandwidths[i] <= calculatedBandwidth) {
                    break;
                }
            }
            q = i;// 目标码率索引
            p = SwitchRequest.PRIORITY.WEAK;// 弱优先级

            // // console.log("[CustomRules] SwitchRequest Low: q=" + q + "/" + (count - 1) + " (" + bandwidths[q] + ")"/* + ", p=" + p*/);
            // return SwitchRequest(context).create(q, { name: FOVEditRuleClass.__dashjs_factory_name }, p);
        } else {
            for (i = count - 1; i > current; i -= 1) {      //实测带宽 > 当前码率   当网络变好时（向上切换）
                if (calculatedBandwidth > (bandwidths[i] * switchUpRatioSafetyFactor)) {    //目标：找到接近但不超过实测带宽的最高码率  实测带宽 > (码率×安全系数)
                    // console.log("[CustomRules][" + mediaType + "][FOVEditRule] bw = " + calculatedBandwidth + " results[i] * switchUpRatioSafetyFactor =" + (bandwidths[i] * switchUpRatioSafetyFactor) + " with i=" + i);
                    break;
                }
            }

            q = i;
            p = SwitchRequest.PRIORITY.STRONG;

            // // console.log("[CustomRules] SwitchRequest High: q=" + q + "/" + (count - 1) + " (" + bandwidths[q] + ")"/* + ", p=" + p*/);
            // return SwitchRequest(context).create(q, { name: FOVEditRuleClass.__dashjs_factory_name }, p);
        }

        ////////////////////////////////////////////////////
        ////////////////////////////////////////////////////
        ////////////////////////////////////////////////////

        // 获取 ABR 控制器的设置信息
        var info = abrController.getSettings().info;


        // console.log("predictedViewport", predictedViewport);
        // console.log("FRAME NUMBER", $scope.frameNumber.get());

        // 预测视口位置
        currentSegmentNumber = +lastSegmentNumber[1] && +lastSegmentNumber[1] + 1;//"+lastSegmentNumber[1]"：将捕获的字符串'1'转为数字1（+是JS快速转数字技巧）,&&短路运算：确保转换成功（防止NaN）
        let index_dist_nearest_roi;// 准备存储最近ROI(感兴趣区域)的索引
        let predictWindow = currentSegmentNumber - currentSegmentPlayback;
        /*
        currentSegmentNumber	即将下载的分段号	
        currentSegmentPlayback	当前播放器正在播放的分段号	
        predictWindow	        预测提前量（分段数）	
        */

        // console.log("info", info)
        // console.log("$visible_faces", visible_faces);
        // console.log("center_viewport_x, center_viewport_y", center_viewport_x, center_viewport_y);
        let predictedViewport;
        if (predictWindow > 1) {
            // RIDGE REGRESSION  岭回归
            predictedViewport = $scope.predict_center_viewport(predictWindow * frameRate, ridge = true);
        }
        else {
            // LINEAR REGRESSION    线性回归
            predictedViewport = $scope.predict_center_viewport(predictWindow * frameRate);
        }

        // console.log("predictedViewport", predictedViewport);// [0.7529531964215477, -0.012683038267944813]  弧度值 范围 [-π, π]
        //scope.predict_center_viewport     return [new_yaw, new_pitch];    //   返回预测的 弧度  yaw 和 pitch 值
        let predict_center_viewport_x = predictedViewport[0];// yaw偏航
        let predict_center_viewport_y = predictedViewport[1];// pitch俯仰

        // console.log("currentSegmentPlayback: ", currentSegmentPlayback,"currentSegmentNumber: ", currentSegmentNumber, "Predict windows: ", currentSegmentNumber -  currentSegmentPlayback);

        // 如果当前段编号与编辑段编号相同，计算最近的兴趣区域
        //视频编辑点（如镜头切换）的自适应策略  可以弄成触觉
        if (currentSegmentNumber == segmentWithEdit) {
            let result = getNearestRegionOfInterest(predict_center_viewport_x, editInfo);
            if (result) {
                index_dist_nearest_roi = result[2];

                let nearest_region_of_interest = editInfo["region_of_interest"][index_dist_nearest_roi]["ROI_theta"];
                let roi_x_radians = convert_normalized_to_radians(nearest_region_of_interest);//将归一化角度转换为弧度制
                let roi_viewport = [roi_x_radians, predict_center_viewport_y];

                return computedQuality(info, q, roi_viewport, bandwidths, $scope);
            }

            next_edit++;

        }
        /*  为什么需要特殊处理编辑点？
        编辑点通常包含重要内容切换（如转场、关键动作）
        避免因预测误差导致关键内容模糊
        导演/编辑指定的ROI优先级高于预测视口
        */

        // 返回计算的质量
        return computedQuality(info, q, predictedViewport, bandwidths, $scope, currentSegmentNumber);

    }


    function computedQuality(info, maxQuality, predictedViewport, bandwidths, $scope, currentSegmentNumber) {
        let factory = dashjs.FactoryMaker; // 从dashjs库中获取FactoryMaker对象
        let SwitchRequest = factory.getClassFactoryByName('SwitchRequest'); // 获取SwitchRequest类工厂
        const switchRequest = SwitchRequest(context).create(); // 创建一个SwitchRequest实例

        let predicted_visible_faces = $scope.get_visible_faces(predictedViewport[0], predictedViewport[1]);
        // 使用$scope获取预测视口中可见的面

        // console.log("predicted_visible_faces", predicted_visible_faces);//{ent_video_1: 0.44, ent_video_2: 0.04, ent_video_3: 0.04, ent_video_4: 0.44}各个面的概率
        // console.log("info", info);//{id: 'video_3', count: 3, face: 3, row: 0, col: 0, …}

        let [isFaceVisible, percentageVisibleFace] = isFaceVisibleOnVP(info, predicted_visible_faces);
        // 检查当前面是否在预测视口中可见，并获取可见百分比

        // 从质量矩阵获取预设质量等级
        const faceMatrix = qualityMatrix[info.face];
        let matrixQuality;

        if (currentSegmentNumber < faceMatrix.length) {
            matrixQuality = faceMatrix[currentSegmentNumber] - 1; // 1-4转0-3索引
        } else {
            matrixQuality = faceMatrix[faceMatrix.length - 1] - 1;
        }

        console.log("当前请求面info.face", info.face);
        console.log("当前请求时刻currentSegmentNumber", currentSegmentNumber);
        console.log("maxQuality", maxQuality);//输出最大质量等级
        // 2. 安全边界检查
        matrixQuality = Math.min(matrixQuality, maxQuality);//将变量 左值 与 右值 进行比较，并将较小的值赋给 matrixQuality
        matrixQuality = Math.max(matrixQuality, 0);

        //限制质量=maxQuality - 1，但是不能低于0
        LimitQuality = Math.max(maxQuality - 1, 0);

        if (isFaceVisible) {// 如果面可见
            // console.log("FACE ", info.face, "IS VISIBLE AND ITS PERCENTAGE IS ", percentageVisibleFace);

            if (percentageVisibleFace >= 0.10) {
                // 场景A: 高可见度区域 - 使用最高质量
                switchRequest.quality = maxQuality;
                switchRequest.reason = `高可见区域: 使用最高质量${maxQuality}`;

            } else {
                // 场景B: 低可见度区域 - 结合质量矩阵
                const Quality = Math.max(LimitQuality, matrixQuality); // 不低于maxQuality-1

                switchRequest.quality = Quality;
                switchRequest.reason = `低可见区域: 质量矩阵推荐${matrixQuality},限制质量最低为 ${LimitQuality},实际选择${Quality}`;
 
            }
            switchRequest.priority = SwitchRequest.PRIORITY.STRONG; // 设置优先级为强
        } else { // 如果面不可见
            // console.log("FACE ", info.face, "IS NOT VISIBLE. SELECTING THE LOWEST QUALITY.");


            const Quality = Math.min(LimitQuality, matrixQuality); // 不高于maxQuality-1

            switchRequest.quality = Quality; 
            switchRequest.reason = `不可见区域: 质量矩阵推荐${matrixQuality},限制质量最高为 ${LimitQuality},实际选择${Quality}`;
            // 设置原因为“面不可见，选择最低质量”
            switchRequest.priority = SwitchRequest.PRIORITY.WEAK; // 设置优先级为弱
        }


        console.log(switchRequest.reason);// 输出切换请求的原因
        return switchRequest;
    }

    function isFaceVisibleOnVP(info, center_viewport) {
        let isFaceVisible = false; // 初始化是否可见为false
        let percentageVisibleFace; // 初始化可见百分比

        for (face in center_viewport) { // 遍历中心视口中的面
            if (face.includes(info.face)) { // 如果当前面包含目标面
                isFaceVisible = true; // 设置为可见
                percentageVisibleFace = center_viewport[face]; // 获取可见百分比
                break; // 结束循环
            }
        }
        return [isFaceVisible, percentageVisibleFace]; // 返回是否可见和可见百分比
    }

    function getNearestRegionOfInterest(CvpXRadians, editInfo) {
        let abs_dist_nearest_roi = Infinity; // 初始化最近兴趣区域的绝对距离为无穷大
        let dist_nearest_roi; // 初始化最近兴趣区域的距离
        let index_dist_nearest_roi = 0; // 初始化最近兴趣区域的索引

        // console.log("editInfo['region_of_interest']",editInfo["region_of_interest"]);

        for (let i in editInfo["region_of_interest"]) {        // 计算视口的对立弧度

            let ROIXRadians = convert_normalized_to_radians(editInfo["region_of_interest"][i]["ROI_theta"]);
            // 将归一化的兴趣区域角度转换为弧度

            let CvpXOpositeRadians = CvpXRadians > 0 ? CvpXRadians - Math.PI : CvpXRadians + Math.PI;
            // 计算视口的对立弧度
            // let getRotationDirecition = CvpXRadians > 0 ? getRotationDirecitionByNegativeCvp() : getRotationDirecitionByPositiveCvp();

            let curr_dist_roi = getSphereRotation(CvpXRadians, CvpXOpositeRadians, ROIXRadians);
            // 计算当前兴趣区域的旋转距离


            if (Math.abs(curr_dist_roi) < abs_dist_nearest_roi) { // 如果当前距离小于最近距离
                index_dist_nearest_roi = i; // 更新最近兴趣区域索引
                abs_dist_nearest_roi = Math.abs(curr_dist_roi); // 更新最近距离
                dist_nearest_roi = curr_dist_roi; // 更新最近兴趣区域的距离
            }

        }
        // console.log("🚀 ~ file: FOVEditRule.js:318 ~ FOVEditRuleClass ~ abs_dist_nearest_roi", abs_dist_nearest_roi)
        return [abs_dist_nearest_roi, dist_nearest_roi, index_dist_nearest_roi];    // 返回最近距离、最近兴趣区域的距离和索引
    }

    function getSphereRotation(CvpXRadians, CvpXOpositeRadians, ROIXRadians) {
        // //console.log("ROIXRadians " + ROIXRadians);
        // //console.log("CvpXOpositeRadians " + CvpXOpositeRadians);
        // //console.log("CvpXRadians " + CvpXRadians);
        if ((CvpXRadians > 0 && ROIXRadians > 0) || (CvpXRadians < 0 && ROIXRadians < 0)) {
            // //console.log("CvpXRadians and ROIXRadians in the same quadrant")
            return ROIXRadians - CvpXRadians;
            // 如果在同一象限，直接计算差值
        }

        if (CvpXOpositeRadians > 0)// 如果对立弧度为正
        {

            // CvpXRadians is negative and ROIXRadians is positive
            if (CvpXOpositeRadians < ROIXRadians)// 如果对立弧度小于兴趣区域弧度
            {
                //Rotates to the left
                // //console.log("CvpXRadians is negative and ROIXRadians is positive Rotates to the left")
                return -1 * ((Math.PI + CvpXRadians) + (Math.PI - ROIXRadians));
                // 旋转到左侧
            }
            else {
                //Rotates to the right
                // //console.log("CvpXRadians is negative and ROIXRadians is positive Rotates to the right")
                return ROIXRadians - CvpXRadians;// 旋转到右侧
            }
        }
        else// 如果对立弧度为负
        {
            // CvpXRadians is positive and ROIXRadians is negative

            if (CvpXOpositeRadians < ROIXRadians)// 如果对立弧度小于兴趣区域弧度
            {
                //Rotates to the left
                // //console.log("CvpXRadians is positive and ROIXRadians is negative Rotates to the left")
                return -1 * (CvpXRadians - ROIXRadians);// 旋转到左侧
            }
            else {
                //Rotates to the right
                // //console.log("CvpXRadians is positive and ROIXRadians is negative Rotates to the right")
                return (Math.PI - CvpXRadians) + (Math.PI + ROIXRadians); // 旋转到右侧
            }

        }
    }

    function convert_normalized_to_radians(cvp_norm) {
        return 2 * Math.PI * cvp_norm - Math.PI;    // 将归一化值转换为弧度
    };

    instance = {
        getMaxIndex: getMaxIndex,// 定义实例方法
    };

    setup();

    return instance;
}

SalFOVRuleClass.__dashjs_factory_name = 'SalFOVRule';
SalFOVRule = dashjs.FactoryMaker.getClassFactory(SalFOVRuleClass);
