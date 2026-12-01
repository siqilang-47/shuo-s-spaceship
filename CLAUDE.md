# Shuo's Spaceship · 给 AI 助手的项目说明

## 项目目标
为音乐剧演员徐均朔做的生日互动网站「Shuo's Spaceship」：一艘漂在星系里的飞船，四个视角，每个视角藏着和他作品、角色相关的可交互物件。12 月 9 日交付，12 月 11 日生日当天使用。交付形态是网站链接（Vercel）。

完整需求见 `docs/PRD.md`（注意：这个文件其实是 **PDF 格式**，只是后缀写成了 .md，需要用 PDF 方式读取）。
PDF 里有些地方已经过时，**以 `docs/PRD-更正.md` 为准**（比如：少年新知杂志改为装饰，可点击物件是 11 个，不是 12 个）。

## 技术栈
- Vite + TypeScript（原生 TS，不用 React）
- three.js（3D 场景、LoadingManager、Raycaster）
- GSAP（相机补间、界面动画）
- 后续模块按 PRD：Howler.js（音频）、MediaPipe tasks-vision（手势）、Canvas 2D（小游戏）
- 纯前端，无后端；存档用 localStorage，key 前缀 `shuo.`

## 目录约定
```
src/
  main.ts            入口：状态机 intro → loading → ship
  audio.ts           开场点击时解锁浏览器音频
  content/           读取并校验 public/content/*.json（schema.ts 定义字段规则）
  scene/             three.js：舞台、星空、视差、加载管理器、飞船场景
  modules/           8 个交互模块，每个一个文件夹：
                     desk computer game fireworks recordshop cat photowall bar
  state/             localStorage 存档
  ui/                界面层（开场、进度条、按钮、聚焦态遮罩等）
public/
  content/*.json     所有可替换文案与素材路径（PRD 第 5 节）
  assets/            models textures audio video fireworks photos albums
docs/PRD.md          需求文档（PDF）
docs/PRD-更正.md     PRD 的更正（和 PDF 冲突时以它为准）
docs/STYLE.md        风格说明（外观一律以它为准）
docs/style/          概念图（参考用）
```

## 规则
- **可替换内容只放 `public/content` 和 `public/assets`。** 文案、图片、音视频路径一律不写死在 `src/` 里；新增可配置项时同步更新 `src/content/schema.ts` 的校验规则。
- JSON 里的素材路径写成 `assets/xxx/yyy.png`（不带开头斜杠），代码里用 `assetUrl()` 转换。
- 内容出错时只在控制台打印中文提示，页面绝不能白屏。
- 模型、贴图走 `src/scene/loading.ts` 的 `loadingManager`（计入进度条）；视频、音频、小游戏素材懒加载，不进进度条。
- **所有和外观有关的修改（颜色、材质、灯光、舱体造型、装饰、界面样式）都以 `docs/STYLE.md` 为准**；参考概念图在 `docs/style/`（只作参考，不放进网站）。
- **每次只改当前任务相关的文件**，不顺手改别的模块。
- 改完运行 `npm run build` 确认没有报错。

## 和用户沟通
- **用户是编程新手，所有解释都用中文大白话**，少用术语；必须用术语时顺带解释一句。
- 告诉用户怎么看效果时，给出具体要点的按钮、要看的地方。
