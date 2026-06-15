var FOVRule;

// 根据 FOV 选择可能的比特率的规则
//视野规则，选择最高的质量只适用于用户的视口中的面孔。不可见的面将具有最低的可用质量。创建此规则是为了演示我们如何在ABR算法的设计中使用可见人脸识别模块。它不使用任何视口预测。
function FOVRuleClass() {

    // 获取页面中具有 ng-controller=DashController 的元素
    var appElement = document.querySelector('[ng-controller=DashController]');
    // 使用 AngularJS 的方法获取该元素的作用域
    var $scope = angular.element(appElement).scope();
    // 获取 dash.js 的工厂方法
    let factory = dashjs.FactoryMaker;
    // 获取 SwitchRequest 类的工厂方法
    let SwitchRequest = factory.getClassFactoryByName('SwitchRequest');
    // 当前上下文
    let context = this.context;
    // 定义实例变量
    let instance;

    function setup() {
    }

    // 始终根据 FOV 选择比特率
    // 根据视场（FOV）选择比特率的主要方法
    function getMaxIndex(rulesContext) {

        const switchRequest = SwitchRequest(context).create();


        // 如果 rulesContext 不存在或缺少必要的方法，直接返回默认的 switchRequest
        if (!rulesContext || !rulesContext.hasOwnProperty('getMediaInfo') || !rulesContext.hasOwnProperty('getAbrController')) {
            return switchRequest;
        }

        const mediaType = rulesContext.getMediaInfo().type;
        const mediaInfo = rulesContext.getMediaInfo();
        const abrController = rulesContext.getAbrController();

        if (mediaType != "video") {  // Default settings for audio
            return switchRequest;
        }

        // 根据 FOV 计算码率
        var info = abrController.getSettings().info;
        // console.log("info", info);


        // 获取当前视场的中心点坐标
        let center_viewport_x = $scope.current_center_viewport_x;
        let center_viewport_y = $scope.current_center_viewport_y;
        // console.log("center_viewport_x", center_viewport_x, "center_viewport_y", center_viewport_y);//center_viewport_x 0 center_viewport_y 0.01602573117163386

        // 根据中心点坐标获取可见的面（例如 360 视频中的面）
        let visible_faces = $scope.get_visible_faces(center_viewport_x, center_viewport_y);
        // console.log("visible_faces", visible_faces);//{ent_video_0: 0.12, ent_video_1: 0.12, ent_video_4: 0.6}

        // 定义优先级变量
        var priorite = 0;
        // 遍历可见的面
        for (face in visible_faces) {

            // 如果当前面包含在 info.face 中，则设置优先级
            if (face.includes(info.face)) {
                isFaceVisible = true; // 标记该面为可见
                priorite = visible_faces[face] * 100; // 根据可见面计算优先级
                // console.log("Face", face, "is visible with priority", priorite);//Face ent_video_0 is visible with priority 12
                break;
            }

        }



        // computeQualities(info);  // From 0 to 100

        // 要求根据 FOV 切换到比特率
        // 设置默认的比特率质量为 0
        switchRequest.quality = 0;
        switchRequest.reason = 'Always switching to the bitrate according to FOV';
        switchRequest.priority = SwitchRequest.PRIORITY.STRONG;

        const bitrateList = abrController.getBitrateList(mediaInfo);  // List of all the selectable bitrates (A - Z)
        // 从最高比特率开始遍历
        for (let i = bitrateList.length - 1; i >= 0; i--) {
            // 如果优先级满足条件，则设置对应的质量
            if (priorite >= (i * 100 / bitrateList.length)) {
                switchRequest.quality = i;
                break;
            }
        }
        console.log("info.face", info.face, "priorite", priorite, "quality", switchRequest.quality);//info.face 0 priorite 12 quality 0

        return switchRequest;
    }


    function computeQualities(info) {
        // 定义一个函数，用于根据视野（FOV）计算质量分数。
        //纬度 = x 轴偏航
        // 经度 = Y 轴节距
        if (!info) {
            // 如果info为空，打印错误信息并返回0。
            console.log("Lack of info when computing FOV-based qualities!!!");
            return 0;
        }

        if ($scope.playerFOVScore && $scope.playerFOVScore[info.count]) {
            // 如果$scope.playerFOVScore存在且包含当前info.count的分数，则直接返回该分数。
            return $scope.playerFOVScore[info.count];
        }

        if ($scope.playerDivation && $scope.playerDivation[info.count]) {
            // 如果$scope.playerDivation存在且包含当前info.count的偏差值，则计算并返回归一化的分数。
            return 100 * (($scope.playerDivation[info.count] - Math.min($scope.playerDivation)) / (Math.max($scope.playerDivation) - Math.min($scope.playerDivation)));
        }

        if ($scope.lat == NaN || $scope.lon == NaN || $scope.lat > 90 || $scope.lat < -90 || $scope.lon > 360 || $scope.lon < 0) {
            // 如果$scope.lat或$scope.lon无效（超出范围或为NaN），打印错误信息并返回0。
            console.log("Wrong $scope.lat & $scope.lon when computing FOV-based qualities!!!");
            return 0;
        }

        if (info.face == '0') {
            // 如果info.face为'0'，根据纬度和经度计算质量分数。
            if ($scope.lat == 0 && $scope.lon % 360 == 180) {
                return 100; // 完美视野
            } else {
                if ($scope.lon % 360 <= 225 && $scope.lon % 360 >= 135) {
                    if ($scope.lat <= 45 && $scope.lat >= -45) {
                        return 75; // 较好视野
                    } else if ($scope.lat >= -80 && $scope.lat <= 80) {
                        return 50; // 中等视野
                    } else {
                        return 0; // 视野外
                    }
                } else if ($scope.lon % 360 <= 270 && $scope.lon % 360 >= 90) {
                    if ($scope.lat <= 45 && $scope.lat >= -45) {
                        return 50; // 中等视野
                    } else if ($scope.lat >= -80 && $scope.lat <= 80) {
                        return 25; // 较差视野
                    } else {
                        return 0; // 视野外
                    }
                } else {
                    return 0; // 视野外
                }
            }
        }

        if (info.face == '1') {
            // 如果info.face为'1'，根据纬度和经度计算质量分数。
            if ($scope.lat == 0 && $scope.lon % 360 == 0) {
                return 100; // 完美视野
            } else {
                if ($scope.lon % 360 <= 45 || $scope.lon % 360 >= 315) {
                    if ($scope.lat <= 45 && $scope.lat >= -45) {
                        return 75; // 较好视野
                    } else if ($scope.lat >= -80 && $scope.lat <= 80) {
                        return 50; // 中等视野
                    } else {
                        return 0; // 视野外
                    }
                } else if ($scope.lon % 360 <= 90 || $scope.lon % 360 >= 270) {
                    if ($scope.lat <= 45 && $scope.lat >= -45) {
                        return 50; // 中等视野
                    } else if ($scope.lat >= -80 && $scope.lat <= 80) {
                        return 25; // 较差视野
                    } else {
                        return 0; // 视野外
                    }
                } else {
                    return 0; // 视野外
                }
            }
        }

        if (info.face == '2') {
            // 如果info.face为'2'，根据纬度计算质量分数。
            if ($scope.lat >= 85) {
                return 100; // 完美视野
            } else if ($scope.lat >= 80) {
                return 75; // 较好视野
            } else if ($scope.lat >= 45) {
                return 50; // 中等视野
            } else if ($scope.lat >= 0) {
                return 25; // 较差视野
            } else {
                return 0; // 视野外
            }
        }

        if (info.face == '3') {
            // 如果info.face为'3'，根据纬度计算质量分数。
            if ($scope.lat <= -85) {
                return 100; // 完美视野
            } else if ($scope.lat <= -80) {
                return 75; // 较好视野
            } else if ($scope.lat <= -45) {
                return 50; // 中等视野
            } else if ($scope.lat <= 0) {
                return 25; // 较差视野
            } else {
                return 0; // 视野外
            }
        }

        if (info.face == '4') {
            // 如果info.face为'4'，根据纬度和经度计算质量分数。
            if ($scope.lat == 0 && $scope.lon % 360 == 90) {
                return 100; // 完美视野
            } else {
                if ($scope.lon % 360 <= 135 && $scope.lon % 360 >= 45) {
                    if ($scope.lat <= 45 && $scope.lat >= -45) {
                        return 75; // 较好视野
                    } else if ($scope.lat >= -80 && $scope.lat <= 80) {
                        return 50; // 中等视野
                    } else {
                        return 0; // 视野外
                    }
                } else if ($scope.lon % 360 <= 180 && $scope.lon % 360 >= 0) {
                    if ($scope.lat <= 45 && $scope.lat >= -45) {
                        return 50; // 中等视野
                    } else if ($scope.lat >= -80 && $scope.lat <= 80) {
                        return 25; // 较差视野
                    } else {
                        return 0; // 视野外
                    }
                } else {
                    return 0; // 视野外
                }
            }
        }

        if (info.face == '5') {
            // 如果info.face为'5'，根据纬度和经度计算质量分数。
            if ($scope.lat == 0 && $scope.lon % 360 == 270) {
                return 100; // 完美视野
            } else {
                if ($scope.lon % 360 <= 315 && $scope.lon % 360 >= 225) {
                    if ($scope.lat <= 45 && $scope.lat >= -45) {
                        return 75; // 较好视野
                    } else if ($scope.lat >= -80 && $scope.lat <= 80) {
                        return 50; // 中等视野
                    } else {
                        return 0; // 视野外
                    }
                } else if ($scope.lon % 360 <= 360 && $scope.lon % 360 >= 180) {
                    if ($scope.lat <= 45 && $scope.lat >= -45) {
                        return 50; // 中等视野
                    } else if ($scope.lat >= -80 && $scope.lat <= 80) {
                        return 25; // 较差视野
                    } else {
                        return 0; // 视野外
                    }
                } else {
                    return 0; // 视野外
                }
            }
        }

        return 0;
    }

    instance = {
        getMaxIndex: getMaxIndex,
        computeQualities: computeQualities
    };

    setup();

    return instance;
}

FOVRuleClass.__dashjs_factory_name = 'FOVRule';
FOVRule = dashjs.FactoryMaker.getClassFactory(FOVRuleClass);

