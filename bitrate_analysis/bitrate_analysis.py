import os
import numpy as np
import matplotlib.pyplot as plt
import seaborn as sns
from collections import defaultdict
import matplotlib
from matplotlib.font_manager import FontProperties
from adjustText import adjust_text

# 配置参数
base_dir = r"C:\Users\jj\Desktop\research\360-Video-Streaming-Adaptive-Streaming\360Aumira\nginx_web\360Aumira"
scenarios = {
    "whole_video": r"01_1\video_size",  # 整个视频
    "6_faces": r"01_1x6_t\video_size_face",  # 6个面
    "72_tiles": r"01_12x6\video_size_tiled"  # 72个瓦片
}

# 设置输出目录
output_dir = os.path.join(base_dir, "bitrate_analysis")
os.makedirs(output_dir, exist_ok=True)

quality_levels = 6  # 质量等级数量
faces = 6  # 面数
tile_layout = (3, 4)  # 瓦片布局 (行数, 列数)

# 解决中文显示问题 - 更可靠的方法
try:
    # 尝试使用系统安装的中文字体
    chinese_font = FontProperties(fname=r"C:\Windows\Fonts\msyh.ttc")  # 微软雅黑
    print("使用微软雅黑字体显示中文")
except:
    try:
        # 尝试使用SimHei字体
        chinese_font = FontProperties(fname=r"C:\Windows\Fonts\simhei.ttf")
        print("使用SimHei字体显示中文")
    except:
        # 最后尝试使用系统默认支持中文的字体
        chinese_font = FontProperties(family='sans-serif')
        print("使用系统默认字体显示中文，可能不支持所有字符")

# 全局设置
plt.rcParams['axes.unicode_minus'] = False  # 正确显示负号
matplotlib.rcParams.update({'font.size': 10})  # 设置全局字体大小

# 存储结果的数据结构
results = {
    "whole_video": defaultdict(list),
    "6_faces": defaultdict(list),
    "72_tiles": defaultdict(lambda: defaultdict(list))
}

# 1. 读取整个视频的数据
print("读取整个视频数据...")
whole_dir = os.path.join(base_dir, scenarios["whole_video"])
for q in range(1, quality_levels + 1):
    file_path = os.path.join(whole_dir, f"quality{q}.txt")
    if os.path.exists(file_path):
        with open(file_path, 'r') as f:
            sizes = [int(line.strip()) for line in f if line.strip()]
            results["whole_video"][q] = sizes
            print(f"  质量 {q}: 读取 {len(sizes)} 个分片")
    else:
        print(f"  警告: 文件不存在 {file_path}")

# 2. 读取6个面的数据
print("\n读取6个面数据...")
faces_dir = os.path.join(base_dir, scenarios["6_faces"])
for face in range(faces):
    for q in range(1, quality_levels + 1):
        file_path = os.path.join(faces_dir, f"face{face}_tile0x0_quality{q}.txt")
        if os.path.exists(file_path):
            with open(file_path, 'r') as f:
                sizes = [int(line.strip()) for line in f if line.strip()]
                results["6_faces"][q].append(sizes)
        else:
            print(f"  警告: 文件不存在 {file_path}")

# 3. 读取72个瓦片的数据
print("\n读取72个瓦片数据...")
tiles_dir = os.path.join(base_dir, scenarios["72_tiles"])
for face in range(faces):
    for row in range(tile_layout[0]):
        for col in range(tile_layout[1]):
            for q in range(1, quality_levels + 1):
                file_path = os.path.join(tiles_dir, f"face{face}_tile{row}x{col}_quality{q}.txt")
                if os.path.exists(file_path):
                    with open(file_path, 'r') as f:
                        sizes = [int(line.strip()) for line in f if line.strip()]
                        results["72_tiles"][q][(face, row, col)] = sizes
                        # print(f"  质量 {q}, 面 {face}, 瓦片 ({row}, {col}): 读取 {len(sizes)} 个分片")

                else:
                    print(f"  警告: 文件不存在 {file_path}")

# 4. 分析数据
print("\n分析数据...")

# 存储分析结果
analysis_results = []

