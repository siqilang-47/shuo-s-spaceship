# 可替换素材清单

> 这个文件由 `npm run assets:doc` 自动生成（`npm run inbox` 整理收件箱后也会自动更新），**不要手动改**。
> 状态：**正式** = 文件已经放好；**占位** = 还没有，网站暂时用代替品（几何体、纯色、提示文字）显示。
> 换素材最省事的办法：把文件按下面「收件箱文件名」放进 `_inbox/`，让 AI 助手整理收件箱。

## 一、3D 模型（21 / 24 已换成正式模型）

收件箱文件名：`模型-物件名.glb`（比如 `模型-黑猫水杯.glb`），会自动压缩后放到下面的路径。
格式：glb（或 gltf），每个不超过 5 MB；正面朝 +Z（Blender 里是朝 -Y），单位米。
大小和位置会自动对齐到占位几何体；还不对的话改 `src/scene/objects.ts` 里这个物件的 scale / offset / rotation。
房间壳（`模型-房间.glb`）不缩放、原点放在地板中心；部件命名和尺寸见 `docs/SCENE_SPEC.md`。
左墙（电视墙、专辑柜、唱片机、信箱、舷窗、左墙装饰）和黑猫是从 Blender 文件按集合导出来的，**不缩放、按 Blender 里的位置原样摆**（`objects.ts` 的 `blender` 字段）；换模型时同名覆盖下面的文件就行，导出方法见 `docs/SCENE_SPEC.md` 4.3。

| 物件 | id | 文件路径 | 能点吗 | 状态 |
| --- | --- | --- | --- | --- |
| 房间 | `room` | `public/assets/models/room.glb` | 房间壳 | 正式 |
| 书桌 | `desk` | `public/assets/models/desk.glb` | 装饰 | 正式 |
| 台历 | `calendar` | `public/assets/models/calendar.glb` | 能 | 占位（文件还没放） |
| 电脑 | `computer` | `public/assets/models/computer.glb` | 能 | 正式 |
| 双城之战手稿 | `manuscript` | `public/assets/models/manuscript.glb` | 能 | 正式 |
| 笔 | `pen` | `public/assets/models/pen.glb` | 装饰 | 占位（文件还没放） |
| 少年新知杂志 | `magazine` | `public/assets/models/magazine.glb` | 装饰 | 正式 |
| 黑猫水杯 | `mug` | `public/assets/models/mug.glb` | 装饰 | 正式 |
| 椅子 | `chair` | `public/assets/models/chair.glb` | 装饰 | 正式 |
| 驾驶舱窗 | `cockpit-window` | `public/assets/models/cockpit-window.glb` | 能 | 占位（文件还没放） |
| 专辑柜 | `album-shelf` | `public/assets/models/albumshelf.glb` | 能 | 正式 |
| 黑胶唱片机 | `record-player` | `public/assets/models/turntable.glb` | 能 | 正式 |
| 小蛙 | `tvwall` | `public/assets/models/tvwall.glb` | 能 | 正式 |
| 信件和信箱 | `mailbox` | `public/assets/models/mailbox.glb` | 能 | 正式 |
| 舷窗 | `porthole` | `public/assets/models/porthole.glb` | 能 | 正式 |
| 左墙装饰 | `leftdecor` | `public/assets/models/leftdecor.glb` | 装饰 | 正式 |
| 照片墙 | `photo-wall` | `public/assets/models/photowall.glb` | 能 | 正式 |
| 黑猫和猫粮盆 | `cat` | `public/assets/models/cat.glb` | 能 | 正式 |
| 猫窝 | `cat-bed` | `public/assets/models/catcorner.glb` | 装饰 | 正式 |
| 保险柜 | `safe` | `public/assets/models/safe.glb` | 能 | 正式 |
| 后墙装饰 | `backdecor` | `public/assets/models/backdecor.glb` | 装饰 | 正式 |
| 吧台 | `bar` | `public/assets/models/bar.glb` | 能 | 正式 |
| 酒架 | `barshelf` | `public/assets/models/barshelf.glb` | 装饰 | 正式 |
| 红色电话 | `redphone` | `public/assets/models/phone.glb` | 能 | 正式 |

## 二、物件表面贴的远看图

这些图直接贴在飞船里的物件上。路径写在右边那个 JSON 字段里，换图改 JSON 或者同名覆盖文件。

| 物件 | 贴的图（JSON 字段） | 文件路径 | 状态 |
| --- | --- | --- | --- |
| 台历 | `desk.calendar.desk` | `public/assets/textures/calendar-desk.webp` | 正式 |
| 电脑 | `computer.desktop.wallpaper` | `public/assets/textures/desktop-wallpaper.jpg` | 正式 |
| 双城之战手稿 | `desk.manuscript.pages.0` | `public/assets/textures/manuscript-1.webp` | 正式 |
| 双城之战手稿 | `desk.manuscript.pages.1` | `public/assets/textures/manuscript-2.webp` | 正式 |
| 双城之战手稿 | `desk.manuscript.pages.2` | `public/assets/textures/manuscript-3.webp` | 正式 |
| 少年新知杂志 | `desk.magazineCover` | `public/assets/textures/magazine-cover.webp` | 正式 |

## 三、各个 JSON 里的图片、音频、视频

### 电脑（视频、桌面壁纸）（`public/content/computer.json`）

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 电脑「影视」视频 | `public/assets/video/clip.mp4` | mp4（H.264），720p，10–20 秒 | 正式 |
| 视频还没播放时的封面 | `public/assets/video/clip-poster.jpg` | jpg，1280×720 | 正式 |
| 电脑桌面壁纸（飞船里的屏幕也贴它，两边都按比例铺满、居中裁掉多的） | `public/assets/textures/desktop-wallpaper.jpg` | jpg / webp，16:9，1280×720 左右 | 正式 |

