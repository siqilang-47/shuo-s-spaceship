/**
 * 生成 docs/ASSETS.md：一张表列出网站里所有可以替换的东西。
 *
 * 用法（在项目根目录）：  npm run assets:doc
 * （npm run inbox 整理完收件箱也会自动运行它）
 *
 * 表里的“状态”是按文件在不在 public/ 里判断的：在 = 正式，不在 = 占位（网站用代替品显示）。
 * 有些文件虽然在，但其实是临时代替品，把它的路径写进下面的 STAND_INS，状态就会显示「占位（临时文件）」。
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { closeTs, loadTs } from './lib/load-ts.mjs';

/** 虽然文件存在、但只是临时代替品的素材（路径写法和 JSON 里一样） */
const STAND_INS = [];

/**
 * JSON 里每种素材叫什么、建议用什么格式。键是“文件名.字段”，列表写 []。
 * 名字里的 {title} {name} {show} 会换成那一项自己的字段，{n} 是第几个。
 */
const CONTENT_INFO = {
  'computer.video.src': ['电脑「影视」视频', 'mp4（H.264），720p，10–20 秒'],
  'computer.video.poster': ['视频还没播放时的封面', 'jpg，1280×720'],
  'computer.desktop.wallpaper': ['电脑桌面壁纸（飞船里的屏幕也贴它，两边都按比例铺满、居中裁掉多的）', 'jpg / webp，16:9，1280×720 左右'],
  'fireworks.shapes[].image': ['烟花形状「{name}」', 'png，黑底白线或透明底白线，512×512 以内'],
  'fireworks.sounds.launch': ['烟花升空的哨声（留空 = 代码合成）', 'mp3，1 秒左右'],
  'fireworks.sounds.burst': ['烟花炸开的声音（留空 = 代码合成）', 'mp3，2 秒左右'],
  'albums.albums[].cover': ['专辑封面「{title}」', 'jpg / png → 自动转 webp，正方形 512×512'],
  'albums.albums[].audio': ['专辑音频「{title}」', 'mp3，128kbps'],
  'frog.voices[]': ['小蛙店长语音 {n}（点电视墙随机放一条）', 'mp3，128kbps，几秒钟'],
  'frog.sprite': ['小蛙精灵图（电视墙屏幕里的像素小蛙：正常、眨眼、跳 三帧横排）', 'png，黑底，帧之间隔黑边；像素块清楚的图最好'],
  'photos.photos[].image': ['照片墙「{show}」{date}', 'jpg / heic → npm run photos 自动转 webp，长边 1200、每张 ≤ 300 KB（另有 thumbs/ 模糊小图）'],
  'photos.sounds.ding': ['照片墙点亮时的「叮」（留空 = 代码合成）', 'mp3，很短、很轻'],
  'desk.calendar.desk': ['台历远看图（桌上那本）', 'png 透明底，宽 600 左右'],
  'desk.calendar.image': ['台历大图（点开后涂鸦）', 'webp / png，长边 1600 左右'],
  'desk.manuscript.pages[]': ['双城之战手稿 第 {n} 张', 'webp / jpg，长边 1600 左右'],
  'desk.stickers[]': ['台历涂鸦贴纸 {n}', 'png 透明底，256×256 左右'],
  'desk.magazineCover': ['少年新知杂志封面', 'webp / jpg，600×600 左右'],
  'safe.certificate': ['保险柜里的捐赠证书（柜内证书面也贴它，点开全屏可缩放）', 'jpg，≤ 500 KB，竖版'],
  'safe.sounds.purr': ['摸黑猫时的呼噜声（留空 = 代码生成）', 'mp3，1–2 秒'],
  'safe.sounds.click': ['密码盘按键的「嗒」声（留空 = 代码生成）', 'mp3，很短'],
  'safe.sounds.ok': ['保险柜密码对了的「叮咚」（留空 = 代码合成）', 'mp3，1 秒以内'],
  'safe.sounds.wrong': ['保险柜密码错了的「嘟嘟」（留空 = 代码合成）', 'mp3，半秒以内'],
  'safe.sounds.open': ['保险柜开门声（留空 = 代码合成的「咔——吱」）', 'mp3，2 秒左右'],
  'drinks.recipes[].image': ['酒「{name}」的图（不放就用代码画的酒杯）', '透明底竖版 3:4 → 转成 webp，高 800'],
  'drinks.locked': ['调酒菜单：没解锁的问号卡（不放就用代码画的问号）', 'png，正方形 512×512'],
  'drinks.plain.image': ['调酒：「普通的一杯」的图（不放就按选的三样配色画一杯）', 'png 透明底，512×512'],
  'drinks.options.base[].image': ['调酒架子上的基酒「{name}」（不放就用代码画的酒瓶）', 'png 透明底，竖版 320×400，瓶底贴着图片下边'],
  'drinks.options.mixer[].image': ['调酒架子上的饮料「{name}」（不放就用代码画的）', 'png 透明底，竖版 320×400，底部贴着图片下边'],
  'drinks.options.fruit[].image': ['调酒架子上的水果「{name}」（不放就用代码画的）', 'png 透明底，竖版 320×400，水果放在下半部分'],
  'drinks.sounds.pour': ['调酒：倒进杯子的「咕嘟」声（不放就用代码合成）', 'mp3，128kbps，0.7 秒左右'],
  'drinks.sounds.plop': ['调酒：水果放进杯子的「扑通」声（不放就用代码合成）', 'mp3，128kbps，0.3 秒以内'],
  'drinks.shake.sound': ['调酒：摇酒壶的声音（不放就用代码合成的冰块声）', 'mp3，128kbps，1.5 秒左右'],
  'room.textures.floor.image': ['飞船贴图：地板', 'webp，可平铺，2048 以内'],
  'room.textures.wallUpper.image': ['飞船贴图：上半墙（深蓝丝绒）', 'webp，可平铺，2048 以内'],
  'room.textures.wallLower.image': ['飞船贴图：下半墙（白色护墙板）', 'webp，可平铺，2048 以内'],
  'room.textures.ceiling.image': ['飞船贴图：天花板', 'webp，可平铺，2048 以内'],
  'room.textures.walnut.image': ['飞船贴图：胡桃木（家具）', 'webp，可平铺，2048 以内'],
  'room.textures.metal.image': ['飞船贴图：拉丝银（金属）', 'webp，可平铺，2048 以内'],
  'audio.bgm.src': ['背景音乐（登船后循环播放）', 'mp3，128kbps，能首尾相接循环'],
  'letter.fonts[].file': ['结局信字体「{name}」（{family}）', 'woff2，由 npm run fonts:letter 按信里用到的字自动裁剪生成，不用手放'],
  'story.phoneAudio': ['黑化剧情解法 2：红色电话里的《声入人心》自我介绍（只放声音）', 'mp3，128kbps'],
  'story.sfx.alarm': ['黑化剧情：警报音（空着就用代码合成的警笛）', 'mp3，128kbps，4 秒左右'],
  'story.sfx.ring': ['黑化剧情：电话铃声（空着就用代码合成的铃声）', 'mp3，128kbps，2 秒左右一声'],
  'easter.porthole.image': ['舷窗彩蛋：传送门漩涡图（放了就用它代替代码画的漩涡，会慢慢转）', 'png，正方形 1024×1024，圆形画面放正中，四周黑色或透明'],
  'easter.porthole.video': ['舷窗彩蛋：传送门漩涡视频（放了就优先用它，静音循环）', 'mp4（H.264），正方形 720×720，几秒钟能首尾相接'],
  'mailbox.sound': ['点左墙信箱时的纸张「沙沙」声（不放就用代码合成的沙沙声）', 'mp3，很短（半秒左右）、很轻'],
  'letters.letters[].pages[]': ['信箱来信：{from} 的信 第 {n} 页', 'webp，深海军蓝底 + 米白信纸，长边 1600、≤ 400 KB'],
  'phone.clips[].src': ['红色电话：平时点电话随机放的第 {n} 段', 'mp3，128kbps，几秒到十几秒'],
  'game.levels[].bgm.src': ['小游戏「{character}」这一关的背景音乐（进关卡循环）', 'mp3，128kbps，≤ 3 MB，能首尾相接循环'],
  'easter.porthole.sound': ['舷窗彩蛋：传送音效（不放就用代码合成的「嗡——」）', 'mp3，128kbps，2 秒左右'],
  'decor.items[].image': ['装饰「{name}」的图片', 'webp，长边 1600、≤ 400 KB；海报是抠好的透明底 webp；换了要跑 npm run decor:models'],
  'decor.items[].model': ['装饰「{name}」的模型（npm run decor:models 自动生成，不用手放）', 'glb'],
  'decor.items[].base': ['毛毡板「{name}」的软木底图（npm run decor:models 自动生成，不用手放）', 'webp'],
  'achievements.finale.qrcode': ['成就信里的反馈二维码（感谢名单上面那一块）', 'png，原图尺寸直接放、不要压缩不要缩小（现在 555×546）；留空 = 不显示这一块'],
  'story.cutscene.video': ['黑化剧情解法 1：过场动画（空着就用代码画的像素过场）', 'mp4（H.264）或 gif，15–20 秒'],
};

