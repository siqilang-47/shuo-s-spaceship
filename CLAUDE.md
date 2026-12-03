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
  state/             localStorage 存档、声音管家 sound.ts
  ui/                界面层（开场、进度条、按钮、聚焦态遮罩等）
public/
  content/*.json     所有可替换文案与素材路径（PRD 第 5 节）
  assets/            models textures audio video fireworks photos albums
docs/PRD.md          需求文档（PDF）
docs/PRD-更正.md     PRD 的更正（和 PDF 冲突时以它为准）
docs/STYLE.md        风格说明（外观一律以它为准）
docs/ASSETS.md       可替换素材清单（自动生成：npm run assets:doc）
scripts/inbox.mjs    整理收件箱（npm run inbox）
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
- **所有声音都走声音管家 `src/state/sound.ts`**（背景音乐、唱片/视频这类音乐、短音效、静音开关），不要自己 `new Audio()` 直接播。
- **物件都能换成正式模型**：`objects.ts` 里每个物件有 `model`（`assets/models/<id>.glb`）和 `scale / offset / rotation` 三个微调字段；新增物件时这四个字段也要写上。模型文件不在就用占位几何体。

## 像素小游戏的「放弃」功能（所有关卡都要有，包括以后做的第 4、5 关）
- 小游戏进行中右上角有像素风「放弃」按钮（手机上至少 44×44 像素，不和右下角操作键重叠）；失败弹窗里「再来一次 / 退出」旁边也有。
- 防误触：第一次点变成「确定放弃？」，3 秒内再点才生效，否则变回原样。
- 生效后：小游戏暂停、所有操作（包括 Esc）失效；画面变暗，正中像素沙漏（沙子往下流、每秒翻一次）+ 倒计时，不能跳过。沙漏默认代码画（`src/modules/game/hourglass.ts`）；`public/assets/game/hourglass.png` 存在就用图。
- 倒计时结束 = **和真的赢了完全一样**：发收藏、关卡打勾、算进「5 个收藏全亮」和 `isGameCleared()`（结局信、黑化剧情解法 1 都认它），收藏界面不区分。存档里只在 `gaveUp` 记一笔，按 D 的调试面板显示「本关是否放弃」。
- 配置在 `public/content/game.json` 的 `giveUp`（enabled / seconds / label / confirmLabel / needConfirm / hourglass）。
- 实现在游戏主体 `src/modules/game/game.ts`，新关卡**不用自己做按钮**；但小游戏要能“暂停”：用 `minigames/kit.ts` 的 `runMiniGame` 写就自动支持（有声音的在 `Play.pause` 里停掉）；不用 kit 的要自己实现 `MiniGame.pause()`。顶部字幕右边的数字用 `caption()` 会自动给按钮让位，自己画在右上角的东西要让开 `p.reserveRight`。

## 结局信（小游戏 5 个收藏全亮后，电脑桌面「信」图标）
- 流程：电脑窗口里播撕信封像素动画（`src/modules/computer/envelope.ts`）→ 铺满屏幕的信纸（`src/modules/computer/letter.ts` + `letter.css`）一行一行手写出来 → 最后每个角色的字体各写一个「生日快乐」散在空白处。点一下屏幕跳到写完。
- **改信的文字**：`public/content/letter.json` 的 `lines`，每行 `role`（只给代码看，不显示）/ `font`（字体表的 name；结尾「生日快乐」填 `全部`）/ `text` / `style`（title normal normal-fast ancient rush angry strike finale）/ `speed`（每字毫秒）。`pause` = 每行写完停多久。
- **改完文字或换字体后必须运行 `npm run fonts:letter`**（用 fonttools 的 pyftsubset 按信里用到的字裁剪，每个字体几十 KB；需要 `pip install fonttools brotli`）。原始字体在 `_fonts/`（不进仓库，没有会按 `source` 自动下载）。字体许可证在 `public/assets/fonts/licenses/`，只用 OFL 免费可商用字体。
- 信纸下面的输入框（`wish`）：玩家祝福用霞鹜文楷（`common: true`，收 GB2312 常用字，约 1.6 MB，打开输入框才加载，失败用系统楷体），存 localStorage `shuo.letter.wish`。
- 「保存到相册」：在屏幕外按 540 宽排一张写完的信，画成 1080 宽竖版 PNG。手机（`pointer: coarse`）走系统分享面板，不支持就显示图片 + 「长按图片保存」；电脑直接下载。图片在信写完时就预先画好（iPhone 要求点击后马上分享）。
- 调试：`?debug=1` 进小游戏按 D，有「一键点亮 5 个收藏」和「重播信件」（发 `shuo:letter-replay` 消息，桌面从撕信封开始再放一遍）。
- 旧的 `npm run fonts`（`scripts/subset-fonts.mjs`）只管开场页的字，和结局信无关。

## 整理收件箱（用户说“整理收件箱”时）
用户把素材放在 `_inbox/`（不进仓库）。整理步骤：
1. 先运行 `npm run inbox`，它会自动处理三种有固定规则的文件，并打印每个文件处理前后的大小：
   - `数字-专辑名.jpg/png` + `数字-专辑名.mp3` → 专辑封面（512×512 webp）和音频（128kbps mp3），写进 `albums.json`
   - `背景音乐.mp3` → `assets/audio/bgm.mp3`（128kbps），写进 `audio.json`
   - `模型-物件名.glb` → 按 `objects.ts` 里的中文 `name` 找到 id，压缩（meshopt + webp 贴图）后放到 `assets/models/<id>.glb`
   - `六位日期+演出名.jpg/heic`（可以在一层子文件夹里，比如 `桃乐丝/260912上海南墙.JPG`）→ 照片墙照片（长边 1200 的 webp，`assets/photos/260912.webp`），日期和演出名写进 `photos.json`，按日期排序
2. 脚本最后列出的“没有自动规则”的文件，按文件名判断用途手动处理（转格式、压缩、改对应 JSON），已经处理过的跳过。
3. **每次整理完都要更新 `docs/ASSETS.md`**（可替换素材清单）：`npm run inbox` 会自动更新；手动处理过文件或改过 JSON 后，再运行一次 `npm run assets:doc`。这个文件是生成的，不要手改；要改表的内容就改 `scripts/assets-doc.mjs`。
4. 告诉用户每个文件转换前后的大小，以及 ASSETS.md 里状态有变化的条目。

## 和用户沟通
- **用户是编程新手，所有解释都用中文大白话**，少用术语；必须用术语时顺带解释一句。
- 告诉用户怎么看效果时，给出具体要点的按钮、要看的地方。