### 像素小游戏 Shuo's adventure（五关的台词、玩法说明、奖励）（`public/content/game.json`）

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| game.player | `public/assets/game/player.png` | — | 正式 |
| game.giveUp.times[].sound | `public/assets/game/giveup-1.mp3` | — | 正式 |
| game.giveUp.times[].sound | `public/assets/game/giveup-2.mp3` | — | 正式 |
| 小游戏「1900」这一关的背景音乐（进关卡循环） | `public/assets/audio/game/level-1.mp3` | mp3，128kbps，≤ 3 MB，能首尾相接循环 | 正式 |
| 小游戏「微岚」这一关的背景音乐（进关卡循环） | `public/assets/audio/game/level-2.mp3` | mp3，128kbps，≤ 3 MB，能首尾相接循环 | 正式 |
| 小游戏「小六」这一关的背景音乐（进关卡循环） | `public/assets/audio/game/level-3.mp3` | mp3，128kbps，≤ 3 MB，能首尾相接循环 | 正式 |
| 小游戏「程勃」这一关的背景音乐（进关卡循环） | `public/assets/audio/game/level-4.mp3` | mp3，128kbps，≤ 3 MB，能首尾相接循环 | 正式 |
| 小游戏「马特」这一关的背景音乐（进关卡循环） | `public/assets/audio/game/level-5.mp3` | mp3，128kbps，≤ 3 MB，能首尾相接循环 | 正式 |

### 结局信件（`public/content/letter.json`）

**改信的文字**：改 `public/content/letter.json` 的 `lines`，每一行一条：`role` 角色（只给代码看，信上不显示）、`font` 字体（填下面字体表里的 name，结尾的「生日快乐」填 `全部`）、`text`、`style` 出场方式（title / normal / normal-fast / ancient / rush / angry / strike / finale）、`speed` 每个字隔几毫秒；`pause` 是每行写完停多久。改完运行 `npm run fonts:letter` 重新裁字体（不然新加的字会用系统楷体显示）。

**换字体**：在 `fonts` 里改那个字体的 `family`（字体名）和 `source`（原始字体的下载地址，或者放在 `_fonts/` 里的文件路径），再运行 `npm run fonts:letter`。要用免费可商用（OFL）的字体。玩家祝福用 `common: true` 的字体（收 6763 个常用字，打开输入框时才下载）。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 结局信字体「马善政楷书」（Ma Shan Zheng） | `public/assets/fonts/ma-shan-zheng.woff2` | woff2，由 npm run fonts:letter 按信里用到的字自动裁剪生成，不用手放 | 正式 |
| 结局信字体「志莽行书」（Zhi Mang Xing） | `public/assets/fonts/zhi-mang-xing.woff2` | woff2，由 npm run fonts:letter 按信里用到的字自动裁剪生成，不用手放 | 正式 |
| 结局信字体「站酷快乐体」（ZCOOL KuaiLe） | `public/assets/fonts/zcool-kuaile.woff2` | woff2，由 npm run fonts:letter 按信里用到的字自动裁剪生成，不用手放 | 正式 |
| 结局信字体「刘建毛草」（Liu Jian Mao Cao） | `public/assets/fonts/liu-jian-mao-cao.woff2` | woff2，由 npm run fonts:letter 按信里用到的字自动裁剪生成，不用手放 | 正式 |
| 结局信字体「站酷小薇」（ZCOOL XiaoWei） | `public/assets/fonts/zcool-xiaowei.woff2` | woff2，由 npm run fonts:letter 按信里用到的字自动裁剪生成，不用手放 | 正式 |
| 结局信字体「龙藏体」（Long Cang） | `public/assets/fonts/long-cang.woff2` | woff2，由 npm run fonts:letter 按信里用到的字自动裁剪生成，不用手放 | 正式 |
| 结局信字体「霞鹜文楷」（LXGW WenKai） | `public/assets/fonts/lxgw-wenkai-common.woff2` | woff2，由 npm run fonts:letter 按信里用到的字自动裁剪生成，不用手放 | 正式 |

### 手势烟花（`public/content/fireworks.json`）

**加一个新的烟花形状**（两种办法任选）：
1. 图片命名成 `烟花-名字.png`（比如 `烟花-星星.png`）放进 `_inbox`（或 `_inbox/烟花/` 文件夹），说「整理收件箱」：自动缩到 512 以内的灰度 png 放进 `public/assets/fireworks/名字.png`，并在 fireworks.json 的 `shapes` 最后加一行（颜色默认白色，记得改）。
2. 自己把 png 放进 `public/assets/fireworks/`，在 `public/content/fireworks.json` 的 `shapes` 里加一行：`{ "name": "星星", "image": "assets/fireworks/星星.png", "colors": ["#ffd27a", "#ffffff"], "weight": 1 }`。

**图片要求**：黑底白线（或透明底白线），白色的地方就是烟花粒子拼出来的线条；线条粗一点、形状简单一点更好认。正方形最好，512×512 左右就够。

**每一行的意思**：`colors` 1–2 个颜色（两个时上半偏第一个、下半偏第二个）；`weight` 权重，越大越常出现（0 = 不出现）；`scale` 大小倍数（不写 = 1，生日系列现在是 1.3）。**文字烟花**：不用图片，写 `"text": "生日快乐"` 代替 `image` 就会用这几个字拼烟花（字别太多，4–6 个字最清楚）。**没人操作时自动放**：`auto`（`idleSeconds` 停手几秒后开始、每隔 `minSeconds`~`maxSeconds` 秒一发，`enabled: false` 关掉）。**摄像头小窗**：默认只画手的骨架、不显示画面（看不到脸），`showCameraVideo: true` 才显示画面。`fullChargeShape`：手势蓄满力一定出图案。