/** 有自动整理规则的素材：收件箱里该叫什么名字 */
const INBOX_HINT = {
  fireworks:
    '**加一个新的烟花形状**（两种办法任选）：\n' +
    '1. 图片命名成 `烟花-名字.png`（比如 `烟花-星星.png`）放进 `_inbox`（或 `_inbox/烟花/` 文件夹），说「整理收件箱」：自动缩到 512 以内的灰度 png 放进 `public/assets/fireworks/名字.png`，并在 fireworks.json 的 `shapes` 最后加一行（颜色默认白色，记得改）。\n' +
    '2. 自己把 png 放进 `public/assets/fireworks/`，在 `public/content/fireworks.json` 的 `shapes` 里加一行：`{ "name": "星星", "image": "assets/fireworks/星星.png", "colors": ["#ffd27a", "#ffffff"], "weight": 1 }`。\n\n' +
    '**图片要求**：黑底白线（或透明底白线），白色的地方就是烟花粒子拼出来的线条；线条粗一点、形状简单一点更好认。正方形最好，512×512 左右就够。\n\n' +
    '**每一行的意思**：`colors` 1–2 个颜色（两个时上半偏第一个、下半偏第二个）；`weight` 权重，越大越常出现（0 = 不出现）；`scale` 大小倍数（不写 = 1，生日系列现在是 1.3）。' +
    '**文字烟花**：不用图片，写 `"text": "生日快乐"` 代替 `image` 就会用这几个字拼烟花（字别太多，4–6 个字最清楚）。' +
    '**没人操作时自动放**：`auto`（`idleSeconds` 停手几秒后开始、每隔 `minSeconds`~`maxSeconds` 秒一发，`enabled: false` 关掉）。' +
    '**摄像头小窗**：默认只画手的骨架、不显示画面（看不到脸），`showCameraVideo: true` 才显示画面。`fullChargeShape`：手势蓄满力一定出图案。' +
    '\n\n'+
    '**烟花种类**：`burstTypes` 普通烟花里各种类的权重（double 双层、ring 光环、willow 金柳、glitter 满天星、crossette 分裂、heart 爱心；peony 普通球形现在是 0 = 不出现）。`burstSize` 每发烟花的大小倍数（现在 0.7，图案也跟着变）。' +
    '**圣诞树**（一进烟花界面自动出现、一直留着；`tree.enabled: false` 关掉）：`tree.count` 粒子数、`spin` 转速、`colors` 树叶 / 灯串 / 彩球 / 星星 / 雪的颜色；移动鼠标或手指能把粒子拨开。' +
    '其他参数：`shapeChance` 每发是形状烟花的概率（0.4 = 40%）；`palette` 普通球形烟花的颜色；`particles` 粒子数（`shapeMin`~`shapeMax` 一个形状用多少粒子、蓄力越久越多；`max` 全场上限，手机 × `mobileFactor`）；`shapeHoldSeconds` 形状停留几秒；`gestureFps` 手势识别每秒最多几次；`sounds` 升空 / 爆炸声（留空 = 代码合成）；`ui` 界面上的字。',
  photos:
    '**加 / 换照片（四步）**：\n\n' +
    '1. 照片放进 `_inbox/照片墙/`（jpg / png / heic 都行），文件名开头是六位日期，比如 `260912上海南墙.jpg`。\n' +
    '2. 在同一个文件夹的 `照片清单.txt` 里加一行：`编号|剧名|日期|城市剧场|备注`（编号 = 文件名开头的六位数字，备注可以空，比如 `260912|南墙|2026-09-12|上海·美琪大戏院|首演`）。**行的先后 = 照片墙上从左上到右下的顺序。**\n' +
    '3. 运行 `npm run photos`（或说「整理收件箱」）：照片压成 `assets/photos/NN-编号.webp`（长边 1200、≤ 300 KB）+ `thumbs/` 模糊小图，重写 photos.json（宽高比自动读出来）。清单里有但找不到图的、有图但清单里没有的，会列出来。\n' +
    '4. **照片数量或顺序变了就要重新生成照片墙模型**：用 Blender 跑 `tools/build_photowall.py` → `tools/export_glb.py` 导出 → 压缩成 `photowall.glb`（命令见 docs/SCENE_SPEC.md 4.6），再把 `src/modules/photowall/index.ts` 的 `LAYOUT` 改个新名字（老玩家拖过的顺序清掉一次，点亮的保留）。只改剧名 / 城市剧场 / 备注不用重新生成，直接改清单再 `npm run photos`。\n\n' +
    '**排版和挂饰**：photos.json 的 `wall`（范围、每根绳子几张 `perRope`、照片长边 `photoSize`、歪几度 `tiltDeg`、下垂 `sag`）和 `charms.kinds`（星星 / 月亮 / 小星球 / 爱心各几个），改完重新生成模型。',
  decor:
    '**换装饰的图**（画架、左墙七个相框、右墙海报、两块毛毡板）：新图压到长边 1600、≤ 400 KB 的 webp，**同名覆盖** `public/assets/decor/` 里对应的文件（或改 `public/content/decor.json` 里那一项的 `image`），然后运行 `npm run decor:models`：在后台调 Blender 按新图的比例重新生成边框 / 画布 / 纸张模型，压缩好放进 `public/assets/models/`，路径自动写回 decor.json。不跑也不会坏，只是比例不一样时会裁掉一点边。\n\n' +
    '**挪位置**：改 decor.json 每项的 `x`（沿墙左右，米，面对那面墙往右为正）/ `y`（高低）/ `tilt`（歪几度），刷新就生效，不用重新生成模型。改 `width`（大小）/ `style`（walnut 胡桃木、silver 银框、wood 浅色木）/ `mat`（白卡纸宽）/ `mount`（海报：none 直接贴墙、clips 银夹子、frame 细银框）后要跑 `npm run decor:models`。\n\n' +
    '**海报**：要先把纸从背景里抠出来（透明底），撕边形状就是图片的透明边；`pins` 是纸贴墙（或夹子）的几个点在图里的位置（0~1，从左上量）。\n\n' +
    '**毛毡板 1 的拍立得**：换图后要在 `pieces` 里重新写每张纸片的四个角（左上、右上、右下、左下）和图钉位置（像素，按 `pixelSize` 量），`corkSample` 是一块干净软木的范围；跑 `npm run decor:models` 会把纸片原来的位置补成软木做底图。\n\n' +
    '**点击**：点装饰镜头微微推近（`zoomDistance` = 停在离画多远，米）；`zoom: false` 只陈列不能点（总开关或每一项都能写）。毛毡板上的纸片点一下绕图钉晃。',
  safe: '**换证书**：把新图放到下面 `certificate` 的路径（同名覆盖，jpg 压到 500 KB 以内），或改 `public/content/safe.json`。密码 `code`、输错 3 次后的提示 `hint` 也在那里。\n\n' +
    '**改密码**：改 `public/content/safe.json` 的 `code`（默认 `1211`，4 位数字），提示文字跟着改 `hint`；连续错几次出提示改 `hintAfter`。已经打开过保险柜的设备会直接开门，想重新体验点右上角「重新开始」或网址加 `?reset=1`。\n\n' +
    '**证书的位置**：正式模型 `safe.glb` 里柜内立着的 `certificate` 那一面贴这张图（竖版，A4 比例 210:297 最合适）；开门后点它看全屏大图。',
  albums:
    '收件箱文件名：封面 `数字-专辑名.jpg`、音频 `数字-专辑名.mp3`（数字是排第几，比如 `13-新专辑.jpg`），会自动转好格式并写进 albums.json。\n\n' +
    '**专辑柜上的 12 张封面**：专辑柜模型里的 `album_01_cover`…`album_12_cover` 依次贴 albums.json **前 12 张**专辑的封面。换封面 = 换下面对应的封面文件（或者改 `cover` 路径）；想换柜子上的顺序，就调整 albums.json 里专辑的先后。',
  easter:
    '左墙舷窗的隐藏彩蛋：点一下变成绿色漩涡传送门。下面三个文件放进 `public/assets/easter/`（文件名一字不差）就会自动用上，不放就用代码画的漩涡和合成的音效；' +
    '持续时间、颜色、光晕和绿光亮度改 `public/content/easter.json`。',
  frog: '**换小蛙图**：把新的精灵图放到下面 `sprite` 的路径（同名覆盖），或者改 `public/content/frog.json` 的 `sprite`。图是三帧横排（正常、眨眼、跳），黑底；电视墙 7 块屏幕（模型里的 `screen_01`…`screen_07`）都会自动用它。',
  drinks:
    '右墙吧台的调酒小游戏。下面的文件放进 `public/assets/drinks/`（文件名一字不差；酒是 `<id>.png`，架子上的东西在 `items/` 里按中文名）就会自动用上，不放就用代码画的占位。' +
    '酒名、介绍、配方、选项改 `public/content/drinks.json`；改完配方运行 `npm run test:drinks` 看 216 种组合各调出什么。',
  achievements:
    '**十个成就全解锁后自动弹的信**（右上角四角星按钮里也能「再看一遍那封信」）。\n\n' +
    '**换二维码**：新的二维码图片**原样**放到 `public/assets/achievements/feedback-qr.png`（同名覆盖；不要压缩、不要缩小，不然手机扫不出来；jpg 可以用 `sips -s format png 原图.jpg --out public/assets/achievements/feedback-qr.png` 转成 png，尺寸不变）。想换文件名就改 `public/content/achievements.json` 的 `finale.qrcode`；留空 = 信里不显示二维码。网页上显示成 200×200 的白底小卡片。\n\n' +
    '**改信的内容**：改 `public/content/achievements.json` 的 `finale.lines`，从上到下一段一条：`text` 文字 + `style`（`to` 开头称呼 / 不写 = 正文 / `qrcode` 二维码放在这一行，text 留空 / `from` 落款 / `thanks` 致谢小字）。二维码那一行挪到哪，二维码就出现在哪。' +
    '`seconds` 整封信升上来用几秒，`delaySeconds` 十个全亮后过几秒弹，`confirmTitle / confirmMessage` 是信末「重新开始新的旅程」的确认框文字。成就名字改 `list` 里的 `name`（`id` 别改）。不用跑任何脚本，刷新就生效。\n\n' +
    '**测试**：网址加 `?debug=1`，右下角调试面板「成就」组：「一键完成全部成就」（几秒后自动弹信）/「直接打开成就信」。',
  audio: '收件箱文件名：`背景音乐.mp3`，会自动转成 128kbps 放到下面的路径。',
  letter:
    '**改信的文字**：改 `public/content/letter.json` 的 `lines`，每一行一条：`role` 角色（只给代码看，信上不显示）、`font` 字体（填下面字体表里的 name，结尾的「生日快乐」填 `全部`）、`text`、`style` 出场方式（title / normal / normal-fast / ancient / rush / angry / strike / finale）、`speed` 每个字隔几毫秒；`pause` 是每行写完停多久。' +
    '改完运行 `npm run fonts:letter` 重新裁字体（不然新加的字会用系统楷体显示）。\n\n' +
    '**换字体**：在 `fonts` 里改那个字体的 `family`（字体名）和 `source`（原始字体的下载地址，或者放在 `_fonts/` 里的文件路径），再运行 `npm run fonts:letter`。要用免费可商用（OFL）的字体。玩家祝福用 `common: true` 的字体（收 6763 个常用字，打开输入框时才下载）。',
};

