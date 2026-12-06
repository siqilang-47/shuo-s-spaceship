# Shuo's Spaceship · 给 AI 助手的项目说明

## 项目目标
为音乐剧演员徐均朔做的生日互动网站「Shuo's Spaceship」：一艘漂在星系里的飞船，四个视角，每个视角藏着和他作品、角色相关的可交互物件。12 月 9 日交付，12 月 11 日生日当天使用。交付形态是网站链接（Vercel）。

完整需求见 `docs/PRD.md`（12/3 换成了最新版，普通 Markdown 文字，直接读）。
`docs/PRD-更正.md` 是针对旧版 PDF 写的更正，和新版 PRD 冲突时先问用户。

## 技术栈
- Vite + TypeScript（原生 TS，不用 React）
- three.js（3D 场景、LoadingManager、Raycaster）
- GSAP（相机补间、界面动画）
- 后续模块按 PRD：Howler.js（音频）、MediaPipe tasks-vision（手势）、Canvas 2D（小游戏）
- 纯前端，无后端；存档统一在 `src/state/save.ts`（localStorage 的一个键 `shuo.save`，见下面「存档」）

## 目录约定
```
src/
  main.ts            入口：状态机 intro → loading → ship
  audio.ts           开场点击时解锁浏览器音频
  content/           读取并校验 public/content/*.json（schema.ts 定义字段规则）
  scene/             three.js：舞台、星空、视差、加载管理器、飞船场景
  modules/           交互模块，每个一个文件夹：
                     desk computer game fireworks recordshop cat photowall bar decor（装饰）…
  state/             全站存档 save.ts、声音管家 sound.ts
  ui/                界面层（开场、进度条、按钮、聚焦态遮罩等）
public/
  content/*.json     所有可替换文案与素材路径（PRD 第 5 节）
  assets/            models textures audio video fireworks photos albums
  vendor/mediapipe/  手势识别的 wasm 和 hand_landmarker 模型（自己网站加载，不连 Google / CDN）
docs/PRD.md          需求文档（Markdown，最新版）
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

## 存档（`src/state/save.ts`）+「重新开始」按钮
- **全站只有一个存档**：localStorage 的 `shuo.save`（一个 JSON），所有要记住的东西都在里面：`visited`（来过飞船）、`sound.muted`、`game`（cleared / items / gaveUp）、`letter`（seen / wish）、`story`（count / phase / solution）、`safe.opened`、`photowall`（lit / order）、`bar.unlocked`、`mailbox`（信箱来信 order / drawn）、`desk.doodle`（台历涂鸦）、`achievements`（成就）、`hints`（一次性小提示，现在只有手机竖屏的「横屏体验更好」）。同一台设备、同一个浏览器再打开，进度都在；**普通打开网站绝不清存档**。
- 用法：`getSave().xxx` 读 / 改，改完马上 `commitSave()`；页面关闭、切到后台时 save.ts 自己再存一次。`main.ts` 第一个 import 它（先读存档再初始化模块）。
- **以后加功能要存档：一律加到 `save.ts`**——在 `SaveData` 加字段、`defaults()` 写默认值、`normalize()` 加一行读取（类型不对就用默认值），再在 `src/ui/saveViewer.ts` 的 `lines()` 加一行中文显示。**不要自己 `localStorage.setItem`**，这样「重新开始」按钮会自动一起清掉。
- 版本号 `SAVE_VERSION`：加字段不用改；旧存档缺的字段自动补默认值，认不出的字段原样保留。**绝不因为版本变了就清空存档**；字段意思变了才 +1 并在 `migrate()` 里转换。旧版本分散的键（`shuo.game.progress`、`shuo.story`…）第一次打开会自动搬进来。存档 JSON 坏了：备份到 `shuo.save.broken`，从头开始。
- localStorage 用不了（无痕、App 内置浏览器）：照常能玩，只是不存，`commitSave()` 返回 false，不报错。
- **「重新开始」按钮**（`src/ui/resetButton.ts` + `.css`）：右上角小喇叭左边的弯箭头，悬停显示「重新开始」；手机 44×44。点了弹网站风格确认框（写过祝福多一行小字）→「重新开始」= `resetSave()`（清空所有进度，**只保留静音开关和成就**）→ 淡出到黑 → 刷新回开场。黑化剧情进行中（`isStoryActive()`）变灰不可点。文字 / 开关在 `public/content/save.json` 的 `resetButton`。
- **老玩家「继续旅程 →」**：存档里 `visited` 为真时开场右下角出现，点了跳过推进圆窗动画（`introView.ts` 的 `showContinue / playSkip`）；第一次来、刚重新开始的人不显示。文字 / 开关在 `save.json` 的 `continueJourney`。
- `?reset=1`（调试用）：清空全部存档（包括静音），然后用 `history.replaceState` 马上把它从地址栏去掉（不刷新），避免链接被收藏 / 转发后每次都清。`?debug=1` 不影响存档。
- 调试：`?debug=1` 右下角面板「存档」组的「查看存档」用中文列出当前存了什么。

## 成就系统（12/4，`src/modules/achievements`）
- 右上角「重新开始」左边一个四角星按钮（悬停显示「成就」；手机 44×44；烟花界面里藏起来，那里右上角是「返回」）。有新解锁没看过时按钮右上角一个暖白小亮点。点开 = 成就面板：十张卡片，**只写成就名字，不写怎么解锁**（12/4 用户定，解锁提示也只有名字）（解锁的亮、显示解锁日期；没解锁的暗、写「未解锁」）+「已解锁 x / 10」进度条；全解锁后多一个「再看一遍那封信」。Esc / × / 点外面关。
- 解锁时屏幕上方滑下一张小卡片（3.2 秒，点它打开面板）+ 两声小玻璃铃（`sfx.ts`，走 `sound.ts` 的 `playSynth`）；一次解锁好几个（比如老存档第一次打开）合成一张。
- 十个成就（`index.ts` 顶部注释写了每个的条件；**id 别改**，name 在 `achievements.json` 随便改）：永不言弃（5 关都通关、没有一关是靠放弃过的——放弃过的关再真赢一次就算）/ 知难而退（12/6 改：小游戏里放弃过一次就算——沙漏开始倒数那一刻解锁，看存档 `game.giveUps`；第 5 次点了又选「再想想」不算）/ 电话那头（剧情解法 2 走完）/ 我想活很多次（剧情解法 1 走完）/ 线下达人（照片墙点亮 ≥ `photowallRatio` 三分之一，照片墙 `refresh()` 里 `reportPhotowall` 报数）/ 调酒大师（drinks.json 里全部非 hidden 的 10 款）/ 被奶娃选中的人（hidden 款）/ 粉丝来信（结局信输入框写了字）/ 来自猫星的人（保险柜里点开证书，`cat` 的 `showCertificate` 调 `markCertificateSeen`）/ 星际漫游（烟花手势 5 种都试过：握拳→张开放烟花、食指仙女棒、比耶圣诞树、手指一滑流星、两手一高一低倾斜；烟花模块调 `noteGesture`）。
- 大部分条件从存档算：`save.ts` 的 `onCommit` 每次 `commitSave()` 后通知成就模块检查一遍。别的模块要加新成就：在 `achievements.json` 的 `list` 加一行，在 `index.ts` 的 `check()` 加条件（或在那个模块里调 `unlock(id)`）。
- 存档 `achievements`（`unlocked` id → 解锁时间、`gestures` 试过的手势、`finaleSeen`）。**「重新开始」不清成就**（两条剧情线互斥，要走两趟才能都拿到；12/6 用户再次确认「方案 1：保留成就」），只把 `finaleSeen` 清成 false（`save.ts` 的 `resetSave`）→ 十个都亮着的话再上船信会再自动弹一次；`?reset=1` 才全清。
- **十个全解锁 → 结尾的信**（`finale.ts`）：等 `finale.delaySeconds`（3）秒（黑化剧情进行中就等它结束）自动弹一次。铺满屏幕，整封信从屏幕下面慢慢升上来（`seconds` 22 秒升完），每行升进来时渐渐显出；点一下屏幕跳到最后；信太长时停在最后一行露出来，之后可以往上滚。升完出现「回到飞船」「重新开始新的旅程」；后者弹和右上角同一个确认框（`resetButton.ts` 的 `openResetDialog`，文字换成 `confirmTitle / confirmMessage`），确认 = 清空进度刷新回开场（成就保留）。
- 信的文字在 `finale.lines`（每段 `text` + `style`：to 开头 / from 落款 / thanks 致谢小字 / qrcode 放二维码那一行，不写 = 正文）。**反馈二维码**（12/6）：`public/assets/achievements/feedback-qr.png`（`finale.qrcode`），**原图尺寸、不压缩不缩小**（来源 `_inbox/收藏-问卷反馈二维码.jpg` 555×546，用 `sips -s format png` 无损转 png）；信里显示成 200×200 白底卡片（`achievements.css` 的 `.ach-line-qrcode img`），放在落款「From 47」和致谢名单前面；空着就不显示那一行。**致谢名单**（12/6 用户给的终稿，6 行 `thanks`）：每个「@名字」不在中间换行（`finale.ts` 按空格切成 `.ach-thanks-word` 小块，`white-space: nowrap`），名字里本身有空格的（「77 好困」）在 json 里写成不换行空格 `\u00a0`。
- 调试：`?debug=1` 面板「成就」组：「一键完成全部成就」（全解锁 + 清 `finaleSeen`，几秒后像真玩到最后一样自动弹信）/ 解锁下一个 / 清空成就 /「直接打开成就信」；「查看存档」里有成就一栏。

## 像素小游戏每关背景音乐（12/5）
- `public/content/game.json` 每关 `bgm`：`{ "src": "assets/audio/game/level-N.mp3", "volume": 0.5 }`（第 1–5 关 = 1900 / 微岚 / 小六 / 程勃 / 马特）。每个 ≤ 3 MB，**进这一关才下载**；`src` 空着这关就不换音乐。
- 进关卡 → 这关的音乐循环、默认背景音乐淡出；赢、输、放弃沙漏开始、退出关卡 / 小游戏 → 淡出（1 秒）、默认背景音乐回来；「再来一次」重新放。第 3 关节奏游戏（或任何别的音乐响起时）关卡音乐压到 30%。跟着静音开关。
- 实现：`sound.ts` 的 `playSceneMusic(url, volume)` / `stopSceneMusic()`（新的一种 `scene` 音轨，在背景音乐和唱片之间）；`game.ts` 的 `levelMusic(on)`。新关卡写上 `bgm` 就自动有，不用改代码。

## 像素小游戏首页
- 关卡卡片只写「第 n 关」+ 角色像素图 + 角色名，**下面不写「弹钢琴」「搭积木」这类小字**；收藏栏只画收藏品图标，**不写「帽子」这类名字**（12/4 用户定）。

## 像素小游戏的「放弃」功能（所有关卡都要有，包括以后做的第 4、5 关）
- 小游戏进行中右上角有像素风「放弃」按钮（手机上至少 44×44 像素，不和右下角操作键重叠）；失败弹窗里「再来一次 / 退出」旁边也有。
- **按「第几次放弃」加花样**（12/4 第三版，整个游戏累计，存在存档 `game.giveUps`）：点一下「放弃」就直接进沙漏（`needConfirm: false`），倒数 5 秒自动通关。第 1、2 次普通；第 3 次同时放 `giveup-1.mp3`；第 4 次普通；**第 5 次**：小游戏先暂停 → 按钮往旁边跳一下（约 0.3 秒，右上角的往左、弹窗里的往右）+ 放 `giveup-2.mp3` → 弹像素风确认框「确认要放弃吗？」（`confirmDialog`）→ 点「放弃」才出沙漏；点「再想想」/ Esc 接着玩（小游戏 `resume()`，这次不算数，下次放弃还是第 5 次）；之后都普通。配置在 `giveUp.times`（第 n 行 = 第 n 次：`sound` / `move` / `confirm`，`{}` = 普通）。小游戏要能「接着玩」：kit 写的自动有 `resume`（有声音的在 `Play.resume` 里接上）。按 D 的调试面板显示一共放弃过几次。
- 生效后：小游戏暂停、所有操作（包括 Esc）失效；画面变暗，正中像素沙漏（沙子往下流、每秒翻一次）+ 倒计时，不能跳过。沙漏默认代码画（`src/modules/game/hourglass.ts`）；`public/assets/game/hourglass.png` 存在就用图。
- 倒计时结束 = **和真的赢了完全一样**：发收藏、关卡打勾、算进「5 个收藏全亮」和 `isGameCleared()`（结局信、黑化剧情解法 1 都认它），收藏界面不区分。存档里只在 `gaveUp` 记一笔，按 D 的调试面板显示「本关是否放弃」。
- 配置在 `public/content/game.json` 的 `giveUp`（enabled / seconds / label / confirmLabel / needConfirm / hourglass / times / confirmDialog）。
- 实现在游戏主体 `src/modules/game/game.ts`，新关卡**不用自己做按钮**；但小游戏要能“暂停”：用 `minigames/kit.ts` 的 `runMiniGame` 写就自动支持（有声音的在 `Play.pause` 里停掉）；不用 kit 的要自己实现 `MiniGame.pause()`。顶部字幕右边的数字用 `caption()` 会自动给按钮让位，自己画在右上角的东西要让开 `p.reserveRight`。

## 结局信（小游戏 5 个收藏全亮后，电脑桌面「信」图标）
- 流程：电脑窗口里播撕信封像素动画（`src/modules/computer/envelope.ts`）→ 铺满屏幕的信纸（`src/modules/computer/letter.ts` + `letter.css`）一行一行手写出来 → 最后每个角色的字体各写一个「生日快乐」散在空白处。**点一下屏幕只跳过当前这个角色的这一段**（这一行 + 紧跟着的同一角色的行一下子写完，`letter.ts` 的 `skipSegment`），后面的角色照常一个字一个字写（12/4 用户定）；点「写上去」或系统「减少动态效果」时才整封直接写完。
- **改信的文字**：`public/content/letter.json` 的 `lines`，每行 `role`（只给代码看，不显示）/ `font`（字体表的 name；结尾「生日快乐」填 `全部`）/ `text` / `style`（title normal normal-fast ancient rush angry strike finale）/ `speed`（每字毫秒）。`pause` = 每行写完停多久。
- **改完文字或换字体后必须运行 `npm run fonts:letter`**（用 fonttools 的 pyftsubset 按信里用到的字裁剪，每个字体几十 KB；需要 `pip install fonttools brotli`）。原始字体在 `_fonts/`（不进仓库，没有会按 `source` 自动下载）。字体许可证在 `public/assets/fonts/licenses/`，只用 OFL 免费可商用字体。
- 信纸下面的输入框（`wish`）：玩家祝福用霞鹜文楷（`common: true`，收 GB2312 常用字，约 1.6 MB，打开输入框才加载，失败用系统楷体），存在全站存档的 `letter.wish`（打开过信记 `letter.seen`）。
- 「保存到相册」：在屏幕外按 540 宽排一张写完的信，画成 1080 宽竖版 PNG。手机（`pointer: coarse`）走系统分享面板，不支持就显示图片 + 「长按图片保存」；电脑直接下载。图片在信写完时就预先画好（iPhone 要求点击后马上分享）。
- 调试：`?debug=1` 进小游戏按 D，有「一键点亮 5 个收藏」和「重播信件」（发 `shuo:letter-replay` 消息，桌面从撕信封开始再放一遍）。
- 旧的 `npm run fonts`（`scripts/subset-fonts.mjs`）只管开场页的字，和结局信无关。

## 小蛙黑化剧情（PRD 4.8，`src/modules/story`）
- 计数：唱片机每**开始**播一首（`recordshop` 的 `onTrackStart`）算一首。第 1–3 首如常；第 4 首起（`tips.startAt`）播放中从小蛙电视上方冒小气泡（每首开始 `firstSeconds` 秒冒第一个，之后每 `minSeconds~maxSeconds` 秒，越往后越频繁；电视不在画面里就随机位置）；第 5–11 首（`thresholds.warm`～`warn-1`）每首红一级（叠层 + 灯光偏红 + 电视小蛙变红、偶尔闪雪花）；裂纹按 `cracks`（默认第 5 / 9 / 12 首）分级加深。
- **剧情走完后提示**（12/4）：另一条线还没走过（看成就存档：解法 1 对应「我想活很多次」、解法 2 对应「电话那头」）就在底部字幕显示 `subtitles.tryOther`「点击右上角重新开始按钮，试试另一个剧情吧」，停 `tryOtherSeconds`（7）秒；两条都走过就不提示。
- 气泡文字在 `story.json` 的 `tips.list`（12/4 删掉了「声线 偏红」）。
- 第 12 首（`thresholds.warn`）：红到满 → 音乐失真中断（`sound.ts` 的 `breakMusic`）→ 震屏 + 警报音（**不要旋转红光**）+ 屏幕约 4 秒裂满夹雪花 → 读 `isGameCleared()`（放弃拿到的也算）：
  - 解法 1：字幕 + 只有电脑能点并发光 → 打开电脑自动弹信（`computer` 的 `setAutoPopup`）→「继续」播像素过场（`cutscene.ts`，五个角色用道具把红小蛙关回去，约 20 秒，**整段没有任何字**（12/4 用户定）；`cutscene.video` 填了就放视频）→ 红色 2 秒退去、裂纹消失。过场站位（12/4）：小游戏五个角色的像素图都**面朝左**，所以小蛙在画面左边，角色从右边缘依次走进来、在右半边错落站两排（`SPOTS`，前排往下站 `FRONT_DROP`），道具效果都从右往左飞；以后换成朝右的图就把 `FACES_RIGHT` 对应项改 true（自动水平翻转）。
  - 解法 2：字幕三连 → 转到右视角 → 字幕变粗 → **满屏「接电话」弹幕**（`ui.ts` 的 `danmaku`，字在 `subtitles.danmaku`：一行一行从左往右飘、循环不停，不挡鼠标，12/4 起**不会自己退出**）→ 红色电话（右墙物件 `redphone`，模型 `phone.glb`）发光、响铃，听筒 `handset` 在钩上快速抖 + 机身 `phone_body` 整部轻微震，只有它能点 → 点了弹幕和字幕一下子全部消失 → 听筒先往上、往外拿起来一点 → 播 `phoneAudio`（`assets/audio/phone.mp3`，《声入人心》自我介绍，**只放声音，不放视频**（12/3 定、12/4 再确认）；空着显示 `noAudio` 文案）：字幕按 `phoneCaptions`（音频里第几秒出哪句：0–3.6 秒是两声嘟、4.5 秒接起，5.3「我叫徐均朔」/ 7.1「今年六月份刚刚毕业于上海音乐学院音乐戏剧系」/ 11.0「声部是男高音」，之前显示「通话中……」），红色跟着音频慢慢退（放完时还剩 `phoneEnd.redAtEnd`（0.45），剩下的趁黑屏退掉；数越大退得越慢），最后 `phoneEnd.fadeOutSeconds`（1.2）秒淡出（`sound.ts` 的 `fadeMusic`）→ 听筒放回 → 黑屏 `phoneEnd.blackSeconds`（3）秒（比解法 1 的结尾停得久）后一切恢复。剧情进行中（解法 1、解法 2 还没响铃时）电话点不了；剧情外见下面「红色电话平时」。`story.json` 的 `allowReplay`（默认 false）改 true = 剧情走完后点电话重听《声入人心》那一通，而不是平时的随机音频。
- **红色电话平时**（12/5，`src/modules/story/casualCall.ts`）：剧情外**随时能点**，悬停发光、显示名字，和别的物件一样。点了听筒拿起来一点 → 从 `public/content/phone.json` 的 `clips` 里**随机放一段**（不连续两次同一段）→ 屏幕下方小条「通话中」+ 红色「挂断」按钮 → 放完或点挂断（或再点一下电话）听筒放回。走 `sound.ts` 的 `playEffect`，放的时候背景音乐 / 唱片压低让位，跟着静音。音频在 `public/assets/audio/phone/`（现在 `phone-1.mp3`、`phone-2.mp3`）；**加第三段只要在 `clips` 加一行** `{ "src": "assets/audio/phone/phone-3.mp3" }`。`enabled: false` 关掉；`ui` 是按钮文字。剧情开始时正在打的会自动挂断。
- 文案和参数全在 `public/content/story.json`。外观：`story.css`；红色 / 裂纹 / 雪花：`mood.ts`（调用小蛙模块的 `setScreenRed / setScreenCrack / setScreenNoise`）；警报音、铃声没有文件时由 `sfx.ts` 用代码合成（走 `sound.ts` 的 `playSynth`）。
- 一次性：存在全站存档的 `story`（`count / phase / solution`；红色等级、裂纹由 count 算出来，不单独存），刷新不清；剧情进行到一半刷新会从警报重新开始。「重新开始」按钮或 `?reset=1` 清除。调试：`?debug=1` 按 K 把计数跳到 11（再放一首就触发），调试面板「黑化剧情」组里也有按钮。
- 通用开关（别的模块也能用）：`src/scene/interaction.ts` 的 `onlyAllow(ids|null)`（只开放某几个物件）、`setHidden`、`setBeacon`（物件一直发光）、`ship.turnTo / exitFocus / focusObject`（转视角、退出聚焦）。
- **舷窗彩蛋开关**：`story` 的 `isStoryActive()` / `onStoryActiveChange(fn)`，剧情进行中别触发彩蛋。
- 名字（12/4）：电视墙在网页上叫「小蛙」（`objects.ts` 的 name）；黑猫 `cat` 标了 `noLabel`（悬停照样发光、能点，只是不显示名字）；电脑桌面「信」图标显示 `computer.json` 的 `apps.letterIcon`（「？？？」），打开的信窗口标题还是 `apps.letter`；吧台面板标题是 `drinks.json` 的 `ui.title`（「黑猫星际酒吧」）。
- **电脑桌面壁纸**（12/5）：`computer.json` 的 `desktop.wallpaper`（现在 `assets/textures/desktop-wallpaper.jpg`，1280×720）。飞船里远看的电脑屏幕和点开后的桌面都**按比例铺满、居中裁掉多的，不拉伸**（3D 屏幕用 `shipRoom.ts` 的 `coverTexture` + `partAspect`，桌面用 CSS `cover`）。壁纸偏暗，所以桌面底栏 `.pc-dock` 底色调到 0.62 不透明，图标看得清；换亮的壁纸可以调回去。
- 像素小游戏关卡（12/4 缩短）：`game.ts` 的 `NPC_X` 190、`WORLD` 480、`SPEED` 80，进关卡走 2 秒左右就碰到 NPC。
- 可点物件现在一共 13 个（多了红色电话——12/5 起剧情外随时能点、12/4 起信箱也能点）；左墙舷窗是隐藏彩蛋，不算在内；装饰（画架、相框、海报、毛毡板和上面的拍立得）也不算。

## 手机镜头（12/6，`src/scene/mobileView.ts` + `views.ts` 的 `MOBILE_CAMERA`）
- 屏幕宽 < 768 或触屏（`pointer: coarse`）= 手机镜头，**电脑版完全不变**。竖屏 / 横屏各一套，每个视角写死 `pos`（镜头位置）/ `look`（看向的点）/ `fov` / `pan`（左右能拖几度），`viewController.ts` 的 `mobileFit` 换算成站位和朝向；转身时站位、朝向一起过渡。`?mobile=1` 电脑上强制手机镜头（截图、调试用），`?mobile=0` 强制电脑版。数值和每面墙一屏看到什么见 `docs/SCENE_SPEC.md` 3.1。
- 竖屏一屏放不下的两边靠**左右拖**（`touchCamera.ts` → `views.panBy`，有边界），不把镜头拉远；**双指放大**最多 `maxZoom` 1.6 倍、不能比默认远、松手不弹回，转视角时恢复。拖完那一下的 click 在捕获阶段吞掉；照片墙按住相框（`turnHeld`）时不拖镜头。`#stage` 加了 `touch-action: none`。
- 点物件：推近 → 打开模块 → 关掉后退回拖好 / 放大好的位置（`restPose` 带上 pan / zoom）。noFocus 物件（信箱、电话、舷窗、毛毡板纸片）照旧原地反应，不推镜头。
- 手机上屏幕里宽或高 < `smallTarget`（20 像素）的可点物件，没点中任何东西时按外扩 `hitPadding`（16 像素）再找一次（`picking.ts` 的 `pickNear`，`main.ts` 的 `tapAt`）。
- 竖屏第一次进飞船：底部「横屏体验更好」小提示 3 秒（`src/ui/landscapeHint.ts`；文字 / 开关 / 秒数在 `room.json` 的 `mobileHint`），存档 `hints.landscape` 记住出现过；「重新开始」后会再出现一次。
- 调试：`?debug=1` 面板「手机视角」组：调**当前视角、当前横竖屏**那一套的位置 / 看向点 / FOV / 能拖几度滑块，「复制数值」把两套都复制成 views.ts 的格式（也打印在控制台），「这个视角恢复原值」。控制台 `mobileCamDebug.rects()` 列出当前墙上每个物件在屏幕上的像素范围。