**烟花种类**：`burstTypes` 普通烟花里各种类的权重（double 双层、ring 光环、willow 金柳、glitter 满天星、crossette 分裂、heart 爱心；peony 普通球形现在是 0 = 不出现）。`burstSize` 每发烟花的大小倍数（现在 0.7，图案也跟着变）。**圣诞树**（一进烟花界面自动出现、一直留着；`tree.enabled: false` 关掉）：`tree.count` 粒子数、`spin` 转速、`colors` 树叶 / 灯串 / 彩球 / 星星 / 雪的颜色；移动鼠标或手指能把粒子拨开。其他参数：`shapeChance` 每发是形状烟花的概率（0.4 = 40%）；`palette` 普通球形烟花的颜色；`particles` 粒子数（`shapeMin`~`shapeMax` 一个形状用多少粒子、蓄力越久越多；`max` 全场上限，手机 × `mobileFactor`）；`shapeHoldSeconds` 形状停留几秒；`gestureFps` 手势识别每秒最多几次；`sounds` 升空 / 爆炸声（留空 = 代码合成）；`ui` 界面上的字。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 烟花形状「生日蛋糕」 | `public/assets/fireworks/蛋糕.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「礼物」 | `public/assets/fireworks/生日1.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「派对帽」 | `public/assets/fireworks/生日2.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「礼花筒」 | `public/assets/fireworks/生日3.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「气球」 | `public/assets/fireworks/生日4.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「修树1」 | `public/assets/fireworks/修树1.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「修树2」 | `public/assets/fireworks/修树2.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「修树3」 | `public/assets/fireworks/修树3.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「修树4」 | `public/assets/fireworks/修树4.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「修树5」 | `public/assets/fireworks/修树5.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「修树6」 | `public/assets/fireworks/修树6.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「修树7」 | `public/assets/fireworks/修树7.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「黑猫1」 | `public/assets/fireworks/黑猫1.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「黑猫2」 | `public/assets/fireworks/黑猫2.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「黑猫3」 | `public/assets/fireworks/黑猫3.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花形状「黑猫4」 | `public/assets/fireworks/黑猫4.png` | png，黑底白线或透明底白线，512×512 以内 | 正式 |
| 烟花升空的哨声（留空 = 代码合成） | （空） | mp3，1 秒左右 | 占位（还没填） |
| 烟花炸开的声音（留空 = 代码合成） | （空） | mp3，2 秒左右 | 占位（还没填） |
| fireworks.music.src | `public/assets/audio/xingxiu.mp3` | — | 正式 |

### 黑胶买手店专辑（`public/content/albums.json`）

收件箱文件名：封面 `数字-专辑名.jpg`、音频 `数字-专辑名.mp3`（数字是排第几，比如 `13-新专辑.jpg`），会自动转好格式并写进 albums.json。

**专辑柜上的 12 张封面**：专辑柜模型里的 `album_01_cover`…`album_12_cover` 依次贴 albums.json **前 12 张**专辑的封面。换封面 = 换下面对应的封面文件（或者改 `cover` 路径）；想换柜子上的顺序，就调整 albums.json 里专辑的先后。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 专辑封面「黑猫」 | `public/assets/albums/01-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「黑猫」 | `public/assets/albums/01.mp3` | mp3，128kbps | 正式 |
| 专辑封面「倒悬之河」 | `public/assets/albums/02-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「倒悬之河」 | `public/assets/albums/02.mp3` | mp3，128kbps | 正式 |
| 专辑封面「我的小船」 | `public/assets/albums/03-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「我的小船」 | `public/assets/albums/03.mp3` | mp3，128kbps | 正式 |
| 专辑封面「窃蓝」 | `public/assets/albums/04-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「窃蓝」 | `public/assets/albums/04.mp3` | mp3，128kbps | 正式 |
| 专辑封面「喜事多甜」 | `public/assets/albums/05-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「喜事多甜」 | `public/assets/albums/05.mp3` | mp3，128kbps | 正式 |
| 专辑封面「枝夏」 | `public/assets/albums/06-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「枝夏」 | `public/assets/albums/06.mp3` | mp3，128kbps | 正式 |
| 专辑封面「你听」 | `public/assets/albums/07-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「你听」 | `public/assets/albums/07.mp3` | mp3，128kbps | 正式 |
| 专辑封面「无恙」 | `public/assets/albums/08-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「无恙」 | `public/assets/albums/08.mp3` | mp3，128kbps | 正式 |
| 专辑封面「星宿」 | `public/assets/albums/09-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「星宿」 | `public/assets/albums/09.mp3` | mp3，128kbps | 正式 |
| 专辑封面「愈合」 | `public/assets/albums/10-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「愈合」 | `public/assets/albums/10.mp3` | mp3，128kbps | 正式 |
| 专辑封面「我与你的距离」 | `public/assets/albums/11-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「我与你的距离」 | `public/assets/albums/11.mp3` | mp3，128kbps | 正式 |
| 专辑封面「小人间」 | `public/assets/albums/12-cover.webp` | jpg / png → 自动转 webp，正方形 512×512 | 正式 |
| 专辑音频「小人间」 | `public/assets/albums/12.mp3` | mp3，128kbps | 正式 |

### 小蛙店长（电视墙里的像素小蛙：语音、精灵图、动画速度、屏幕亮度）（`public/content/frog.json`）