/** 素材在不在 */
function status(path) {
  if (!path) return '占位（还没填）';
  const file = `public/${path}`;
  if (!existsSync(file) || !statSync(file).isFile()) return '占位（文件还没放）';
  if (STAND_INS.includes(path)) return '占位（临时文件）';
  return '正式';
}

const cell = (s) => String(s).replace(/\|/g, '\\|');
const row = (cols) => `| ${cols.map(cell).join(' | ')} |`;

/** 把 JSON 里所有“素材路径”找出来（按 schema 里标成 asset 的字段） */
function walk(value, rule, key, ctx, out) {
  if (rule === 'asset' || rule === 'optionalAsset') {
    if (typeof value === 'string') out.push({ key, path: value, ctx });
    return;
  }
  if (typeof rule !== 'object' || rule === null) return;
  if ('list' in rule) {
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, rule.list, `${key}[]`, { item: v, n: i + 1, parent: ctx }, out));
    return;
  }
  if ('fields' in rule) {
    if (typeof value !== 'object' || value === null) return;
    for (const [rawKey, sub] of Object.entries(rule.fields)) {
      const k = rawKey.replace(/\?$/, '');
      if (k in value) walk(value[k], sub, `${key}.${k}`, ctx, out);
    }
  }
}

function fill(template, ctx) {
  return template.replace(/\{(\w+)\}/g, (_, k) => {
    if (k === 'n') return ctx?.n ?? '';
    // 自己没有这个字段就往上一层找（比如信的每一页用这封信的 from）
    for (let c = ctx; c; c = c.parent) {
      const v = c.item?.[k];
      if (typeof v === 'string') return v;
    }
    return '';
  });
}