## 左墙 / 后墙 / 右墙正式模型 / Blender 摆放（左墙 12/3，后墙、右墙 12/4）
- **模型由 Codex 负责**：不改造型和材质，不保存 .blend。Blender 文件在 `~/Desktop/素材收集/blender/`（左墙：`左墙-完整模型.blend`；后墙 + 黑猫：`后墙-完整模型.blend`，按概念图 `_inbox/A3-back-v3.png`）。导出用后台模式 `Blender -b <文件> --python …`，调 `tools/export_glb.py` 按集合导出，再按 `npm run inbox` 同样的方式压缩（保留部件原点）。房间壳 `room.glb` 现在从 `后墙-完整模型.blend` 导「房间.001」，**不带「旧-左墙」「旧-后墙」集合**（旧集合里有一份后墙四角星，带上会重复）。没有单一根物体的集合（照片墙、猫角、后墙装饰）按房间坐标原样导，`blender: { at: [0,0,0], rotZ: 0 }`。
- `objects.ts` 的 `blender: { at, rotZ }` = Blender 根物体位置和 Z 角度：有它且模型在时**不缩放、原样摆**（`models.ts` 的 `placeModelAt`），网页坐标 = (X, Z, −Y)。左墙：tvwall / album-shelf / record-player / mailbox / porthole / leftdecor；后墙：safe（`safe.glb`）、photo-wall（`photowall.glb`，12/5 起由 `tools/build_photowall.py` 生成，见「照片墙」）、cat-bed（`catcorner.glb` 猫窝 + 猫垫）、backdecor（`backdecor.glb` 四角星 + 绿植，只陈列）、cat（在猫垫上）。尺寸、部件名见 `docs/SCENE_SPEC.md` 4.3、4.4 和第 5 节；还要 Codex 改的模型问题记在 4.4。照片墙这类 `followWall` / `patch` 物件有 blender 位置和模型时也原样摆，不再铺占位（`shipRoom.ts`）。Blender 和网页同角度对比图在 `docs/compare/`。
- **右墙（12/4）**：Blender 文件 `~/Documents/ChatGPT/shuo's planet/右墙-红色电话.blend`（四面墙都在里面，最新）。集合「吧台」→ `bar.glb`（`bar_counter / shaker / glasses / stools`）、「酒架」→ `barshelf.glb`（物件 `barshelf`，`shelves / shelf_led / bottles`，不能点）、「红色电话」→ `phone.glb`（物件 `redphone`，`phone_body` 下面 `handset / dial / cord`）。都按房间坐标导，`blender: { at: [0,0,0], rotZ: 0 }`。**吧台吊灯 12/5 用户定删掉**（不做模型，代码画的两盏也去掉了，只留吧台上方的暖光 `LIGHTS.barPendant / barSpot`；Blender 里的「吊灯 · 左 / 右」灰色占位不导出）；「右墙装饰」还没做。按集合导出用后台模式 + `tools/export_glb.py` 的检查函数，再用 `scripts/lib/compress-model.mjs` 压缩。Codex 待改清单在 `docs/SCENE_SPEC.md` 4.5。
- `objects.ts` 的 **`hitParts`**：模型里只有这几个部件算这个物件（能点、悬停发光），其余部件只陈列、挡住后面（`models.ts` 的 `cloneFor` 把它们标成 `<id>:decor` + `noGlow`）。吧台用：只有 `bar_counter` 能点。
- `look.json` 的 **`glow`**：按部件名让灯带 / 灯泡亮起来（`part` / `intensity` 自发光亮度 / `light` 打出来的暖光 / `lights` 几盏 / `distance`），实现在 `look.ts` 的 `applyLookGlow`。现在有 `shelf_led`。
- 删掉了矮柜 record-cabinet、丝绒小凳 velvet-stool、代码画的落地灯。leftdecor 只陈列（`clickable: false`，不发光）；mailbox 能点（见下面「信箱来信」），porthole 是隐藏彩蛋。
- 专辑柜：`album_01…12` + `album_XX_cover` 贴 albums.json 前 12 张封面；唱片机：`platter / tonearm / record / led_strip`；电视墙：`screen_*`（小蛙）、`speaker_cone_*`（跟音乐弹）；黑猫：`head`（模型里已低头）/ `tail`。glb 里的 UV 是 v 朝下，代码画的贴图要 `flipY = false`。
- **网页灯光 / 色彩微调**：`public/content/look.json`（`lights` 各盏灯亮度，覆盖 `views.ts` 的 LIGHTS；`materials` 按材质名调 sheen / brightness / roughness / color，比如黑猫、猫垫的绒毛光泽调到 0.15，不然在网页里发灰；保险柜银色 brightness 0.42 才和 Blender 一样是深枪灰；`color` 是临时给程序化材质（导出会变白）补颜色，Codex 改成纯色后可以删掉）。实现在 `src/scene/look.ts`。