**换小蛙图**：把新的精灵图放到下面 `sprite` 的路径（同名覆盖），或者改 `public/content/frog.json` 的 `sprite`。图是三帧横排（正常、眨眼、跳），黑底；电视墙 7 块屏幕（模型里的 `screen_01`…`screen_07`）都会自动用它。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 小蛙店长语音 1（点电视墙随机放一条） | `public/assets/audio/frog-1.mp3` | mp3，128kbps，几秒钟 | 正式 |
| 小蛙店长语音 2（点电视墙随机放一条） | `public/assets/audio/frog-2.mp3` | mp3，128kbps，几秒钟 | 正式 |
| 小蛙精灵图（电视墙屏幕里的像素小蛙：正常、眨眼、跳 三帧横排） | `public/assets/frog/小蛙-三帧.png` | png，黑底，帧之间隔黑边；像素块清楚的图最好 | 正式 |

### 照片墙（`public/content/photos.json`）

**加 / 换照片（四步）**：

1. 照片放进 `_inbox/照片墙/`（jpg / png / heic 都行），文件名开头是六位日期，比如 `260912上海南墙.jpg`。
2. 在同一个文件夹的 `照片清单.txt` 里加一行：`编号|剧名|日期|城市剧场|备注`（编号 = 文件名开头的六位数字，备注可以空，比如 `260912|南墙|2026-09-12|上海·美琪大戏院|首演`）。**行的先后 = 照片墙上从左上到右下的顺序。**
3. 运行 `npm run photos`（或说「整理收件箱」）：照片压成 `assets/photos/NN-编号.webp`（长边 1200、≤ 300 KB）+ `thumbs/` 模糊小图，重写 photos.json（宽高比自动读出来）。清单里有但找不到图的、有图但清单里没有的，会列出来。
4. **照片数量或顺序变了就要重新生成照片墙模型**：用 Blender 跑 `tools/build_photowall.py` → `tools/export_glb.py` 导出 → 压缩成 `photowall.glb`（命令见 docs/SCENE_SPEC.md 4.6），再把 `src/modules/photowall/index.ts` 的 `LAYOUT` 改个新名字（老玩家拖过的顺序清掉一次，点亮的保留）。只改剧名 / 城市剧场 / 备注不用重新生成，直接改清单再 `npm run photos`。

**排版和挂饰**：photos.json 的 `wall`（范围、每根绳子几张 `perRope`、照片长边 `photoSize`、歪几度 `tiltDeg`、下垂 `sag`）和 `charms.kinds`（星星 / 月亮 / 小星球 / 爱心各几个），改完重新生成模型。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 照片墙点亮时的「叮」（留空 = 代码合成） | （空） | mp3，很短、很轻 | 占位（还没填） |
| 照片墙「南京粉来」2025-12-21 | `public/assets/photos/01-251221.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/01-251221.webp` | — | 正式 |
| 照片墙「上海面试」2026-01-09 | `public/assets/photos/02-260109.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/02-260109.webp` | — | 正式 |
| 照片墙「上海面试」2026-01-10 | `public/assets/photos/03-260110.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/03-260110.webp` | — | 正式 |
| 照片墙「上海面试」2026-01-14 | `public/assets/photos/04-260114.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/04-260114.webp` | — | 正式 |
| 照片墙「上海黑猫」2026-01-25 | `public/assets/photos/05-260125.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/05-260125.webp` | — | 正式 |
| 照片墙「福建春晚」2026-02-17 | `public/assets/photos/06-260217.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/06-260217.webp` | — | 正式 |
| 照片墙「王梓庭音乐会」2026-03-02 | `public/assets/photos/07-260302.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/07-260302.webp` | — | 正式 |
| 照片墙「广州黑猫」2026-03-15 | `public/assets/photos/08-260315.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/08-260315.webp` | — | 正式 |
| 照片墙「苏州粉来」2026-04-09 | `public/assets/photos/09-260409.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/09-260409.webp` | — | 正式 |
| 照片墙「苏州粉来」2026-04-10 | `public/assets/photos/10-260410.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/10-260410.webp` | — | 正式 |
| 照片墙「上海海钢」2026-04-11 | `public/assets/photos/11-260411.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/11-260411.webp` | — | 正式 |
| 照片墙「上海海钢」2026-04-12 | `public/assets/photos/12-260412.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/12-260412.webp` | — | 正式 |
| 照片墙「有点东西大会」2026-05-17 | `public/assets/photos/13-260517.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/13-260517.webp` | — | 正式 |
| 照片墙「上海赵孤」2026-05-27 | `public/assets/photos/14-260527.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/14-260527.webp` | — | 正式 |
| 照片墙「赵氏孤儿」2026-05-28 | `public/assets/photos/15-260528.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/15-260528.webp` | — | 正式 |
| 照片墙「厦门粉来」2026-06-19 | `public/assets/photos/16-260619.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/16-260619.webp` | — | 正式 |
| 照片墙「厦门粉来」2026-06-20 | `public/assets/photos/17-260620.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/17-260620.webp` | — | 正式 |
| 照片墙「深圳粉来」2026-06-26 | `public/assets/photos/18-260626.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/18-260626.webp` | — | 正式 |
| 照片墙「深圳粉来」2026-06-27 | `public/assets/photos/19-260627.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/19-260627.webp` | — | 正式 |
| 照片墙「北京黑猫」2026-07-11 | `public/assets/photos/20-260711.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/20-260711.webp` | — | 正式 |
| 照片墙「双城之战分享会」2026-08-02 | `public/assets/photos/21-260802.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/21-260802.webp` | — | 正式 |
| 照片墙「上海南墙」2026-09-09 | `public/assets/photos/22-260909.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/22-260909.webp` | — | 正式 |
| 照片墙「上海南墙」2026-09-12 | `public/assets/photos/23-260912.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/23-260912.webp` | — | 正式 |
| 照片墙「上海南墙」2026-09-13 | `public/assets/photos/24-260913.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/24-260913.webp` | — | 正式 |
| 照片墙「重庆南墙」2026-09-19 | `public/assets/photos/25-260919.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/25-260919.webp` | — | 正式 |
| 照片墙「重庆南墙」2026-09-20 | `public/assets/photos/26-260920.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/26-260920.webp` | — | 正式 |
| 照片墙「南墙」2026-09-25 | `public/assets/photos/27-260925.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/27-260925.webp` | — | 正式 |
| 照片墙「南墙」2026-09-26 | `public/assets/photos/28-260926.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/28-260926.webp` | — | 正式 |
| 照片墙「深圳海钢」2026-10-17 | `public/assets/photos/29-261017.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/29-261017.webp` | — | 正式 |
| 照片墙「零跑一日店长」2026-10-24 | `public/assets/photos/30-261024.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/30-261024.webp` | — | 正式 |
| 照片墙「上海买手店」2026-10-30 | `public/assets/photos/31-261030.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/31-261030.webp` | — | 正式 |
| 照片墙「上海买手店」2026-10-31 | `public/assets/photos/32-261031.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/32-261031.webp` | — | 正式 |
| 照片墙「南京音乐买手店」2026-11-07 | `public/assets/photos/33-261107.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/33-261107.webp` | — | 正式 |
| 照片墙「戏剧大赏」2026-11-26 | `public/assets/photos/34-261126.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/34-261126.webp` | — | 正式 |
| 照片墙「上海海钢」2026-11-27 | `public/assets/photos/35-261127.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/35-261127.webp` | — | 正式 |
| 照片墙「上海海钢」2026-11-28 | `public/assets/photos/36-261128.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/36-261128.webp` | — | 正式 |
| 照片墙「北京海钢」2026-12-05 | `public/assets/photos/37-261205.webp` | jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图） | 正式 |
| photos.photos[].thumb | `public/assets/photos/thumbs/37-261205.webp` | — | 正式 |

