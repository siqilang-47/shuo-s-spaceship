# Shuo's Spaceship 🚀

给音乐剧演员徐均朔做的 30 岁生日互动网站：一艘漂在星系里的小飞船，四面墙上藏着十几个可以点、可以玩的物件，都和他的作品、角色有关。

**👉 直接玩：<https://shuo-spaceship.vercel.app>**（电脑和手机都能打开，手机横屏体验更好）

这是一个粉丝自制的非官方、非商业作品。

| 驾驶舱 | 吧台 |
| --- | --- |
| ![驾驶舱视角](docs/compare/手机视角/电脑-1-正面.jpg) | ![吧台视角](docs/compare/手机视角/电脑-2-右墙.jpg) |
| **照片墙和保险柜** | **唱片角** |
| ![后墙视角](docs/compare/手机视角/电脑-3-后墙.jpg) | ![左墙视角](docs/compare/手机视角/电脑-4-左墙.jpg) |

## 飞船里有什么

- **四个视角**：用键盘左右方向键或屏幕两侧的箭头转身，看到发光的东西就点一点
- **手势烟花**：点驾驶舱的窗户飞到窗外，打开摄像头，握拳蓄力、张开手发射；也可以只用鼠标和键盘
- **像素小游戏**：书桌上的电脑里有五个关卡，集齐五件收藏后能拆开一封信
- **唱片机**：十二张专辑随便放。不过放得太多，电视里的小蛙会慢慢变红……
- **吧台调酒**：18 样材料，216 种组合，11 款酒等你调出来
- **照片墙**：点亮你去过的那一场，还能拖动换位置
- **信箱来信、保险柜、红色电话**，还有十个成就和一个隐藏彩蛋

| 烟花拼出的蛋糕 | 「生日快乐」 | 烟花和圣诞树 |
| --- | --- | --- |
| ![烟花蛋糕](docs/screenshots/fireworks-cake.jpg) | ![生日快乐](docs/screenshots/fireworks-shengrikuaile.jpg) | ![圣诞树](docs/screenshots/fireworks-tree.jpg) |

## 用到的技术

- [Vite](https://vite.dev/) + TypeScript（没有用 React 这类框架）
- [three.js](https://threejs.org/)：3D 飞船场景
- [GSAP](https://gsap.com/)：镜头和界面动画
- [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)：手势识别，只在你的设备上运行，不上传画面、不录像
- 3D 模型用 Blender 制作，照片墙、相框这些由 `tools/` 里的脚本生成
- 纯前端，没有后端；游戏进度存在你自己的浏览器里

更多设计细节在 [docs/](docs/)：需求文档 `PRD.md`、风格说明 `STYLE.md`、场景规格 `SCENE_SPEC.md`、素材清单 `ASSETS.md`。

## 在自己电脑上跑起来

需要先装 [Node.js](https://nodejs.org/)（选 LTS 版本）。下载这个仓库后，在终端里进入项目文件夹，安装依赖（只需要做一次）：

```bash
npm install
```

然后启动本地预览：

```bash
npm run dev
```

终端会显示一个地址（一般是 `http://localhost:5173/`），用浏览器打开就能看到。改了文件后浏览器会自动刷新；想停止就回到终端按 `Control + C`。

打包成可以部署的网站：

```bash
npm run build
```

生成的 `dist/` 文件夹可以直接放到 Vercel 这类静态网站托管上。

在地址后面加 `?debug=1` 可以打开调试面板（一键解锁成就、查看存档等）。

## 替换素材（不用改代码）

所有能换的文字和素材都在 `public/` 里：素材放 `public/assets/`，文字和路径写在 `public/content/*.json`。

| 想换什么 | 素材放到 | 然后改这个文件 |
| --- | --- | --- |
| 电脑里的视频、桌面壁纸 | `public/assets/video/`、`public/assets/textures/` | `public/content/computer.json` |
| 结局信件文字 | — | `public/content/letter.json` |
| 烟花形状 | `public/assets/fireworks/` | `public/content/fireworks.json` |
| 专辑封面和音乐 | `public/assets/albums/` | `public/content/albums.json` |
| 小蛙店长语音 | `public/assets/audio/` | `public/content/frog.json` |
| 照片墙照片 | `public/assets/photos/` | `public/content/photos.json` |
| 信箱里的来信 | `public/assets/letters/` | `public/content/letters.json` |
| 台历、手稿、贴纸、杂志 | `public/assets/textures/` | `public/content/desk.json` |
| 保险柜密码、证书 | `public/assets/safe/` | `public/content/safe.json` |
| 调酒配方和酒的图片 | `public/assets/drinks/` | `public/content/drinks.json` |
| 墙上的画、海报 | `public/assets/decor/` | `public/content/decor.json` |

步骤：

1. 把新文件拖进 `public/assets/` 里对应的文件夹。
2. 打开对应的 JSON 文件，把路径改成新文件名（例如 `"assets/photos/01.jpg"`），或者照着已有的一行再加一行。
3. 保存，看浏览器效果。

改 JSON 时的小提醒：

- 文字和路径要用**英文双引号** `"`，不能用中文引号 `“ ”`。
- 每一项之间用**英文逗号** `,` 隔开，**最后一项后面不要逗号**。
- 文件名要一字不差，包括大小写和后缀（`.jpg` 和 `.JPG` 是不同的）。
- 改坏了也不会白屏：打开浏览器控制台，会看到 `[内容配置]` 开头的中文提示，告诉你哪个文件、哪个字段有问题。

完整清单和每种素材的要求见 [docs/ASSETS.md](docs/ASSETS.md)。

## 致谢和版权说明

- 感谢所有提供照片、来信、视频和灵感的朋友，完整名单在网站里集齐十个成就后的那封信里。
- 网站里的歌曲、视频、照片、剧目和角色，版权归各自的权利人所有，仅用于这次生日应援，请勿另作他用。如有不妥请提 issue，我会尽快处理。
- 结局信用到的字体都是 OFL 开源字体，许可证在 `public/assets/fonts/licenses/`。