## 墙上 / 地上的装饰（12/5，`src/modules/decor`）
- 画架（前墙书桌右边）、左墙七个相框（舷窗两边，12/5 用户定的排版）、右墙 WANTED 海报（红色电话右边，**纸直接贴墙**，不要夹子、不要框——12/5 用户定）、右墙两块毛毡板（吧台左边上下错开）。**不在 `objects.ts` 里**，全由 `public/content/decor.json` 摆（`wall / x / y / tilt`，画架 `out / turn`）；`schema.ts` 有 `decor` 规则。
- **模型都由 Blender 后台脚本生成**：`npm run decor:models`（`scripts/build-decor-models.mjs` → `tools/build_easel.py` 画架、`tools/build_frames.py` 相框 / 海报 / 毛毡板，毛毡板有 `pieces` 时先跑 `tools/felt_base.py` 补软木底图 `<id>-base.webp`）→ 压缩到 `assets/models/easel.glb`、`decor-<id>.glb` → 写回 decor.json 的 `model`。**换图、改 width / style / mat / mount / pins / pieces 后要跑一次**；只挪 x / y / tilt 不用。边框按图片真实比例生成，图片不拉伸不裁切。部件名见 `docs/SCENE_SPEC.md` 4.6。
- 交互：都标 `secret`（悬停不发光、不显示名字，只变小手）。**点一下镜头只微微推近，不弹全屏大图**（12/5 用户定）：`zoomDistance`（默认 1.6 米）= 镜头停在离画多远（`index.ts` 把给镜头看的范围放大，算法在 `focus.ts` 的 `focusPose`）。`zoom: false` 只陈列。
- 海报图片是抠掉木板背景的透明底 webp（撕边靠透明部分，网页 `alphaTest`）；`mount`：none 直接贴墙（默认）/ clips 四角银色长尾夹 / frame 细银框，`pins` = 贴墙的点。
- 毛毡板 1：5 张拍立得 + 车票 + 小票各是单独的 `piece_XX`（原点在图钉上），各自注册成一个 `noFocus` 小物件（id `feltboard-1#01`…），点一下绕图钉轻轻晃约 2 秒（`wobble`）；推近看毛毡板时框架不处理点击，模块自己监听 `#stage` 的点击（`listenPieces`）。
- 调试：`?debug=1` 控制台 `decorDebug.boxes()`（所有物件占的范围，摆位置用）/ `decorDebug.pieces()`（纸片现在歪几度）/ `decorDebug.wobble('feltboard-1#03')`。

