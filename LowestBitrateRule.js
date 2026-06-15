var LowestBitrateRule;// 定义一个变量，用于存储最低码率规则的工厂实例

// 选择可能的最低比特率的规则
function LowestBitrateRuleClass() {

    let factory = dashjs.FactoryMaker; // 获取 dash.js 的工厂对象
    let SwitchRequest = factory.getClassFactoryByName('SwitchRequest'); // 获取 SwitchRequest 类的工厂
    let DashMetrics = factory.getSingletonFactoryByName('DashMetrics'); // 获取 DashMetrics 单例工厂
    let StreamController = factory.getSingletonFactoryByName('StreamController'); // 获取 StreamController 单例工厂
    let context = this.context; // 获取当前上下文
    let instance; // 定义一个变量，用于存储类的实例

    function setup() {
        // 初始化设置（当前为空）
    }

    // 始终选择最低比特率
    function getMaxIndex(rulesContext) {
        //console.log("rulesContext: ", rulesContext);
        //console.log("rulesContext.getMediaInfo(): ", rulesContext.getMediaInfo());
        const switchRequest = SwitchRequest(context).create();// 创建一个新的 SwitchRequest 对象

        // 如果 rulesContext 不存在或缺少必要方法，直接返回默认的 switchRequest
        if (!rulesContext || !rulesContext.hasOwnProperty('getMediaInfo') || !rulesContext.hasOwnProperty('getAbrController')) {
            return switchRequest;
        }

        const mediaType = rulesContext.getMediaInfo().type; // 获取媒体类型（如视频或音频）
        const mediaInfo = rulesContext.getMediaInfo(); // 获取媒体信息
        const abrController = rulesContext.getAbrController(); // 获取 ABR 控制器
        let dashMetrics = DashMetrics(context).getInstance(); // 获取 DashMetrics 实例
        let streamController = StreamController(context).getInstance(); // 获取 StreamController 实例

        var appElement = document.querySelector('[ng-controller=DashController]'); // 获取 AngularJS 控制器的 DOM 元素
        var $scope = angular.element(appElement).scope(); // 获取 AngularJS 的 $scope 对象
        let center_viewport_x = $scope.center_viewport_x; // 获取视口中心的 x 坐标
        let center_viewport_y = $scope.center_viewport_y; // 获取视口中心的 y 坐标
        // console.log("streamController: ", streamController);
        // console.log("$center_viewport_x", $scope.center_viewport_x);
        // console.log("$time_array", $scope.time_array);
        
        // 如果媒体类型不是视频，直接返回默认的 switchRequest
        if (mediaType != "video") {  // 音频的默认设置
            return switchRequest;           
        }

        // 要求切换到最低比特率
        switchRequest.quality = 0; // 默认选择第一个码率
        switchRequest.reason = 'Always switching to the lowest bitrate'; // 设置切换原因
        switchRequest.priority = SwitchRequest.PRIORITY.STRONG; // 设置切换优先级为强制

        const bitrateList = abrController.getBitrateList(mediaInfo);  // 所有可选比特率的列表

        let tag = 0; // 初始化最低码率的索引为 0
        if (bitrateList.length <= 1) { // 如果码率列表只有一个或为空，直接返回默认的 switchRequest
            return switchRequest;
        }
        for (let i = 1; i < bitrateList.length; i++) {  // 选择最低比特率
            if (bitrateList[i].bitrate < bitrateList[tag].bitrate) { // 如果当前码率比之前记录的最低码率更低
                tag = i; // 更新最低码率的索引
            }
        }



        switchRequest.quality = tag; // 设置切换请求的码率索引为最低码率的索引

        return switchRequest; // 返回切换请求对象
    }

    instance = {
        getMaxIndex: getMaxIndex,
    };

    setup();

    return instance;
}

LowestBitrateRuleClass.__dashjs_factory_name = 'LowestBitrateRule';
LowestBitrateRule = dashjs.FactoryMaker.getClassFactory(LowestBitrateRuleClass);