### 书桌（台历、手稿、杂志封面）（`public/content/desk.json`）

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 台历远看图（桌上那本） | `public/assets/textures/calendar-desk.webp` | png 透明底，宽 600 左右 | 正式 |
| 台历大图（点开后涂鸦） | `public/assets/textures/calendar.webp` | webp / png，长边 1600 左右 | 正式 |
| 双城之战手稿 第 1 张 | `public/assets/textures/manuscript-1.webp` | webp / jpg，长边 1600 左右 | 正式 |
| 双城之战手稿 第 2 张 | `public/assets/textures/manuscript-2.webp` | webp / jpg，长边 1600 左右 | 正式 |
| 双城之战手稿 第 3 张 | `public/assets/textures/manuscript-3.webp` | webp / jpg，长边 1600 左右 | 正式 |
| 台历涂鸦贴纸 1 | `public/assets/textures/sticker-01-red.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 2 | `public/assets/textures/sticker-02-blue.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 3 | `public/assets/textures/sticker-03-orange.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 4 | `public/assets/textures/sticker-04-green.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 5 | `public/assets/textures/sticker-05-pink.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 6 | `public/assets/textures/sticker-06-cyan.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 7 | `public/assets/textures/sticker-07-purple.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 8 | `public/assets/textures/sticker-1.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 9 | `public/assets/textures/sticker-2.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 10 | `public/assets/textures/sticker-3.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 11 | `public/assets/textures/sticker-4.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 12 | `public/assets/textures/sticker-5.png` | png 透明底，256×256 左右 | 正式 |
| 台历涂鸦贴纸 13 | `public/assets/textures/sticker-6.png` | png 透明底，256×256 左右 | 正式 |
| 少年新知杂志封面 | `public/assets/textures/magazine-cover.webp` | webp / jpg，600×600 左右 | 正式 |

### 黑猫和保险柜（密码、证书、提示、音效）（`public/content/safe.json`）

**换证书**：把新图放到下面 `certificate` 的路径（同名覆盖，jpg 压到 500 KB 以内），或改 `public/content/safe.json`。密码 `code`、输错 3 次后的提示 `hint` 也在那里。

**改密码**：改 `public/content/safe.json` 的 `code`（默认 `1211`，4 位数字），提示文字跟着改 `hint`；连续错几次出提示改 `hintAfter`。已经打开过保险柜的设备会直接开门，想重新体验点右上角「重新开始」或网址加 `?reset=1`。

**证书的位置**：正式模型 `safe.glb` 里柜内立着的 `certificate` 那一面贴这张图（竖版，A4 比例 210:297 最合适）；开门后点它看全屏大图。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 保险柜里的捐赠证书（柜内证书面也贴它，点开全屏可缩放） | `public/assets/safe/certificate.jpg` | jpg，≤ 500 KB，竖版 | 正式 |
| 摸黑猫时的呼噜声（留空 = 代码生成） | （空） | mp3，1–2 秒 | 占位（还没填） |
| 密码盘按键的「嗒」声（留空 = 代码生成） | （空） | mp3，很短 | 占位（还没填） |
| 保险柜密码对了的「叮咚」（留空 = 代码合成） | （空） | mp3，1 秒以内 | 占位（还没填） |
| 保险柜密码错了的「嘟嘟」（留空 = 代码合成） | （空） | mp3，半秒以内 | 占位（还没填） |
| 保险柜开门声（留空 = 代码合成的「咔——吱」） | （空） | mp3，2 秒左右 | 占位（还没填） |

### 吧台调酒（选项、配方、收藏卡）（`public/content/drinks.json`）

右墙吧台的调酒小游戏。下面的文件放进 `public/assets/drinks/`（文件名一字不差；酒是 `<id>.png`，架子上的东西在 `items/` 里按中文名）就会自动用上，不放就用代码画的占位。酒名、介绍、配方、选项改 `public/content/drinks.json`；改完配方运行 `npm run test:drinks` 看 216 种组合各调出什么。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 调酒架子上的基酒「金酒」（不放就用代码画的酒瓶） | `public/assets/drinks/items/金酒.png` | png 透明底，竖版 320×400，瓶底贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的基酒「伏特加」（不放就用代码画的酒瓶） | `public/assets/drinks/items/伏特加.png` | png 透明底，竖版 320×400，瓶底贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的基酒「威士忌」（不放就用代码画的酒瓶） | `public/assets/drinks/items/威士忌.png` | png 透明底，竖版 320×400，瓶底贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的基酒「朗姆酒」（不放就用代码画的酒瓶） | `public/assets/drinks/items/朗姆酒.png` | png 透明底，竖版 320×400，瓶底贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的基酒「白兰地」（不放就用代码画的酒瓶） | `public/assets/drinks/items/白兰地.png` | png 透明底，竖版 320×400，瓶底贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的基酒「龙舌兰」（不放就用代码画的酒瓶） | `public/assets/drinks/items/龙舌兰.png` | png 透明底，竖版 320×400，瓶底贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的饮料「牛奶」（不放就用代码画的） | `public/assets/drinks/items/牛奶.png` | png 透明底，竖版 320×400，底部贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的饮料「可乐」（不放就用代码画的） | `public/assets/drinks/items/可乐.png` | png 透明底，竖版 320×400，底部贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的饮料「苏打水」（不放就用代码画的） | `public/assets/drinks/items/苏打水.png` | png 透明底，竖版 320×400，底部贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的饮料「橙汁」（不放就用代码画的） | `public/assets/drinks/items/橙汁.png` | png 透明底，竖版 320×400，底部贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的饮料「柠檬汁」（不放就用代码画的） | `public/assets/drinks/items/柠檬汁.png` | png 透明底，竖版 320×400，底部贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的饮料「菠萝汁」（不放就用代码画的） | `public/assets/drinks/items/菠萝汁.png` | png 透明底，竖版 320×400，底部贴着图片下边 | 占位（文件还没放） |
| 调酒架子上的水果「柠檬」（不放就用代码画的） | `public/assets/drinks/items/柠檬.png` | png 透明底，竖版 320×400，水果放在下半部分 | 占位（文件还没放） |
| 调酒架子上的水果「蓝莓」（不放就用代码画的） | `public/assets/drinks/items/蓝莓.png` | png 透明底，竖版 320×400，水果放在下半部分 | 占位（文件还没放） |
| 调酒架子上的水果「芒果」（不放就用代码画的） | `public/assets/drinks/items/芒果.png` | png 透明底，竖版 320×400，水果放在下半部分 | 占位（文件还没放） |
| 调酒架子上的水果「樱桃」（不放就用代码画的） | `public/assets/drinks/items/樱桃.png` | png 透明底，竖版 320×400，水果放在下半部分 | 占位（文件还没放） |
| 调酒架子上的水果「青柠」（不放就用代码画的） | `public/assets/drinks/items/青柠.png` | png 透明底，竖版 320×400，水果放在下半部分 | 占位（文件还没放） |
| 调酒架子上的水果「橘子」（不放就用代码画的） | `public/assets/drinks/items/橘子.png` | png 透明底，竖版 320×400，水果放在下半部分 | 占位（文件还没放） |
| 调酒：摇酒壶的声音（不放就用代码合成的冰块声） | `public/assets/drinks/shake.mp3` | mp3，128kbps，1.5 秒左右 | 占位（文件还没放） |
| 调酒：倒进杯子的「咕嘟」声（不放就用代码合成） | `public/assets/drinks/pour.mp3` | mp3，128kbps，0.7 秒左右 | 占位（文件还没放） |
| 调酒：水果放进杯子的「扑通」声（不放就用代码合成） | `public/assets/drinks/plop.mp3` | mp3，128kbps，0.3 秒以内 | 占位（文件还没放） |
| 调酒菜单：没解锁的问号卡（不放就用代码画的问号） | `public/assets/drinks/locked.png` | png，正方形 512×512 | 占位（文件还没放） |
| 调酒：「普通的一杯」的图（不放就按选的三样配色画一杯） | `public/assets/drinks/plain.png` | png 透明底，512×512 | 占位（文件还没放） |
| 酒「奶娃朔」的图（不放就用代码画的酒杯） | `public/assets/drinks/naiwashuo.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |
| 酒「陈明亮」的图（不放就用代码画的酒杯） | `public/assets/drinks/chenmingliang.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |
| 酒「小六」的图（不放就用代码画的酒杯） | `public/assets/drinks/xiaoliu.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |
| 酒「1900」的图（不放就用代码画的酒杯） | `public/assets/drinks/1900.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |
| 酒「吉米」的图（不放就用代码画的酒杯） | `public/assets/drinks/jimi.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |
| 酒「安」的图（不放就用代码画的酒杯） | `public/assets/drinks/an.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |
| 酒「范范」的图（不放就用代码画的酒杯） | `public/assets/drinks/fanfan.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |
| 酒「微岚」的图（不放就用代码画的酒杯） | `public/assets/drinks/weilan.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |
| 酒「金发朔」的图（不放就用代码画的酒杯） | `public/assets/drinks/jinfashuo.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |
| 酒「程勃」的图（不放就用代码画的酒杯） | `public/assets/drinks/chengbo.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |
| 酒「noname」的图（不放就用代码画的酒杯） | `public/assets/drinks/noname.webp` | 透明底竖版 3:4 → 转成 webp，高 800 | 正式 |

### 背景音乐（`public/content/audio.json`）

收件箱文件名：`背景音乐.mp3`，会自动转成 128kbps 放到下面的路径。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 背景音乐（登船后循环播放） | `public/assets/audio/bgm.mp3` | mp3，128kbps，能首尾相接循环 | 正式 |

### 飞船舱贴图（地板、墙面、天花板、木头、金属）（`public/content/room.json`）

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 飞船贴图：地板 | `public/assets/textures/room-floor.webp` | webp，可平铺，2048 以内 | 正式 |
| 飞船贴图：上半墙（深蓝丝绒） | `public/assets/textures/room-wall-upper.webp` | webp，可平铺，2048 以内 | 正式 |
| 飞船贴图：下半墙（白色护墙板） | `public/assets/textures/room-wall-lower.webp` | webp，可平铺，2048 以内 | 正式 |
| 飞船贴图：天花板 | `public/assets/textures/room-ceiling.webp` | webp，可平铺，2048 以内 | 正式 |
| 飞船贴图：胡桃木（家具） | `public/assets/textures/wood-walnut.webp` | webp，可平铺，2048 以内 | 正式 |
| 飞船贴图：拉丝银（金属） | `public/assets/textures/metal-brushed.webp` | webp，可平铺，2048 以内 | 正式 |

### 小蛙黑化剧情（`public/content/story.json`）

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 黑化剧情解法 1：过场动画（空着就用代码画的像素过场） | （空） | mp4（H.264）或 gif，15–20 秒 | 占位（还没填） |
| 黑化剧情解法 2：红色电话里的《声入人心》自我介绍（只放声音） | `public/assets/audio/phone.mp3` | mp3，128kbps | 正式 |
| 黑化剧情：警报音（空着就用代码合成的警笛） | （空） | mp3，128kbps，4 秒左右 | 占位（还没填） |
| 黑化剧情：电话铃声（空着就用代码合成的铃声） | （空） | mp3，128kbps，2 秒左右一声 | 占位（还没填） |

### 网页灯光与色彩微调（`public/content/look.json`）

（没有素材文件）

### 隐藏彩蛋（左墙舷窗传送门）（`public/content/easter.json`）

左墙舷窗的隐藏彩蛋：点一下变成绿色漩涡传送门。下面三个文件放进 `public/assets/easter/`（文件名一字不差）就会自动用上，不放就用代码画的漩涡和合成的音效；持续时间、颜色、光晕和绿光亮度改 `public/content/easter.json`。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 舷窗彩蛋：传送门漩涡图（放了就用它代替代码画的漩涡，会慢慢转） | `public/assets/easter/portal.png` | png，正方形 1024×1024，圆形画面放正中，四周黑色或透明 | 占位（文件还没放） |
| 舷窗彩蛋：传送门漩涡视频（放了就优先用它，静音循环） | `public/assets/easter/portal.mp4` | mp4（H.264），正方形 720×720，几秒钟能首尾相接 | 占位（文件还没放） |
| 舷窗彩蛋：传送音效（不放就用代码合成的「嗡——」） | `public/assets/easter/portal.mp3` | mp3，128kbps，2 秒左右 | 正式 |

### 左墙信箱（点了晃一下、飞出一封来信）（`public/content/mailbox.json`）

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 点左墙信箱时的纸张「沙沙」声（不放就用代码合成的沙沙声） | （空） | mp3，很短（半秒左右）、很轻 | 占位（还没填） |

### 红色电话平时的通话（剧情外点电话随机放一段）（`public/content/phone.json`）

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 红色电话：平时点电话随机放的第 1 段 | `public/assets/audio/phone/phone-1.mp3` | mp3，128kbps，几秒到十几秒 | 正式 |
| 红色电话：平时点电话随机放的第 2 段 | `public/assets/audio/phone/phone-2.mp3` | mp3，128kbps，几秒到十几秒 | 正式 |

### 墙上 / 地上的装饰（画架、相框、海报、毛毡板）（`public/content/decor.json`）

**换装饰的图**（画架、左墙七个相框、右墙海报、两块毛毡板）：新图压到长边 1600、≤ 400 KB 的 webp，**同名覆盖** `public/assets/decor/` 里对应的文件（或改 `public/content/decor.json` 里那一项的 `image`），然后运行 `npm run decor:models`：在后台调 Blender 按新图的比例重新生成边框 / 画布 / 纸张模型，压缩好放进 `public/assets/models/`，路径自动写回 decor.json。不跑也不会坏，只是比例不一样时会裁掉一点边。

**挪位置**：改 decor.json 每项的 `x`（沿墙左右，米，面对那面墙往右为正）/ `y`（高低）/ `tilt`（歪几度），刷新就生效，不用重新生成模型。改 `width`（大小）/ `style`（walnut 胡桃木、silver 银框、wood 浅色木）/ `mat`（白卡纸宽）/ `mount`（海报：none 直接贴墙、clips 银夹子、frame 细银框）后要跑 `npm run decor:models`。

**海报**：要先把纸从背景里抠出来（透明底），撕边形状就是图片的透明边；`pins` 是纸贴墙（或夹子）的几个点在图里的位置（0~1，从左上量）。

**毛毡板 1 的拍立得**：换图后要在 `pieces` 里重新写每张纸片的四个角（左上、右上、右下、左下）和图钉位置（像素，按 `pixelSize` 量），`corkSample` 是一块干净软木的范围；跑 `npm run decor:models` 会把纸片原来的位置补成软木做底图。

**点击**：点装饰镜头微微推近（`zoomDistance` = 停在离画多远，米）；`zoom: false` 只陈列不能点（总开关或每一项都能写）。毛毡板上的纸片点一下绕图钉晃。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 装饰「画架」的图片 | `public/assets/decor/easel.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「画架」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/easel.glb` | glb | 正式 |
| 装饰「左墙相框 1」的图片 | `public/assets/decor/frame-1.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「左墙相框 1」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/decor-frame-1.glb` | glb | 正式 |
| 装饰「左墙相框 2」的图片 | `public/assets/decor/frame-2.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「左墙相框 2」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/decor-frame-2.glb` | glb | 正式 |
| 装饰「左墙相框 3」的图片 | `public/assets/decor/frame-3.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「左墙相框 3」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/decor-frame-3.glb` | glb | 正式 |
| 装饰「左墙相框 4」的图片 | `public/assets/decor/frame-4.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「左墙相框 4」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/decor-frame-4.glb` | glb | 正式 |
| 装饰「左墙相框 5」的图片 | `public/assets/decor/frame-5.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「左墙相框 5」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/decor-frame-5.glb` | glb | 正式 |
| 装饰「左墙相框 6」的图片 | `public/assets/decor/frame-6.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「左墙相框 6」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/decor-frame-6.glb` | glb | 正式 |
| 装饰「左墙相框 7」的图片 | `public/assets/decor/frame-7.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「左墙相框 7」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/decor-frame-7.glb` | glb | 正式 |
| 装饰「WANTED 海报」的图片 | `public/assets/decor/poster.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「WANTED 海报」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/decor-poster.glb` | glb | 正式 |
| 装饰「毛毡板 1」的图片 | `public/assets/decor/feltboard-1.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「毛毡板 1」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/decor-feltboard-1.glb` | glb | 正式 |
| 毛毡板「毛毡板 1」的软木底图（npm run decor:models 自动生成，不用手放） | `public/assets/decor/feltboard-1-base.webp` | webp | 正式 |
| 装饰「毛毡板 2」的图片 | `public/assets/decor/feltboard-2.webp` | webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models | 正式 |
| 装饰「毛毡板 2」的模型（npm run decor:models 自动生成，不用手放） | `public/assets/models/decor-feltboard-2.glb` | glb | 正式 |

### 信箱来信（点信箱抽到的手写信）（`public/content/letters.json`）

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 信箱来信：泡猫球 的信 第 1 页 | `public/assets/letters/01.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：麦门科学家 的信 第 1 页 | `public/assets/letters/02.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：汽水弹珠 的信 第 1 页 | `public/assets/letters/03.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：秋实 的信 第 1 页 | `public/assets/letters/04.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：鼠尾草 的信 第 1 页 | `public/assets/letters/05.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：小玉 的信 第 1 页 | `public/assets/letters/06.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：Stella-WD 的信 第 1 页 | `public/assets/letters/07.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：hygge 的信 第 1 页 | `public/assets/letters/08.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：tsm 的信 第 1 页 | `public/assets/letters/09.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：77好团 的信 第 1 页 | `public/assets/letters/10.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：蛋挞 的信 第 1 页 | `public/assets/letters/11.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：坏坏 的信 第 1 页 | `public/assets/letters/12.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：sleepalldaydream 的信 第 1 页 | `public/assets/letters/13.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：Chessie 的信 第 1 页 | `public/assets/letters/14.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |
| 信箱来信：什锦培养基 的信 第 1 页 | `public/assets/letters/15.webp` | webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB | 正式 |

### 存档（右上角「重新开始」按钮、开场「继续旅程」）（`public/content/save.json`）

（没有素材文件）

### 成就（右上角四角星按钮、解锁提示、十个全解锁后的信）（`public/content/achievements.json`）

**十个成就全解锁后自动弹的信**（右上角四角星按钮里也能「再看一遍那封信」）。

**换二维码**：新的二维码图片**原样**放到 `public/assets/achievements/feedback-qr.png`（同名覆盖；不要压缩、不要缩小，不然手机扫不出来；jpg 可以用 `sips -s format png 原图.jpg --out public/assets/achievements/feedback-qr.png` 转成 png，尺寸不变）。想换文件名就改 `public/content/achievements.json` 的 `finale.qrcode`；留空 = 信里不显示二维码。网页上显示成 200×200 的白底小卡片。

**改信的内容**：改 `public/content/achievements.json` 的 `finale.lines`，从上到下一段一条：`text` 文字 + `style`（`to` 开头称呼 / 不写 = 正文 / `qrcode` 二维码放在这一行，text 留空 / `from` 落款 / `thanks` 致谢小字）。二维码那一行挪到哪，二维码就出现在哪。`seconds` 整封信升上来用几秒，`delaySeconds` 十个全亮后过几秒弹，`confirmTitle / confirmMessage` 是信末「重新开始新的旅程」的确认框文字。成就名字改 `list` 里的 `name`（`id` 别改）。不用跑任何脚本，刷新就生效。

**测试**：网址加 `?debug=1`，右下角调试面板「成就」组：「一键完成全部成就」（几秒后自动弹信）/「直接打开成就信」。

| 叫什么 | 文件路径 | 格式和建议尺寸 | 状态 |
| --- | --- | --- | --- |
| 成就信里的反馈二维码（感谢名单上面那一块） | `public/assets/achievements/feedback-qr.png` | png，原图尺寸直接放、不要压缩不要缩小（现在 555×546）；留空 = 不显示这一块 | 正式 |