## 舷窗传送门彩蛋（左墙，`src/modules/easter`）
- 物件 `porthole`：`clickable + noFocus + secret`。`secret` = 悬停不发光、不显示名字，只变小手，也不进按 D 的名字标签（`main.ts` 的 updateHover、`objectLabels.ts`）。舷窗不算在可点物件数里。
- 玻璃 `window_glass` 换成 `portal.ts` 的 shader：平时缓慢漂移的星空；点一下绿色漩涡从中心展开（`back.out` 稍微弹一下），旁边一块叠加发光面片（光晕）+ 一盏绿色点光（照亮墙面，一直开着只改亮度，免得开关灯卡一下）。`stayOpenSeconds` 后或再点一下收回。
- 音效 `sfx.ts`：`sound`（现在是 `assets/easter/portal.mp3`，约 3.8 秒）文件在就放文件，**放完传送门自动收回**（不再叠「呼」）；放不出来（文件坏、浏览器不让放）就按 `openSeconds + stayOpenSeconds` 收回。不在就合成「嗡——」、按时间收回，收回时合成一个短「呼」。提前再点一下收回会把声音一起停掉。都走 `sound.ts`。
- 漩涡 shader 的花纹噪声在圆上取样（`portal.ts` 的 `ring`），左边水平方向不会再出现一根接缝横线。
- 素材：`assets/easter/portal.mp4`（优先）或 `portal.png`（会转）存在就代替代码画的漩涡（运行时 HEAD 检查，视频第一次开门才加载）；没有不报错。不用任何剧中角色、logo、原声。
- 参数：`public/content/easter.json` 的 `porthole`（enabled / openSeconds / stayOpenSeconds / closeSeconds / spinSpeed / colors / glow / light / image / video / sound / volume）。
- 黑化剧情进行中（`isStoryActive()`）点了没反应，剧情开始时开着的门马上收回。