# 对每个质量等级进行分析
for q in range(1, quality_levels + 1):
    # 整个视频的总比特率
    whole_total = sum(results["whole_video"][q])
    whole_avg_per_sec = np.mean(results["whole_video"][q]) / 1024  # KB/秒

    # 6个面的总比特率（所有面之和）
    faces_total = sum(sum(sizes) for sizes in results["6_faces"][q])
    # 计算每秒数据量：所有面每秒分片大小之和
    num_segments = len(results["6_faces"][q][0]) if results["6_faces"][q] else 0
    if num_segments > 0:
        # 对于每个时间点，计算所有面的分片大小之和，然后求平均
        faces_avg_per_sec = np.mean([
            sum(face_sizes[i] for face_sizes in results["6_faces"][q])
            for i in range(num_segments)
        ]) / 1024  # KB/秒
    else:
        faces_avg_per_sec = 0

    # 72个瓦片的总比特率（所有瓦片之和）
    tiles_total = sum(sum(sizes) for sizes_list in results["72_tiles"][q].values() for sizes in [sizes_list])
    # 计算每秒数据量：所有瓦片每秒分片大小之和
    if results["72_tiles"][q]:
        first_tile = next(iter(results["72_tiles"][q].values()))
        num_segments = len(first_tile)
        tiles_avg_per_sec = np.mean([
            sum(tile_sizes[i] for tile_sizes in results["72_tiles"][q].values())
            for i in range(num_segments)
        ]) / 1024  # KB/秒
    else:
        tiles_avg_per_sec = 0

    # 计算差异百分比
    faces_diff = (faces_total - whole_total) / whole_total * 100
    tiles_diff = (tiles_total - whole_total) / whole_total * 100
    faces_vs_tiles_diff = (faces_total - tiles_total) / tiles_total * 100

    analysis_results.append({
        "quality": q,
        "whole_size": whole_total,
        "6_faces_size": faces_total,
        "72_tiles_size": tiles_total,
        "whole_avg_per_sec": whole_avg_per_sec,
        "faces_avg_per_sec": faces_avg_per_sec,
        "tiles_avg_per_sec": tiles_avg_per_sec,
        "faces_diff": faces_diff,
        "tiles_diff": tiles_diff,
        "faces_vs_tiles_diff": faces_vs_tiles_diff
    })

    print(f"质量 {q}:")
    print(f"  整个视频: {whole_avg_per_sec:.2f} KB/秒")
    print(f"  6个面: {faces_avg_per_sec:.2f} KB/秒 ({faces_diff:+.2f}%)")
    print(f"  72瓦片: {tiles_avg_per_sec:.2f} KB/秒 ({tiles_diff:+.2f}%)")
    print(f"  6个面 vs 72瓦片: {faces_vs_tiles_diff:+.2f}%")

# 5. 可视化分析
print("\n生成可视化图表...")
sns.set(style="whitegrid")
plt.figure(figsize=(15, 12))  # 增加高度以适应新图表

# 子图1: 总大小比较
plt.subplot(2, 2, 1)
qualities = [r["quality"] for r in analysis_results]
whole_sizes = [r["whole_size"] / (1024 * 1024) for r in analysis_results]  # 转换为MB
faces_sizes = [r["6_faces_size"] / (1024 * 1024) for r in analysis_results]
tiles_sizes = [r["72_tiles_size"] / (1024 * 1024) for r in analysis_results]

line1, = plt.plot(qualities, whole_sizes, 'o-', label="整个视频")
line2, = plt.plot(qualities, faces_sizes, 's-', label="6个面")
line3, = plt.plot(qualities, tiles_sizes, 'd-', label="72瓦片")
plt.title("不同划分方式的总比特率比较", fontproperties=chinese_font)
plt.xlabel("质量等级", fontproperties=chinese_font)
plt.ylabel("总比特率 (MB)", fontproperties=chinese_font)
plt.legend(prop=chinese_font)
plt.xticks(qualities)

# # 添加具体数值标注
# for i, q in enumerate(qualities):
#     plt.annotate(f"{whole_sizes[i]:.1f} MB", (q, whole_sizes[i]),
#                  textcoords="offset points", xytext=(0,10), ha='center')
#     plt.annotate(f"{faces_sizes[i]:.1f} MB", (q, faces_sizes[i]),
#                  textcoords="offset points", xytext=(0,10), ha='center')
#     plt.annotate(f"{tiles_sizes[i]:.1f} MB", (q, tiles_sizes[i]),
#                  textcoords="offset points", xytext=(0,10), ha='center')

texts = []
for i, q in enumerate(qualities):
    texts.append(plt.text(q, whole_sizes[i], f"{whole_sizes[i]:.1f}", ha='center', va='center', fontsize=12))
    texts.append(plt.text(q, faces_sizes[i], f"{faces_sizes[i]:.1f}", ha='center', va='center', fontsize=12))
    texts.append(plt.text(q, tiles_sizes[i], f"{tiles_sizes[i]:.1f}", ha='center', va='center', fontsize=12))

adjust_text(texts, only_move={'points': 'y', 'texts': 'y'}, arrowprops=dict(arrowstyle='-', color='gray', lw=0.5))

# 子图2: 差异百分比（保持不变）
plt.subplot(2, 2, 2)
faces_diffs = [r["faces_diff"] for r in analysis_results]
tiles_diffs = [r["tiles_diff"] for r in analysis_results]

