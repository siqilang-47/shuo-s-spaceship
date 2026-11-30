# Shuo's Spaceship 🚀

给徐均朔的生日互动网站。

## 一、第一次打开（只需要做一次）

1. 安装 [Node.js](https://nodejs.org/)（选 LTS 版本），一路“下一步”即可。
2. 打开「终端」（Mac：按 `Command + 空格`，输入“终端”回车）。
3. 进入项目文件夹，安装依赖：

```bash
cd ~/Desktop/shuo-spaceship
```

```bash
npm install
```

## 二、本地预览（每次想看效果时）

在终端里进入项目文件夹后运行：

```bash
npm run dev
```

终端会显示一个地址，一般是 `http://localhost:5173/`，用 Chrome 打开它就能看到网站。

- 改了文件后，浏览器会自动刷新。
- 想停止预览：回到终端按 `Control + C`。
- 想看「控制台」里的提示：在 Chrome 里按 `Command + Option + J`（Windows 是 `F12`）。

## 三、替换素材（不用改代码）

所有能换的东西都在 `public/` 文件夹里：

| 想换什么 | 素材放到 | 然后改这个文件 |
| --- | --- | --- |
| 电脑里的视频、桌面壁纸 | `public/assets/video/`、`public/assets/textures/` | `public/content/computer.json` |
| 结局信件文字 | — | `public/content/letter.json` |
| 烟花形状 | `public/assets/fireworks/` | `public/content/fireworks.json` |
| 专辑封面和音乐 | `public/assets/albums/` | `public/content/albums.json` |
| 小蛙店长语音 | `public/assets/audio/` | `public/content/frog.json` |
| 照片墙照片 | `public/assets/photos/` | `public/content/photos.json` |
| 台历、手稿、贴纸、杂志 | `public/assets/textures/` | `public/content/desk.json` |
| 保险柜密码、证书 | `public/assets/textures/` | `public/content/safe.json` |
| 调酒配方和酒的图片 | `public/assets/textures/` | `public/content/drinks.json` |

步骤：

1. 把新文件拖进 `public/assets/` 里对应的文件夹。
2. 打开对应的 JSON 文件，把路径改成新文件名（例如 `"assets/photos/01.jpg"`），或者照着已有的一行再加一行。
3. 保存，看浏览器效果。

### 改 JSON 时的小提醒

- 文字和路径要用**英文双引号** `"`，不能用中文引号 `“ ”`。
- 每一项之间用**英文逗号** `,` 隔开，**最后一项后面不要逗号**。
- 文件名要一字不差，包括大小写和后缀（`.jpg` 和 `.JPG` 是不同的）。
- 改坏了也不会白屏：打开浏览器控制台，会看到 `[内容配置]` 开头的中文提示，告诉你哪个文件、哪个字段有问题，或者哪个素材文件找不到。

### 开场页 / 加载页的美术图

这几张图不走 JSON，换法稍有不同：

1. 把新的 PNG 原图放进 `art-src/textures/`，文件名保持不变：`intro-bg.png`、`intro-loading-bg.png`、`intro-loading-lights.png`、`intro-loading-cat.png`。
2. 在终端运行：

```bash
npm run assets:intro
```

它会自动裁边、转成 WebP 放进 `public/assets/textures/`，并重新测量灯泡和电线的位置。

3. 位置、大小、动画时间想微调，都在 `src/intro/layout.ts` 里，每一项都有中文注释。
4. 如果改了开场提示语或「登船中…」这些中文（在 `src/intro/texts.json`），要再运行一次 `npm run fonts`，让字体包含新的字。

## 四、打包

```bash
npm run build
```

成功后会生成 `dist/` 文件夹，这就是要部署到网上的网站。