## 左墙信箱「信箱来信」（12/5，PRD 4.5，`src/modules/mailbox`）
- 物件 `mailbox`：`clickable + noFocus`（镜头不推近），悬停发光、显示名字。
- 点一下：信箱以底部为轴左右晃（`wobbleSeconds` / `wobbleDegrees`）+ 很轻的纸张「沙沙」声（12/5 从金属叮当改的；`sound` 文件在就放，不在由 `sfx.ts` 的 `playRustle` 合成几下带通噪声，走 `sound.ts`）→ 一封信封（`letter.ts` 的 `makeFlyingLetter`，不受灯光影响）从投信口探出来、划一道弧转一圈飞到镜头正前方（`index.ts` 的 `flyOut`，大小 = 屏幕上 min(42% 屏宽, 300px)）→ 交给网页里同样大小的信封（`viewer.ts`）：封口翻开、信纸滑出、放大到屏幕中间、换成信的图片。**以前「偶尔掉一封信在地上」的效果去掉了。**
- 看信界面（`viewer.ts` + `mailbox.css`，和保险柜证书大图同一套样子：圆形深蓝按钮；底色就是信图片四周的深海军蓝 #12204A，图片边缘渐隐融进去）：电脑滚轮缩放 / 右上角 − +，手机双指放大，放大后可拖；多页信底部「‹ 1 / 2 ›」翻页（也可 ← → 键、没放大时左右滑）。**点一下信纸**（没拖、没放大）/ × / Esc = 放下：信纸缩小飞向信箱前面 → 3D 信封翻着落到地上（地上最多 `mailbox.json` 的 `maxOnFloor` 封，**不存档**，刷新就没了）。底部「再抽一封」= 放下后马上再抽；一轮抽完换成「没有更多的来信了」。看信时 ← → 只管翻页，飞船不转身（`ship.holdTurn`）。
- **抽信顺序**（`draw.ts`，存在全站存档 `mailbox`：`order` 这一轮的顺序、`drawn` 抽了几封）：第一次一定是 `letters.json` 的 `pinnedFirst`（现在 `01`），其余打乱、一轮不重复；抽完再点信箱只晃 + 屏幕下方提示「没有更多的来信了」。「重新开始」清掉后从头来，第一封还是 pinnedFirst。以后在 letters.json 加信：**随机插进这一轮还没抽的那一段**（老玩家下次打开就可能抽到）；删信：从顺序里去掉。
- **信的图片**：`public/assets/letters/<id>.webp`（处理好的成品图：深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB；处理脚本 `tools/process_letters.py`，输出先放 `_letters_preview/`）。**打开时才加载**，信封飞的时候开始下载；显示这封时预加载它的其他页和下一封的第一页。
- **改信**：`public/content/letters.json` 的 `letters`，每封 `id`（存档用，别改）/ `from` 署名（只给人看，网页不显示）/ `pages`（每页一张图，多页信写多张）；`pinnedFirst` 换第一封；`ui` 界面文字。现在 15 封（01 泡猫球是第一封；小玉的信收件箱里两份，用的子文件夹那份；12/5 加了 15 = 什锦培养基，`_inbox/信件/letter-pyj.jpg`）。
- 黑化剧情进行中（`isStoryActive()`）点了没反应；剧情开始时飞着的信封、开着的信马上收掉。
- 调试：`?debug=1` 面板「信箱来信」组：「抽一封信」（先转到左墙）、「清空抽信进度」（显示下一封是哪封）；「查看存档」里有「信箱来信」一栏。