export async function writeAssetsDoc() {
  const { OBJECTS, ROOM_SHELL } = await loadTs('/src/scene/objects.ts');
  const { CONTENT_FILES } = await loadTs('/src/content/schema.ts');
  await closeTs();

  const lines = [];
  lines.push('# 可替换素材清单');
  lines.push('');
  lines.push('> 这个文件由 `npm run assets:doc` 自动生成（`npm run inbox` 整理收件箱后也会自动更新），**不要手动改**。');
  lines.push('> 状态：**正式** = 文件已经放好；**占位** = 还没有，网站暂时用代替品（几何体、纯色、提示文字）显示。');
  lines.push('> 换素材最省事的办法：把文件按下面「收件箱文件名」放进 `_inbox/`，让 AI 助手整理收件箱。');
  lines.push('');

  // ---------------------------------------------------------- 模型
  const models = [ROOM_SHELL, ...OBJECTS].map((o) => ({ o, path: o.model }));
  const done = models.filter((m) => status(m.path) === '正式').length;
  lines.push(`## 一、3D 模型（${done} / ${models.length} 已换成正式模型）`);
  lines.push('');
  lines.push('收件箱文件名：`模型-物件名.glb`（比如 `模型-黑猫水杯.glb`），会自动压缩后放到下面的路径。');
  lines.push('格式：glb（或 gltf），每个不超过 5 MB；正面朝 +Z（Blender 里是朝 -Y），单位米。');
  lines.push('大小和位置会自动对齐到占位几何体；还不对的话改 `src/scene/objects.ts` 里这个物件的 scale / offset / rotation。');
  lines.push('房间壳（`模型-房间.glb`）不缩放、原点放在地板中心；部件命名和尺寸见 `docs/SCENE_SPEC.md`。');
  lines.push('左墙（电视墙、专辑柜、唱片机、信箱、舷窗、左墙装饰）和黑猫是从 Blender 文件按集合导出来的，**不缩放、按 Blender 里的位置原样摆**（`objects.ts` 的 `blender` 字段）；换模型时同名覆盖下面的文件就行，导出方法见 `docs/SCENE_SPEC.md` 4.3。');
  lines.push('');
  lines.push(row(['物件', 'id', '文件路径', '能点吗', '状态']));
  lines.push(row(['---', '---', '---', '---', '---']));
  for (const { o, path } of models) {
    const kind = o === ROOM_SHELL ? '房间壳' : o.clickable ? '能' : '装饰';
    lines.push(row([o.name, `\`${o.id}\``, `\`public/${path}\``, kind, status(path)]));
  }
  lines.push('');

  // ---------------------------------------------------------- 内容 JSON 里的素材
  const content = {};
  for (const name of Object.keys(CONTENT_FILES)) {
    const file = `public/content/${name}.json`;
    try {
      content[name] = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      content[name] = null;
    }
  }

  // 远看图：objects.ts 里 picture 指向的素材
  const pictures = [];
  for (const o of OBJECTS) {
    for (const piece of [o, ...(o.parts ?? [])]) {
      if (!piece.picture) continue;
      const [file, ...keys] = piece.picture.split('.');
      let v = content[file];
      for (const k of keys) v = v?.[k];
      pictures.push({ o, ref: piece.picture, path: typeof v === 'string' ? v : '' });
    }
  }
  lines.push('## 二、物件表面贴的远看图');
  lines.push('');
  lines.push('这些图直接贴在飞船里的物件上。路径写在右边那个 JSON 字段里，换图改 JSON 或者同名覆盖文件。');
  lines.push('');
  lines.push(row(['物件', '贴的图（JSON 字段）', '文件路径', '状态']));
  lines.push(row(['---', '---', '---', '---']));
  for (const p of pictures) lines.push(row([p.o.name, `\`${p.ref}\``, p.path ? `\`public/${p.path}\`` : '—', status(p.path)]));
  lines.push('');

  lines.push('## 三、各个 JSON 里的图片、音频、视频');
  lines.push('');
  for (const [name, { label, rule }] of Object.entries(CONTENT_FILES)) {
    const found = [];
    if (content[name]) walk(content[name], rule, name, null, found);
    lines.push(`### ${label}（\`public/content/${name}.json\`）`);
    lines.push('');
    if (INBOX_HINT[name]) {
      lines.push(INBOX_HINT[name]);
      lines.push('');
    }
    if (content[name] === null) {
      lines.push('⚠️ 这个文件读不到或格式写坏了。');
      lines.push('');
      continue;
    }
    if (!found.length) {
      lines.push('（没有素材文件）');
      lines.push('');
      continue;
    }
    lines.push(row(['叫什么', '文件路径', '格式和建议尺寸', '状态']));
    lines.push(row(['---', '---', '---', '---']));
    for (const f of found) {
      const info = CONTENT_INFO[f.key];
      const title = info ? fill(info[0], f.ctx) : f.key;
      lines.push(row([title, f.path ? `\`public/${f.path}\`` : '（空）', info?.[1] ?? '—', status(f.path)]));
    }
    lines.push('');
  }

  writeFileSync('docs/ASSETS.md', lines.join('\n'));
}

// 直接运行这个文件时：生成一次
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await writeAssetsDoc();
  console.log('已更新 docs/ASSETS.md');
}
