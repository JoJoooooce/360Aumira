var HighestBitrateRule; // 定义一个变量，用于存储最高码率规则的工厂实例

// 定义一个类，用于实现最高码率规则
function HighestBitrateRuleClass() {

    let factory = dashjs.FactoryMaker; // 获取 dash.js 的工厂对象
    let SwitchRequest = factory.getClassFactoryByName('SwitchRequest'); // 获取 SwitchRequest 类的工厂
    let context = this.context; // 获取当前上下文
    let instance; // 定义一个变量，用于存储类的实例

    function setup() {
        // 初始化设置（当前为空）
    }

    // 实现选择最高码率的逻辑
    function getMaxIndex(rulesContext) {
        const switchRequest = SwitchRequest(context).create(); // 创建一个新的 SwitchRequest 对象

        console.log('Function getMaxIndex called'); // 测试是否进入函数

        // 如果 rulesContext 不存在或缺少必要方法，直接返回默认的 switchRequest
        if (!rulesContext || !rulesContext.hasOwnProperty('getMediaInfo') || !rulesContext.hasOwnProperty('getAbrController')) {
            return switchRequest;
        }

        const mediaType = rulesContext.getMediaInfo().type; // 获取媒体类型（如视频或音频）
        const mediaInfo = rulesContext.getMediaInfo(); // 获取媒体信息
        // console.log('Media Info:', mediaInfo); // 打印媒体信息以供调试

        const abrController = rulesContext.getAbrController(); // 获取 ABR 控制器
        // console.log('ABR Controller:', abrController); // 打印 ABR 控制器以供调试

        // 如果媒体类型不是视频，直接返回默认的 switchRequest
        if (mediaType != "video") {
            return switchRequest;
        }

        // 设置默认的切换请求参数
        switchRequest.quality = 0; // 默认选择第一个码率
        switchRequest.reason = 'Always switching to the highest bitrate'; // 设置切换原因
        switchRequest.priority = SwitchRequest.PRIORITY.STRONG; // 设置切换优先级为强制

        const bitrateList = abrController.getBitrateList(mediaInfo); // 获取所有可选择的码率列表
        // console.log("bitrateList: ", bitrateList);// 打印码率列表以供调试

        let tag = 0; // 初始化最高码率的索引为 0
        if (bitrateList.length <= 1) { // 如果码率列表只有一个或为空，直接返回默认的 switchRequest
            return switchRequest;
        }
        for (let i = 1; i < bitrateList.length; i++) { // 遍历码率列表，找到最高码率的索引
            if (bitrateList[i].bitrate > bitrateList[tag].bitrate) { // 如果当前码率比之前记录的最高码率更高
                tag = i; // 更新最高码率的索引
            }
        }
        switchRequest.quality = tag; // 设置切换请求的码率索引为最高码率的索引


        // console.log(`Switch request: quality=${switchRequest.quality}, reason=${switchRequest.reason}`);
        // 返回最终的切换请求
        return switchRequest; // 返回切换请求对象
    }

    instance = {
        getMaxIndex: getMaxIndex, // 将 getMaxIndex 方法暴露给外部
    };

    setup(); // 调用初始化方法

    return instance; // 返回类的实例
}

HighestBitrateRuleClass.__dashjs_factory_name = 'HighestBitrateRule'; // 设置工厂名称为 'HighestBitrateRule'
HighestBitrateRule = dashjs.FactoryMaker.getClassFactory(HighestBitrateRuleClass); // 注册最高码率规则的工厂