## 驾驶舱手势烟花（PRD 4.4，`src/modules/fireworks`）
- 点驾驶舱窗（物件 `cockpit-window`，`focus: 'window'`）→ 镜头穿出窗外满屏星空 → 烟花界面。右上角「返回」（在「重新开始」和小喇叭左边；烟花界面里左上角的「返回飞船」藏起来，`body.fw-open`）。进来就**循环播放 `music.src`**（12/4：《星宿》全曲 `assets/audio/xingxiu.mp3`，约 3 分 37 秒；走 `sound.ts` 的 `attachMusic('fireworks')`，背景音乐自动淡出、出去再回来）；`music.src` 空着就只把背景音乐压低（`duck()`）。
- **太空背景**（12/4，`space.ts`，fireworks.json 的 `space`）：烟花画布下面一块 2D 画布，盖住 3D 场景。星星从远处（屏幕中间）朝你飞来、拖短光痕，像飞船一直往前开（`speed` / `stars`）；每 `planetEvery` 秒一颗星球从侧面远处变大、擦着屏幕边过去（`planetColors` 每颗 [亮面, 暗面]，有的带环）；每 `meteorEvery` 秒左右上方两侧划过一颗流星。**视角轻晃**：电脑移动鼠标、手机晃手机（`deviceorientation`，iPhone 第一次点烟花界面时请求权限），视角往那边轻轻偏（`sway`，0 = 不晃）。**两只手张开一高一低**（手势模式，像飞机翅膀；12/4 第三版：握拳会和蓄力搞混，合十时两只手叠在一起摄像头认不出，都换掉了）：两只手都张开保持 0.3 秒（`STEER_HOLD`）、两个手掌连线歪过 12° 开始（`STEER_START`），左手低右手高 = 往左歪、反过来往右歪，最多 `maxRoll`（28°）；太空和烟花层一起歪，倾斜时两只手的蓄力取消、手指滑动不算流星，一只手不张开 / 离开画面就慢慢回正。「减少动态效果」时开得慢、不晃。
- 左下角玩法说明一行一条：fireworks.json 的 `hintKeys / hintTouch / hintGesture` 用 `\n` 分行，每行「：」前是动作（亮）、后是效果（`renderHint`）。
- 左下角面板选「按键 / 手势」，默认按键：
  - 按键：空格随机位置发射；点击在点的位置发射；移动鼠标 = 仙女棒（停 0.3 秒收起）。手机：点一下发射、手指滑动 = 仙女棒。
  - 手势（12/4 起**最多同时认两只手**，每只手各自握拳蓄力 / 张开发射、各有一个准星；比耶 ✌ 保持 0.35 秒 = 圣诞树散开，散开后不自动聚拢，再比一次 ✌ 才聚拢，`index.ts` 的 `toggleTree`；**手指左右一滑 = 粒子流星**（12/4）：0.45 秒内食指横着划过摄像头画面宽度的 28% 以上（握拳时不算），流星从屏幕那一边飞进来、朝手滑的方向斜着划过天空（亮头 + 金白长尾 + 一闪一闪的小星，手滑得越快飞得越快），参数在 `index.ts` 的 `SWIPE_*`，效果在 `engine.ts` 的 `meteor`；调试面板「放一颗流星」/ 控制台 `fireworksDebug.meteor()`）：先弹说明「摄像头只在你的设备上识别手势，不会上传、不会录像」，点「打开摄像头」才请求权限；同时加载 MediaPipe，显示「正在准备手势识别…」。握拳 = 蓄力（掌心位置 = 发光准星，2 秒蓄满，越久越大）→ 张开 = 发射（蓄力越久越大，power 0.6~1.4；**蓄满必出图案烟花**，`fullChargeShape`）；只伸食指 = 仙女棒跟着指尖。右下角小窗（镜像）**默认不显示摄像头画面、看不到脸**，只画手的骨架（21 个点 + 连线，颜色随姿势变）；`showCameraVideo: true` 才显示真实画面（视频元素一直在跑给识别用，只是透明）。手离开画面 0.7 秒取消蓄力。识别每秒最多 `gestureFps`（默认 20）次，姿势连续两次一样才算。
  - 拒绝权限 / 没摄像头 / 模型加载失败 → 自动切回按键并在上方提示。切回按键或离开烟花界面就关摄像头。
- **MediaPipe 文件全在 `public/vendor/mediapipe/`**（`wasm/vision_wasm_internal.js|.wasm` + `hand_landmarker.task`），JS 部分是 npm 包 `@mediapipe/tasks-vision`（打包成单独一块，第一次选手势才下载）。**不要改成从 Google / jsdelivr 加载**（国内连不上）。升级 npm 包后要把 `node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.*` 重新拷过来（版本要一致）。
- 粒子（`engine.ts`）：一张铺满屏幕的透明 WebGL 画布（自己的 three.js 渲染器，屏幕像素坐标），所有粒子在预先分配的数组里，全场上限 `particles.max`（手机 × `mobileFactor`），满了就少放。形状烟花（`shapes.ts`）：图片缩到 220 像素找白色像素，挑 `shapeMin~shapeMax` 个点，粒子从爆点飞过去拼成形状 → 停 `shapeHoldSeconds` 秒 → 慢慢下沉消失。每发 `shapeChance`（40%）是形状，其余是普通球形（颜色从 `palette` 挑 1–2 个）。
- **没人操作时自动放**（`auto`）：停手 `idleSeconds`（1.5）秒后开始。12/4 起 `followMusic: true` = **跟着《星宿》的节拍放**：每帧量音乐有多响（`musicLevel('fireworks')`），比最近一秒平均响 `sensitivity`（1.15）倍 = 鼓点，放一发（鼓点越重越大），两发至少隔 `beatGap`（0.35）秒，安静段落 `maxSeconds`（2.4）秒没鼓点也放一发；用这首歌算过大约每分钟 50 发、九成以上落在鼓点上。量不到音乐时按 `minSeconds~maxSeconds` 秒随机放一发（也按 40% 出图案；有圣诞树时随机位置在树的左右两边和树顶上方，`index.ts` 的 `randomSpot`）。点击、空格、移动鼠标 / 手指、手势握拳 / 指 / 发射都算操作；蓄力、仙女棒、弹窗、黑化剧情时不自动放。
- **生日系列更大更常见**：`shapes` 每行可写 `scale`（大小倍数，默认 1；生日系列 1.3、蛋糕 1.35）、`weight` 调高（生日系列 2~3）；放大后超出屏幕会自动缩小、炸在边上会整体往里挪。还有一个**文字形状**「生日快乐」：`{ "name": "生日快乐", "text": "生日快乐", ... "weight": 5, "scale": 1.6 }`——`text` 代替 `image`，用系统粗体中文字现场画出来再采样（粒子数 × 2.2，实心笔画要多点才清楚）。现在图案烟花里一半多是生日系列。
- 声音（`sfx.ts`）：**只在炸开时有声音**（12/4），升空哨声默认关（`sounds.launchSound: false`，改 true 才响）；`sounds.launch / burst` 有文件就放，空着用代码合成（`playSynth`，同时最多 8 个声音）。合成的炸开声（12/4 改了两次）= 清脆的「啪」一下（只一下的中高频爆点，不要一串噪声噼啪——用户说像电流）+ 不太低的「嘭」+ 一串亮晶晶的高音小铃（`bell()`，五声音阶 `BELL_NOTES`）+ 一点混响（`reverb()`，不发闷）。**拨动粒子没有声音**（12/4 加过「叮」，用户又取消了）。
- **加新形状**：`烟花-名字.png` 放 `_inbox` 说「整理收件箱」（自动转 512 以内灰度 png + 在 fireworks.json 加一行），或自己把 png 放进 `public/assets/fireworks/` 再在 `shapes` 加一行 `{ name, image, colors(1–2 个), weight }`。图片黑底白线或透明底白线。详细说明在 `docs/ASSETS.md`「手势烟花」。
- 黑化剧情进行中（`isStoryActive()`）点击、空格、手势都不响应（剧情开始时也会自动退出聚焦）。
- 调试：`?debug=1` 进烟花界面顶部显示 FPS 和粒子数；调试面板「手势烟花」组：「连发 5 发（看 FPS）」（5 发蓄满力的形状烟花同时炸，顶部多显示「连发中最低 FPS」）、「放一个形状（轮流）」。控制台 `fireworksDebug.shape('黑猫1')` 直接在屏幕中间炸指定形状、`fireworksDebug.salvo()` 连发。不在烟花界面时会先自动推镜头进去。
- 文字在 `public/content/fireworks.json` 的 `ui`。
- **烟花种类**（`engine.ts` 的 `explode`）：double 双层、ring 光环、willow 金柳（拖尾下垂）、glitter 满天星（闪烁）、crossette 分裂（炸开再分四瓣）、heart 爱心、shape 图案；普通发射按 `burstTypes` 权重挑（12/4 用户要求所有烟花都是这些花样，普通球形 peony 权重 0）。`burstSize`（0.7）= 每发烟花的大小倍数，图案也跟着缩。
- **亮闪闪小星**（12/4，`engine.ts` 的 `glint / sparkleAt`）：仙女棒一路撒下一闪一闪的小亮星；拨圣诞树时被拨开的粒子偶尔冒亮星；点一下 / 手势张开发射时，那个位置先闪一小圈（蓄得越久越多）。颜色 `GLINT_COLORS`。
- **圣诞树粒子**（没有按钮，12/4 起一进烟花界面 0.5 秒后自动出现、一直留着；`tree.enabled: false` 关掉；树没了会自动再聚拢）：粒子旋转收拢成 3D 圣诞树（屏幕正中偏下，`engine.ts` 的 `treeBox`）（树叶、金色灯串、彩球、顶上五角星、底下雪），绕竖轴转（`tree.spin`），鼠标 / 手指 / 仙女棒能把粒子拨开，松开弹回去。第一次出现时提示 `ui.treeHint`。参数 `tree`。
- 调试面板还有「圣诞树散开再聚拢」；控制台 `fireworksDebug.tree() / burst('glitter')`。
- 12/4 做过一版跟着《星宿》节奏放的「烟花秀」，用户决定不要，已删掉（以后别再加回来，除非用户再提）。