bar_width = 0.4
bar1 = plt.bar(np.array(qualities) - bar_width/2, faces_diffs, width=bar_width,
               label="6个面 vs 整个视频")
bar2 = plt.bar(np.array(qualities) + bar_width/2, tiles_diffs, width=bar_width,
               label="72瓦片 vs 整个视频")
plt.title("划分方式带来的比特率变化", fontproperties=chinese_font)
plt.xlabel("质量等级", fontproperties=chinese_font)
plt.ylabel("差异百分比 (%)", fontproperties=chinese_font)
plt.axhline(y=0, color='r', linestyle='--')
plt.legend(prop=chinese_font)
plt.xticks(qualities)

# 添加具体数值标注
for bar in bar1:
    height = bar.get_height()
    plt.annotate(f"{height:.1f}%",
                 xy=(bar.get_x() + bar.get_width() / 2, height),
                 xytext=(0, 3),  # 3 points vertical offset
                 textcoords="offset points",
                 ha='center', va='bottom')

for bar in bar2:
    height = bar.get_height()
    plt.annotate(f"{height:.1f}%",
                 xy=(bar.get_x() + bar.get_width() / 2, height),
                 xytext=(0, 3),  # 3 points vertical offset
                 textcoords="offset points",
                 ha='center', va='bottom')


# 子图3: 每秒平均分片大小 (KB/秒)
plt.subplot(2, 2, 3)
whole_avg = [r["whole_avg_per_sec"] for r in analysis_results]
faces_avg = [r["faces_avg_per_sec"] for r in analysis_results]
tiles_avg = [r["tiles_avg_per_sec"] for r in analysis_results]

line1, = plt.plot(qualities, whole_avg, 'o-', label="整个视频")
line2, = plt.plot(qualities, faces_avg, 's-', label="6个面")
line3, = plt.plot(qualities, tiles_avg, 'd-', label="72瓦片")
plt.title("每秒平均分片大小比较", fontproperties=chinese_font)
plt.xlabel("质量等级", fontproperties=chinese_font)
plt.ylabel("平均分片大小 (KB/秒)", fontproperties=chinese_font)
plt.legend(prop=chinese_font)
plt.xticks(qualities)
# # 添加具体数值标注
# for i, q in enumerate(qualities):
#     plt.annotate(f"{avg_sizes[0][i]:.1f} KB", (q, avg_sizes[0][i]),
#                  textcoords="offset points", xytext=(0,10), ha='center')
#     plt.annotate(f"{avg_sizes[1][i]:.1f} KB", (q, avg_sizes[1][i]),
#                  textcoords="offset points", xytext=(0,10), ha='center')
#     plt.annotate(f"{avg_sizes[2][i]:.1f} KB", (q, avg_sizes[2][i]),
#                  textcoords="offset points", xytext=(0,10), ha='center')

texts = []
for i, q in enumerate(qualities):
    texts.append(plt.text(q, whole_avg[i], f"{whole_avg[i]:.1f}", ha='center', va='center', fontsize=12))
    texts.append(plt.text(q, faces_avg[i], f"{faces_avg[i]:.1f}", ha='center', va='center', fontsize=12))
    texts.append(plt.text(q, tiles_avg[i], f"{tiles_avg[i]:.1f}", ha='center', va='center', fontsize=12))

adjust_text(texts, only_move={'points': 'y', 'texts': 'y'}, arrowprops=dict(arrowstyle='-', color='gray', lw=0.5))

# 子图4: 6个面 vs 72个瓦片的差异百分比
plt.subplot(2, 2, 4)
faces_vs_tiles_diffs = [r["faces_vs_tiles_diff"] for r in analysis_results]

bar_width = 0.6
bars = plt.bar(qualities, faces_vs_tiles_diffs, width=bar_width,
               color=['skyblue' if diff >= 0 else 'salmon' for diff in faces_vs_tiles_diffs])
plt.title("6个面 vs 72个瓦片的比特率差异", fontproperties=chinese_font)
plt.xlabel("质量等级", fontproperties=chinese_font)
plt.ylabel("差异百分比 (%)", fontproperties=chinese_font)
plt.axhline(y=0, color='r', linestyle='--')
plt.xticks(qualities)

# 添加具体数值标注
for bar in bars:
    height = bar.get_height()
    plt.annotate(f"{height:.1f}%",
                 xy=(bar.get_x() + bar.get_width() / 2, height),
                 xytext=(0, 3),  # 3 points vertical offset
                 textcoords="offset points",
                 ha='center', va='bottom' if height >= 0 else 'top')

plt.tight_layout()

# 保存到指定目录
output_path = os.path.join(output_dir, "bitrate_analysis.png")
plt.savefig(output_path, dpi=300, bbox_inches='tight')
print(f"分析图表已保存至: {output_path}")

# 显示图表（可选）
plt.show()