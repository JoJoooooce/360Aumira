
//视口prediction_seconds变量
const center_viewport_x = [];
const center_viewport_y = [];
const frame_array = [];

let cvp_x;
let cvp_y;

let lr_width;
let lr_height;

var new_width = undefined;
var new_height = undefined;

function update_center_viewport() {
        try {
                var frameObj = document.getElementById('frame');
                if (!frameObj || !frameObj.contentWindow) {
                        console.log('等待 iframe 加载...');
                        setTimeout(update_center_viewport, 500);
                        return;
                }

                var scene = frameObj.contentWindow.document.querySelector('a-scene');
                if (!scene) {
                        console.log('等待 A-Frame 场景...');
                        setTimeout(update_center_viewport, 500);
                        return;
                }

                // 等待场景完全加载
                if (!scene.hasLoaded) {
                        scene.addEventListener('loaded', function () {
                                console.log('A-Frame 场景已加载，开始视口追踪');
                                update_center_viewport();
                        });
                        return;
                }

                var camera = scene.camera;
                var sky_sphere = scene.children[1]; // sky_sphere

                if (!camera || !sky_sphere) {
                        console.log('等待相机和天空球加载...');
                        setTimeout(update_center_viewport, 500);
                        return;
                }

                var sphere_mesh = sky_sphere.object3DMap.mesh;
                if (!sphere_mesh) {
                        console.log('等待球面网格加载...');
                        setTimeout(update_center_viewport, 500);
                        return;
                }

                const newRaycaster = new THREE.Raycaster();
                const mouse = new THREE.Vector2(0, 0);
                newRaycaster.setFromCamera(mouse, camera);

                let intersection = [];
                sphere_mesh.raycast(newRaycaster, intersection);

                if (intersection.length > 0) {
                        var cvp_x_norm = intersection[0].uv.x;
                        var cvp_y_norm = intersection[0].uv.y;

                        var cvp_x_radians = convert_normalized_to_radians(cvp_x_norm);
                        var cvp_y_radians = convert_normalized_to_radians(cvp_y_norm);

                        // 更新历史数据
                        center_viewport_x.push(cvp_x_radians);
                        center_viewport_y.push(cvp_y_radians);

                        var appElement = document.querySelector('[ng-controller=DashController]');
                        if (appElement) {
                                var $scope = angular.element(appElement).scope();
                                var currentFrame = $scope.frameNumber ? $scope.frameNumber.get() : 0;
                                const nb_samples_viewport = $scope.videoFrameRate || 30;

                                frame_array.push(currentFrame);

                                // 限制数组长度
                                if (frame_array.length > nb_samples_viewport) {
                                        center_viewport_x.shift();
                                        center_viewport_y.shift();
                                        frame_array.shift();
                                }

                                // 更新 Angular scope
                                $scope.center_viewport_x = center_viewport_x;
                                $scope.center_viewport_y = center_viewport_y;
                                $scope.current_center_viewport_x = cvp_x_radians;
                                $scope.current_center_viewport_y = cvp_y_radians;
                                $scope.frame_array = frame_array;

                                // 调试输出
                                if (frame_array.length % 30 === 0) { // 每30帧输出一次
                                        console.log(`视口追踪: x=${cvp_x_radians.toFixed(3)}, y=${cvp_y_radians.toFixed(3)}, 历史数据: ${frame_array.length} 帧`);
                                }

                                if (!$scope.$$phase) {
                                        $scope.$apply();
                                }
                        }
                } else {
                        console.warn('射线检测未命中球面');
                }

                requestAnimationFrame(update_center_viewport);

        } catch (error) {
                console.error('视口追踪错误:', error);
                setTimeout(update_center_viewport, 1000);
        }
}