## 吧台调酒（PRD 4.7，`src/modules/bar`）
- 点吧台台身（右墙物件 `bar`，正式模型 `bar.glb`，只有 `bar_counter` 能点）→ 调酒面板：左边三层胡桃木架子（基酒 / 饮料 / 水果各 6 样），右边一个空杯子。**按住拖进杯子**（鼠标、手指都行；只点不拖会晃一下并提示「按住它，拖进杯子里」；键盘回车 / 空格直接放进去）。酒和饮料：瓶子飞到杯口歪过来倒，杯里一层层满上来；水果掉到杯沿上。每样只能放一个，再拖同类的就换掉；杯子下面每样旁边的 × 拿出来，「倒掉重来」全清。松手那一刻就算放进去了（`choice`，清单和按钮马上更新）；杯子画面（`shown`）的倒酒动画排队慢慢跟上，**动画永远不挡操作**：倒的时候也能拖下一样、点 ×、点「制作完成」（会等最多 3 秒让最后一样倒完再摇）；每段动画超过 8 秒自动跳过，做完一杯 `round` +1，旧动画不再往杯子里画。放到右边整块杯子区（杯子、清单、按钮）都算放进杯子。声音文件查不到最多等 1.5 秒就用合成声，摇酒不等声音。三样齐了点「制作完成」→ 摇酒壶摇 `shake.seconds`（默认 1.5 秒；场景里台面上的 `shaker` 也同步提起来摇，`shakeSceneShaker`，调试面板「摇一下摇酒壶（场景里）」可单独试）→ 收藏卡（图、酒名、介绍），杯子同时倒空。命中配方就解锁进「菜单」；都不命中是「普通的一杯」（`plain`），不进菜单。菜单格子数 = 配方条数（现在 11 款，12/4 取消了马特、黑猫朔；216 种组合全部对应角色，「普通的一杯」只是保底），没解锁是问号卡，右上角「已收集 x / 11」；隐藏款（`hidden: true`，现在是奶娃朔）解锁后带闪光。
- 文件：`index.ts` 界面和拖动、`items.ts` 代码画的酒瓶 / 饮料 / 水果、`recipes.ts` 配方判定（纯计算，测试也用它）、`save.ts` 存档、`glass.ts` 代码画的占位酒杯 / 问号卡、`sfx.ts` 摇酒、倒酒、水果的声音、`bar.css`。拖动时跟着手指的那个挂在 `document.body` 上（`.bar-ghost`），关吧台时清掉。
- **配方 / 文案全在 `public/content/drinks.json`**：`options` 三排东西（name / color / shape 代码画成什么样 / image 替换图）；`recipes` 有序数组，**从上到下第一个命中的就是结果**，每条 `id`（存档用，别改）/ `name` / `base` / `mixer` / `fruit`（写选项名、几选一 `["可乐", "牛奶"]`、`"任意"`，或 `{"not": [...]}` = 除了这些都行）/ `image` / `color` / `description` / `hidden`；`ui` 界面文字；`shake`（seconds / sound / volume）；`locked` 问号卡图。
- 图片：酒的图是 `assets/drinks/<id>.webp`（12/4 已放正式图：收件箱里透明底 3:4 竖版 png，转成高 800 的 webp；「xx 2.png」的 2 只是和角色图区分），`locked.png`、`plain.png` 放进去就自动用，没有就代码画（酒的颜色用配方的 `color`，杯沿水果按配方的水果）。架子上的东西放 `assets/drinks/items/<中文名>.png`。声音 `shake.mp3`（摇酒）/ `pour.mp3`（倒）/ `plop.mp3`（水果）在就放文件，不在就代码合成（走 `sound.ts` 的 `playSynth`）。
- **改完配方运行 `npm run test:drinks`**：216 种组合全跑一遍，列出每款酒几种组合和概率、「普通的一杯」几种（用户要求每种组合都对应一个角色，有「普通的一杯」测试就报错）、调不出来的酒及原因（只报告，不改配方），外加 4 组指定验证。试别的配方文件：`npm run test:drinks -- 路径.json`。
- 存档：全站存档的 `bar.unlocked`（解锁过的 id 列表），刷新还在；「重新开始」或 `?reset=1` 清空。调试：`?debug=1` 右下角面板「吧台调酒」组有「解锁全部酒」「清空酒单」。
- 面板打开时 Esc 先关上面的收藏卡 / 菜单，再按一次才退出吧台。手机（宽 ≤ 640）架子在上、杯子在下（杯子左、按钮右），不用滚动；架子上的东西 `touch-action: none`，拖的时候页面不会跟着滚。

## 保险柜（PRD 4.6，`src/modules/cat`）
- 点保险柜 → 镜头推近 → 银色拉丝金属密码盘（`keypad.ts`：0–9 + 删除 + 确认，最多 4 位，每按一下「嗒」；电脑键盘数字 / 退格 / 回车也行）。
- 输对（`safe.json` 的 `code`，默认 1211）：指示灯亮绿 +「叮咚」→ 把手 `handle` 转一圈 → 柜门 `door` 绕铰链慢慢开约 100° + 开门声 → 柜内一盏小暖光亮起（`safe3d.ts`，`OPEN_DEG / OPEN_TIME / INNER_LIGHT`）。点柜内的 `certificate` → 全屏证书大图（滚轮 / 双指 / 双击 / 右下角 + − 缩放，放大后可拖；× / 空白处 / Esc 关闭，回到保险柜前）。
- 输错：密码盘左右抖 + 指示灯闪红 +「嘟嘟」，清空重来；门上的 3D 小密码盘 `keypad` 也闪红。连续错 `hintAfter`（默认 3）次，下面出现 `hint`（默认「提示：一个特别的日子」）。
- 部件名按正式模型：`door`（轴心在铰链边）、`handle`、`keypad`、`certificate`。模型里有 `door` 就全用模型的部件，没有就代码拼同名占位。模型门的开向不对时改 `safe3d.ts` 的 `DIR`（1 / −1）。
- 打开过就记在全站存档的 `safe.opened`（刷新还在），以后点保险柜直接开门；「重新开始」或 `?reset=1` 清除。黑化剧情进行中（`isStoryActive()`）保险柜不能点（`setHidden('safe')`），正推近着会自动退出。调试面板「保险柜」组：「重置保险柜」。
- 文案 / 密码 / 证书 / 音效在 `public/content/safe.json`（`sounds` 的 click / ok / wrong / open / purr，空着用代码合成）。证书图 `public/assets/safe/certificate.jpg`（≤ 500 KB）。

