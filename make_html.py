def generate_aframe_html(output_file="6_4_3.html"):
    # 配置参数
    tile_width = 480
    tile_height = 360
    rows = 4
    cols = 3
    faces = 6

    # 创建HTML文件内容
    html_content = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8"/>
    <title>VR_PLAYER</title>
    <script src="../../aframe/dist/aframe-master.js"></script>
    <style>
        body {{ background-color: #000000; }}
    </style>
</head>
<body>
    <a-scene>
        <a-assets>
            <!-- 72个视频元素 (6面x4行x3列) -->
"""

    # 添加视频资源
    for i in range(faces * rows * cols):
        html_content += f'            <video id="video_{i}" preload="auto" width="{tile_width}" height="{tile_height}" autoplay loop crossorigin="anonymous" muted></video>\n'

    html_content += """            <audio id="audio"></audio>
        </a-assets>
"""

    # 生成实体
    entities = []
    for face in range(faces):
        for row in range(rows):
            for col in range(cols):
                video_id = face * rows * cols + row * cols + col
                position = ""
                rotation = ""

                # 根据面计算位置和旋转
                if face == 0:  # 右面
                    x = 720
                    y = 540 - row * 360
                    z = -480 + col * 480
                    position = f"{x} {y} {z}"
                    rotation = "0 270 0"

                elif face == 1:  # 左面
                    x = -720
                    y = 540 - row * 360
                    z = 480 - col * 480
                    position = f"{x} {y} {z}"
                    rotation = "0 90 0"

                elif face == 2:  # 顶面
                    x = -480 + col * 480
                    y = 720
                    z = 540 - row * 360
                    position = f"{x} {y} {z}"
                    rotation = "90 0 180"  # 注意：这里添加了Z轴180度旋转

                elif face == 3:  # 底面
                    x = -480 + col * 480
                    y = -720
                    z = -540 + row * 360
                    position = f"{x} {y} {z}"
                    rotation = "-90 180 180"  # 注意：这里添加了Z轴180度旋转

                elif face == 4:  # 前面
                    x = -480 + col * 480
                    y = 540 - row * 360
                    z = -720
                    position = f"{x} {y} {z}"
                    rotation = "0 0 0"

                elif face == 5:  # 后面
                    x = 480 - col * 480
                    y = 540 - row * 360
                    z = 720
                    position = f"{x} {y} {z}"
                    rotation = "0 180 0"

                # 创建实体
                entity = f"""
        <a-entity material="shader: flat; src: #video_{video_id}"
                  geometry="primitive: plane; width:{tile_width}; height:{tile_height};"
                  position="{position}"
                  rotation="{rotation}">
        </a-entity>"""
                entities.append(entity)

    # 添加实体到HTML
    html_content += "\n".join(entities)

    # 完成HTML文件
    html_content += """
    </a-scene>
</body>
</html>"""

    # 写入文件
    with open(output_file, "w") as f:
        f.write(html_content)

    print(f"成功生成 {output_file} 文件")


# 生成HTML文件
generate_aframe_html()