## 照片墙（PRD 4.6，`src/modules/photowall`；12/5 改成 Blender 脚本生成）
- **模型由脚本生成，不再用 Codex 做的**：`tools/build_photowall.py` 读 photos.json，在 Blender 集合「照片墙-新」里生成整面墙（根物体「照片墙」），存在 `~/Documents/ChatGPT/shuo's planet/全屋-照片墙新.blend`（从 `右墙-红色电话.blend` 复制；旧照片墙改名「旧-照片墙」隐藏）。Blender MCP 连不上时用后台模式 `Blender -b <文件> --python tools/build_photowall.py -- --save <文件> --render <文件夹>`（`--render` 出全景 / 正面 / 近景审核图，渲染时临时贴照片）。导出：`tools/export_glb.py -- --only 照片墙 --out <文件夹>`，再用 `scripts/lib/compress-model.mjs` 压成 `public/assets/models/photowall.glb`。详细见 `docs/SCENE_SPEC.md` 4.6。
- 结构：麻绳 `rope_XX`（两头钉子 `nail_XXa/b`）贴着弧形墙下垂；每张照片一个槽位 `photo_slot_XX`（XX = photos.json 顺序，原点在木夹处）下面 `clip_XX` 木夹 / `frame_XX` 白色细边 / `photo_XX` 照片面（占位材质）/ `glow_XX` 外圈；挂饰 `charms` 下面 `charm_XX`（星星 / 月亮 / 小星球 / 爱心，原点在挂点）。相框按每张照片的 `aspect` 做，照片不拉伸不裁切。**glb 导出后 Blender 的本地 Z（朝房间里）变成 Y**，`wall3d.ts` 的 `faceAxis` 自动认，别写死 Z。
- 排版参数在 photos.json 的 `wall`（left / right / top / bottom、`perRope` [最少, 最多]、`photoSize` 长边、`tiltDeg`、`sag`、`seed`），挂饰在 `charms.kinds`。现在 37 张：5 根绳子 [8,8,7,7,7]、长边约 14 厘米、19 个挂饰；最低相框 1.14 米，不挡保险柜（顶 0.9 米）。用户定了每根 6–8 张；改成 10 张一根 = 4 根绳子、照片约 19 厘米。
- **不推镜头**：物件 `photo-wall` 标了 `ownPointer`，在后视角里直接玩，全在 `index.ts`：
  - 悬停相框：屏幕下方字幕「剧名 · 日期 · 城市剧场」，有备注再一行小字；相框以挂夹为轴晃一下。**手机：长按 0.4 秒出字幕**（松手 3.5 秒后淡出），长按后手指接着挪 = 拖；轻点 = 点亮。
  - 点相框：点亮 / 取消（`glow_XX` 外圈自发光 + 外面一圈代码画的渐隐柔光 `frameHalo`，贴在相框正面前一点、中间空着不盖照片；白边和照片不变；很轻的「叮」）。
  - 拖相框（电脑按住拖）到另一个相框上 → **整个相框（连夹子、发光）**飞到对方的夹子位置（相框跟着照片走，比例永远对）。按着相框时暂停转视角；拖动不算点击。没有模型时的代码占位还是「相框不动、换照片」。
  - **点一下像推了一下挂在绳子上的东西**（12/6）：相框从点的那一边被推着荡起来（`wall3d.ts` 的 `swing`，最大约 5°，约 1.2 次 / 秒，两三秒慢慢停，`SPRING / DAMP / KICK_CLICK`），同一根绳子上左右 0.5 米内的相框和挂饰被绳子带着轻轻晃（`ripple`，`RIPPLE`）。挂饰也能点（离挂饰 18 像素内算点中，`charmAt`，鼠标在上面变小手），点了荡约 12°（`CHARM_CLICK`）。
  - 挂饰一直轻轻摆，鼠标 / 手指划过（70 像素内）被拨一下（`wall3d.ts` 的 `brush`）；点亮越多越亮，全部点亮时星星周围一圈微光。照片墙右下角小字「已点亮 x / 总数」（`counter`）；成就「线下达人」照旧由 `reportPhotowall` 报数。
  - **懒加载**：一进飞船只读 `thumbs/` 小图（48 像素，显示出来是模糊的），第一次转到后墙才读高清图（同时最多 4 张，`loadFull`）。
- 存档：全站存档的 `photowall`（`lit` 点亮、`order` 每个位置挂哪张，按图片路径记）。12/5 照片改名（`260912.webp` → `23-260912.webp`），`photos.ts` 的 `migrateLit` 按六位日期把旧点亮记录换成新名字。`layout` 和 `index.ts` 的 `LAYOUT` 不一样时 order 清掉一次——**重新生成照片墙模型后把 `LAYOUT` 改个新名字**（现在 `photowall.glb@2026-12-05-blender`）。调试面板「照片墙」组：「近看照片墙 / 还原」（只放大照片墙那一块，悬停点亮照常能用，截近景用）「照片顺序复原」「全部取消点亮」「全部点亮」。
- **加 / 换照片**：照片放 `_inbox/照片墙/`（文件名开头六位日期），同一文件夹的 `照片清单.txt` 每行 `编号|剧名|日期|城市剧场|备注`（行的先后 = 墙上顺序）→ `npm run photos`（`scripts/photos.mjs`；「整理收件箱」也会调它）：压成 `assets/photos/NN-编号.webp`（长边 1200、≤ 300 KB）+ `thumbs/` 小图，重写 photos.json（`image / thumb / show / date / venue / note / aspect`，`wall`、`charms` 等设置保留），并列出「清单有图没有 / 有图清单没有」。**照片数量或顺序变了 → 重新跑 `build_photowall.py`、导出、改 `LAYOUT`**；只改文字不用。12/5 的清单是按文件名起的草稿，城市剧场和备注还空着，等用户补。

## 整理收件箱（用户说“整理收件箱”时）
用户把素材放在 `_inbox/`（不进仓库）。整理步骤：
1. 先运行 `npm run inbox`，它会自动处理这几种有固定规则的文件，并打印每个文件处理前后的大小：
   - `数字-专辑名.jpg/png` + `数字-专辑名.mp3` → 专辑封面（512×512 webp）和音频（128kbps mp3），写进 `albums.json`
   - `背景音乐.mp3` → `assets/audio/bgm.mp3`（128kbps），写进 `audio.json`
   - `模型-物件名.glb` → 按 `objects.ts` 里的中文 `name` 找到 id，压缩（meshopt + webp 贴图）后放到 `assets/models/<id>.glb`
   - `烟花-名字.png`（可以在 `_inbox/烟花/` 文件夹里）→ 烟花形状（512 以内灰度 png，`assets/fireworks/名字.png`），fireworks.json 没有就加一行（颜色默认白色，要手动改）
   - `照片清单.txt` 所在的文件夹（现在是 `_inbox/照片墙/`）→ 交给 `npm run photos`：照片墙照片按清单顺序压成 `assets/photos/NN-编号.webp`（长边 1200、≤ 300 KB）+ 模糊小图，重写 `photos.json`；没有清单就不动照片墙（见上面「照片墙」）
2. 脚本最后列出的“没有自动规则”的文件，按文件名判断用途手动处理（转格式、压缩、改对应 JSON），已经处理过的跳过。
3. **每次整理完都要更新 `docs/ASSETS.md`**（可替换素材清单）：`npm run inbox` 会自动更新；手动处理过文件或改过 JSON 后，再运行一次 `npm run assets:doc`。这个文件是生成的，不要手改；要改表的内容就改 `scripts/assets-doc.mjs`。
4. 告诉用户每个文件转换前后的大小，以及 ASSETS.md 里状态有变化的条目。

## 和用户沟通
- **用户是编程新手，所有解释都用中文大白话**，少用术语；必须用术语时顺带解释一句。
- 告诉用户怎么看效果时，给出具体要点的按钮、要看的地方。
