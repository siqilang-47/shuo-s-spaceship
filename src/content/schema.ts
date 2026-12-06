/**
 * 每个 content/*.json 应该长什么样。
 * 读取时会按这里检查，缺字段或类型不对就在控制台用中文提示。
 *
 * 规则写法：
 *   'text'    文字
 *   'number'  数字
 *   'boolean' true / false
 *   'asset'   素材路径（文字），还会检查这个文件是否真的存在
 *   'optionalAsset'  素材路径，但可以留空 ""（还没有这个素材时），留空时程序跳过它
 *   'color'   颜色，如 "#ffcc00"
 *   'match'   调酒用："任意" 或 "any"、某个选项名、["选项1", "选项2"]（几个里任一个）、或 {"not": [...]}（排除）
 *   { list: 规则, min? }   列表
 *   { fields: {...} }      对象；字段名后加 ? 表示可以不写
 *   { pattern, desc }      必须符合某个格式的文字
 */
export type Rule =
  | 'text'
  | 'number'
  | 'boolean'
  | 'asset'
  | 'optionalAsset'
  | 'color'
  | 'match'
  | { list: Rule; min?: number }
  | { fields: Record<string, Rule> }
  | { pattern: RegExp; desc: string };

export const CONTENT_FILES = {
  computer: {
    label: '电脑（视频、桌面壁纸）',
    rule: {
      fields: {
        // src：视频（H.264 mp4）；poster：视频还没开始播时显示的封面；title：播放窗口标题
        video: { fields: { src: 'asset', poster: 'asset', 'title?': 'text' } },
        desktop: {
          fields: {
            // 飞船里电脑屏幕和点开后的桌面都用这张壁纸（建议 1024×768）
            wallpaper: 'asset',
            'menuTitle?': 'text', // 桌面顶部菜单栏左边的字
            'apps?': { fields: { 'video?': 'text', 'game?': 'text', 'letter?': 'text', 'letterIcon?': 'text' } }, // 图标名字（letterIcon = 桌面上信图标显示的名字，letter = 信窗口标题）
            'comingSoon?': 'text', // 还没做好的图标点了以后的提示
            'letterLocked?': 'text', // 小游戏 5 个收藏还没集齐时点「信」的提示
          },
        },
      },
    },
  },
  game: {
    label: "像素小游戏 Shuo's adventure（五关的台词、玩法说明、奖励）",
    rule: {
      fields: {
        title: 'text',
        'player?': 'optionalAsset', // 主角像素图（32 像素高、面朝右）；留空 = 色块小人
        // 「放弃」按钮：放弃后沙漏倒数 seconds 秒，然后和真赢了一样算通关
        'giveUp?': {
          fields: {
            enabled: 'boolean',
            seconds: 'number',
            label: 'text',
            confirmLabel: 'text',
            needConfirm: 'boolean', // true = 要点两次（3 秒内）才生效；false = 点一下就放弃
            'hourglass?': 'text', // 沙漏图片路径；文件不在就用代码画的（所以不检查文件在不在）
            // 第 n 行 = 整个游戏第 n 次放弃时：sound 放一段声音（沙漏照常倒数）、move 按钮先跳一下、confirm 再弹确认框；{} = 普通放弃
            'times?': { list: { fields: { 'sound?': 'optionalAsset', 'move?': 'boolean', 'confirm?': 'boolean' } } },
            // confirm 那一次的确认框：text 问句、yes「放弃」（点了出沙漏）、no「再想想」（接着玩，这次不算）
            'confirmDialog?': { fields: { text: 'text', yes: 'text', no: 'text' } },
          },
        },
        // 界面上的固定文字（按钮、提示）；{reward} 会换成奖励的名字
        ui: {
          fields: {
            selectTitle: 'text',
            collectionTitle: 'text',
            selectHint: 'text',
            walkHint: 'text',
            exitHint: 'text',
            reward: 'text',
            fail: 'text',
            retry: 'text',
            quit: 'text',
            placeholderNote: 'text',
            success: 'text',
            failButton: 'text',
            debugAll: 'text',
          },
        },
        levels: {
          list: {
            fields: {
              id: 'text', // 关卡的英文名（存档用，别改）
              character: 'text', // 角色名（关卡卡片、对话框上显示）
              npc: 'text', // NPC 在做什么
              // 对话：先问第 1 句；选 no 时如果还有下一句就接着问，没有就结束对话；选 yes 进入小游戏
              dialog: { list: { fields: { text: 'text', yes: 'text', no: 'text' } }, min: 1 },
              // type：小游戏种类（balance 平衡木 / jump 跳跃 / rhythm 音游 / archery 射箭 / blocks 积木），
              // 对应 src/modules/game/minigames/ 里同名的文件
              minigame: { fields: { type: 'text', name: 'text', rule: 'text', howTo: 'text', win: 'text' } },
              // item：收藏品英文名（hat / pen / guitar / bow / blocks）；label 收藏栏上的名字；name 获得时显示的全名
              reward: { fields: { item: 'text', label: 'text', name: 'text' } },
              // 这一关的 BGM：进关卡循环播放（网站背景音乐淡出），通关 / 失败 / 放弃沙漏 / 退出关卡时淡出；
              // 音游进行时降到 30%。src 留空 = 这关不换音乐；volume 0~1
              'bgm?': { fields: { src: 'optionalAsset', 'volume?': 'number' } },
            },
          },
          min: 1,
        },
      },
    },
  },
  letter: {
    label: '结局信件',
    rule: {
      fields: {
        'pause?': 'number', // 每行写完停多久再写下一行（毫秒），不写就是 600
        // 字体表：name 是给 lines 用的名字；family 是字体本身的名字；file 是裁剪后的 woff2；
        // source 是原始字体的下载地址（npm run fonts:letter 用）；common: true = 收常用字（玩家祝福用）
        fonts: {
          list: { fields: { name: 'text', family: 'text', file: 'asset', source: 'text', 'common?': 'boolean' } },
          min: 1,
        },
        // 信的每一行：role 角色（只给代码看，不显示）；font 字体表里的 name（结尾的「生日快乐」写「全部」）；
        // style 出场方式；speed 每个字间隔多少毫秒
        lines: {
          list: {
            fields: {
              role: 'text',
              font: 'text',
              text: 'text',
              style: {
                pattern: /^(title|normal|normal-fast|ancient|rush|angry|strike|finale)$/,
                desc: 'title / normal / normal-fast / ancient / rush / angry / strike / finale 之一',
              },
              'speed?': 'number',
            },
          },
          min: 1,
        },
        // 信纸下面的输入框：font 用字体表里哪个（打开输入框才加载）；maxLength 最多几个字
        'wish?': {
          fields: { 'font?': 'text', 'placeholder?': 'text', 'maxLength?': 'number', 'button?': 'text', 'speed?': 'number' },
        },
        // 「保存到相册」：按钮字、下载的文件名、手机上不能分享时的提示
        'save?': { fields: { 'button?': 'text', 'fileName?': 'text', 'longPressHint?': 'text', 'close?': 'text' } },
      },
    },
  },
  fireworks: {
    label: '手势烟花',
    rule: {
      fields: {
        // 形状烟花：每张图一行。图片黑底白线（或透明底白线），白色的地方就是烟花粒子落的地方；
        // colors 1–2 个颜色；weight 权重（越大越常出现）
        shapes: {
          list: {
            fields: {
              name: 'text',
              'image?': 'asset', // 图片和 text 二选一
              'text?': 'text', // 文字形状，比如「生日快乐」
              colors: { list: 'color', min: 1 },
              weight: 'number',
              'scale?': 'number', // 大小倍数，默认 1
            },
          },
        },
        shapeChance: 'number', // 每发是形状烟花的概率（0.4 = 40%）
        'palette?': { list: 'color', min: 1 }, // 普通球形烟花随机用的颜色
        // 粒子数：形状 shapeMin~shapeMax（蓄力越久越多）、球形 ball 个；全场最多 max 个，手机 × mobileFactor
        'particles?': {
          fields: { 'shapeMin?': 'number', 'shapeMax?': 'number', 'ball?': 'number', 'max?': 'number', 'mobileFactor?': 'number' },
        },
        'shapeHoldSeconds?': 'number', // 形状拼好后停多久再下沉
        'gestureFps?': 'number', // 手势识别每秒最多跑几次
        'fullChargeShape?': 'boolean', // 手势蓄满力发射一定是图案烟花
        'showCameraVideo?': 'boolean', // 摄像头小窗显示真实画面（默认 false：只画手的骨架）
        // 没人操作时自动放烟花
        // followMusic：跟着音乐节拍放（beatGap 两发最少隔几秒、sensitivity 鼓点灵敏度，越小越容易触发）
        'auto?': {
          fields: {
            'enabled?': 'boolean',
            'idleSeconds?': 'number',
            'minSeconds?': 'number',
            'maxSeconds?': 'number',
            'followMusic?': 'boolean',
            'beatGap?': 'number',
            'sensitivity?': 'number',
          },
        },
        // 每发烟花的大小倍数（1 = 原来的大小）
        'burstSize?': 'number',
        // 平时随机放的烟花各种类的权重：peony 普通球形 double 双层 ring 光环 willow 金柳 glitter 满天星 crossette 分裂 heart 爱心
        'burstTypes?': {
          fields: {
            'peony?': 'number', 'double?': 'number', 'ring?': 'number', 'willow?': 'number',
            'glitter?': 'number', 'crossette?': 'number', 'heart?': 'number',
          },
        },
        // 粒子圣诞树：count 粒子数（手机减半）、spin 转速、colors 各部分颜色
        // 烟花后面的太空背景：speed 往前开多快、stars 星星数、sway 视角轻晃幅度、planetEvery / meteorEvery 多少秒路过一颗、
        // planetColors 星球颜色（[亮面, 暗面]）、maxRoll 两只手张开一高一低时最多歪多少度
        'space?': {
          fields: {
            'enabled?': 'boolean',
            'speed?': 'number',
            'stars?': 'number',
            'sway?': 'number',
            'planetEvery?': { list: 'number', min: 2 },
            'meteorEvery?': { list: 'number', min: 2 },
            'planetColors?': { list: { list: 'color', min: 2 } },
            'maxRoll?': 'number',
          },
        },
        'tree?': {
          fields: {
            'enabled?': 'boolean',
            'count?': 'number',
            'spin?': 'number',
            'colors?': {
              fields: {
                'leaves?': { list: 'color', min: 1 },
                'lights?': { list: 'color', min: 1 },
                'ornaments?': { list: 'color', min: 1 },
                'star?': 'color',
                'snow?': { list: 'color', min: 1 },
              },
            },
          },
        },
        // 声音：launch 升空哨声、burst 爆炸声，留空用代码合成
        'sounds?': { fields: { 'launch?': 'optionalAsset', 'burst?': 'optionalAsset', 'volume?': 'number', 'launchSound?': 'boolean' } },
        // 进烟花界面后循环播放的音乐（空着 = 不放）
        'music?': { fields: { 'src?': 'optionalAsset', 'volume?': 'number' } },
        'ui?': {
          fields: {
            'back?': 'text',
            'modeTitle?': 'text',
            'gesture?': 'text',
            'keys?': 'text',
            'hintKeys?': 'text',
            'hintTouch?': 'text',
            'hintGesture?': 'text',
            'privacy?': 'text',
            'privacyOk?': 'text',
            'privacyCancel?': 'text',
            'loading?': 'text',
            'denied?': 'text',
            'noCamera?': 'text',
            'failed?': 'text',
            'noHand?': 'text',
            'treeHint?': 'text',
          },
        },
      },
    },
  },
  albums: {
    label: '黑胶买手店专辑',
    rule: {
      fields: {
        albums: {
          list: {
            fields: {
              title: 'text', // 专辑名（鼠标移到封面上时显示）
              'subtitle?': 'text', // 副标题，显示在专辑名后面（可以不写）
              cover: 'asset', // 封面（正方形，建议 512×512）
              'audio?': 'asset', // 音频 mp3；还没有就不写，放上唱片机会提示「这张还在路上」
              'spineColor?': 'color', // 唱片架上侧脊的颜色；不写就从封面里自动取一个
            },
          },
        },
      },
    },
  },
  frog: {
    label: '小蛙店长（电视墙里的像素小蛙：语音、精灵图、动画速度、屏幕亮度）',
    rule: {
      fields: {
        voices: { list: 'asset', min: 1 }, // 点任意一块屏幕，随机放一条（不和上一条重复）
        sprite: 'asset', // 小蛙精灵图：几帧横排（正常、眨眼、跳），黑底，帧和帧之间隔着黑边，程序自动切
        'frames?': 'number', // 精灵图里有几帧，不写就是 3
        'speed?': 'number', // 动画速度：1 = 正常，2 = 快一倍，0.5 = 慢一半
        'screenGlow?': 'number', // 屏幕发光强度：1 = 正常，越大越亮，0 = 不发光
      },
    },
  },
  photos: {
    label: '照片墙',
    rule: {
      fields: {
        // 照片墙右下角的小字：enabled 开关；text 里的 {lit} {total} 换成数字
        'counter?': { fields: { enabled: 'boolean', 'text?': 'text' } },
        // 点亮时「叮」的声音：留空 "" 就用代码合成的；有录音填上路径就换成录音
        'sounds?': { fields: { 'ding?': 'optionalAsset' } },
        // 照片墙在 Blender 里怎么排（tools/build_photowall.py 读，网页不用）：left/right/top/bottom 范围（米，房间坐标），
        // perRope 每根绳子挂几张 [最少, 最多]，photoSize 照片长边（米，放不下自动缩小），tiltDeg 最多歪几度，sag 绳子中间垂多少，seed 随机种子
        'wall?': {
          fields: {
            'left?': 'number',
            'right?': 'number',
            'top?': 'number',
            'bottom?': 'number',
            'perRope?': { list: 'number' },
            'photoSize?': 'number',
            'tiltDeg?': 'number',
            'sag?': 'number',
            'seed?': 'number',
          },
        },
        // 绳子上的挂饰：kinds 每种挂几个（star 星星 / moon 月亮 / planet 小星球 / heart 爱心），seed 随机种子
        'charms?': { fields: { kinds: { fields: { 'star?': 'number', 'moon?': 'number', 'planet?': 'number', 'heart?': 'number' } }, 'seed?': 'number' } },
        photos: {
          // image 照片；thumb 模糊小图（先显示它）；show 剧名；date 日期（2026-09-12）；venue 城市剧场；note 备注（字幕第二行小字，可以空）；
          // aspect 宽 ÷ 高（npm run photos 自动读出来，相框按它做）；orientation 旧字段（"竖" / "横"），没有 aspect 时才用
          list: {
            fields: {
              image: 'asset',
              'thumb?': 'optionalAsset',
              show: 'text',
              date: 'text',
              'venue?': 'text',
              'note?': 'text',
              'aspect?': 'number',
              'orientation?': { pattern: /^(横|竖)$/, desc: '"横" 或 "竖"' },
            },
          },
        },
      },
    },
  },
  desk: {
    label: '书桌（台历、手稿、杂志封面）',
    rule: {
      fields: {
        // desk：飞船里台历物件正面贴的远看图；image：近景里再点一次打开的大图（可以在上面涂鸦）
        calendar: { fields: { desk: 'asset', image: 'asset' } },
        // 台历涂鸦的铅笔颜色（按钮从左到右的顺序）
        brushColors: { list: { fields: { name: 'text', color: 'color' } }, min: 1 },
        // 手稿大图，按顺序翻看；桌上散落的三张纸也直接用这几张图
        manuscript: { fields: { pages: { list: 'asset', min: 1 } } },
        // 台历涂鸦的贴纸盒（PNG，透明底）
        stickers: { list: 'asset' },
        // 桌上那叠杂志最上面一本的封面（杂志只是装饰，不能点开）
        'magazineCover?': 'asset',
      },
    },
  },
  safe: {
    label: '黑猫和保险柜（密码、证书、提示、音效）',
    rule: {
      fields: {
        code: { pattern: /^\d{1,4}$/, desc: '最多 4 位数字，要带引号，比如 "1211"' },
        certificate: 'asset', // 柜子里的捐赠证书（点柜内的证书全屏放大）
        'hint?': 'text', // 连续输错 3 次后，密码盘下面出现的小提示
        'hintAfter?': 'number', // 错几次出提示（默认 3）
        'certificateTitle?': 'text', // 证书大图的标题（读屏用）
        // 音效：留空 "" 就用代码现场生成的声音；以后有真的录音，填上路径就换成录音
        // purr 摸猫；click 按键；ok 密码对了；wrong 密码错了；open 开门
        'sounds?': {
          fields: {
            'purr?': 'optionalAsset',
            'click?': 'optionalAsset',
            'ok?': 'optionalAsset',
            'wrong?': 'optionalAsset',
            'open?': 'optionalAsset',
          },
        },
      },
    },
  },
  drinks: {
    label: '吧台调酒（选项、配方、收藏卡）',
    rule: {
      fields: {
        // 三排可以拖的东西（每排 6 个）：name 显示的字；color 酒 / 饮料 / 水果的颜色；
        // shape 代码画成什么样（基酒 tall/square/round/flask，饮料 carton/can/bottle，水果 lemon/berries/mango/cherry/slice/orange）；
        // image 放了这张图就用图代替代码画的（文件不在不报错）
        options: {
          fields: {
            base: { list: { fields: { name: 'text', color: 'color', 'shape?': 'text', 'image?': 'optionalAsset' } }, min: 1 },
            mixer: { list: { fields: { name: 'text', color: 'color', 'shape?': 'text', 'image?': 'optionalAsset' } }, min: 1 },
            fruit: { list: { fields: { name: 'text', color: 'color', 'shape?': 'text', 'image?': 'optionalAsset' } }, min: 1 },
          },
        },
        // 界面上的固定文字；collected 里的 {n} {total} 会换成数字
        'ui?': {
          fields: {
            'title?': 'text',
            'columns?': { fields: { 'base?': 'text', 'mixer?': 'text', 'fruit?': 'text' } },
            'make?': 'text',
            'pickHint?': 'text',
            'dragHint?': 'text', // 只点不拖时冒出来的提示
            'empty?': 'text', // 「倒掉重来」按钮
            'glassEmpty?': 'text',
            'shaking?': 'text',
            'menu?': 'text',
            'menuTitle?': 'text',
            'collected?': 'text',
            'again?': 'text',
            'openMenu?': 'text',
            'close?': 'text',
            'newBadge?': 'text',
            'hiddenBadge?': 'text',
            'notInMenu?': 'text',
          },
        },
        // 摇酒：seconds 摇多久；sound 摇酒声（文件不在就用代码合成）；volume 音量 0~1
        'shake?': { fields: { 'seconds?': 'number', 'sound?': 'optionalAsset', 'volume?': 'number' } },
        // 倒进杯子的「咕嘟」、水果掉进去的「扑通」：文件不在就用代码合成
        'sounds?': { fields: { 'pour?': 'optionalAsset', 'plop?': 'optionalAsset', 'volume?': 'number' } },
        'locked?': 'optionalAsset', // 菜单里没解锁的问号卡图；文件不在就用代码画的问号
        // 都不命中时弹出的「普通的一杯」（不进菜单）
        plain: { fields: { name: 'text', description: 'text', 'image?': 'optionalAsset' } },
        // 配方：从上到下匹配，第一个命中的就是结果
        recipes: {
          list: {
            fields: {
              id: 'text', // 英文名（存档用，别改）
              name: 'text',
              base: 'match',
              mixer: 'match',
              fruit: 'match',
              image: 'asset', // 文件不在就用代码画的酒杯
              'color?': 'color', // 代码画的酒杯里酒的颜色
              description: 'text',
              hidden: 'boolean', // 隐藏款：解锁后卡片带闪光
            },
          },
          min: 1,
        },
      },
    },
  },
  audio: {
    label: '背景音乐',
    rule: {
      fields: {
        // src：背景音乐 mp3（登船后循环播放），还没有就留空 ""；volume：音量 0~1，默认 0.35
        bgm: { fields: { src: 'optionalAsset', 'volume?': 'number' } },
      },
    },
  },
  room: {
    label: '飞船舱贴图（地板、墙面、天花板、木头、金属）',
    rule: {
      fields: {
        // image：贴图路径；size：一张贴图在场景里铺多少米（墙面两张不用写，会自动铺满上下两段墙的高度）
        textures: {
          fields: {
            floor: { fields: { image: 'asset', size: 'number' } },
            wallUpper: { fields: { image: 'asset' } },
            wallLower: { fields: { image: 'asset' } },
            ceiling: { fields: { image: 'asset', size: 'number' } },
            walnut: { fields: { image: 'asset', size: 'number' } },
            metal: { fields: { image: 'asset', size: 'number' } },
          },
        },
        // 手机竖屏第一次进飞船时底部的一次性提示（src/ui/landscapeHint.ts）：enabled false = 不提示；seconds 停多久
        'mobileHint?': { fields: { enabled: 'boolean', text: 'text', seconds: 'number' } },
      },
    },
  },
  story: {
    label: '小蛙黑化剧情',
    rule: {
      fields: {
        // 第 warm 首开始变红，第 warn 首触发警告（默认 5 / 12）
        thresholds: { fields: { warm: 'number', warn: 'number' } },
        // 放歌时小蛙电视旁冒出的小气泡：从第 startAt 首开始，每首开始后 firstSeconds 秒冒第一个，
        // 之后每 minSeconds~maxSeconds 秒一个，越往后越频繁
        tips: { fields: { 'startAt?': 'number', 'firstSeconds?': 'number', minSeconds: 'number', maxSeconds: 'number', list: { list: 'text', min: 1 } } },
        // 电视屏幕裂纹：放到第 song 首时裂到 amount（0~1），逐步加深
        'cracks?': { list: { fields: { song: 'number', amount: 'number' } } },
        subtitles: {
          fields: {
            solution1: 'text', // 解法 1 的字幕
            solution2: { list: 'text', min: 1 }, // 解法 2 依次出现的字幕
            solution2Final: 'text', // 铺满全屏的那句
            calling: 'text', // 点了电话、正在听
            noAudio: 'text', // phoneAudio 还没放进来时的提示
            'danmaku?': 'text', // 满屏弹幕的字（默认「接电话」）
            'tryOther?': 'text', // 剧情走完、另一条线还没走过时弹的提示（空 = 不提示）
            'tryOtherSeconds?': 'number', // 这句提示停几秒
          },
        },
        letter: { fields: { title: 'text', text: 'text', button: 'text' } }, // 解法 1 打开电脑弹出的信
        cutscene: { fields: { video: 'optionalAsset' } }, // 解法 1 的过场视频；空着放代码画的像素过场（整段没有字）
        phoneAudio: 'optionalAsset', // 解法 2：点红色电话放的音频（《声入人心》自我介绍）
        // 电话音频的字幕：start / end = 音频里第几秒
        'phoneCaptions?': { list: { fields: { start: 'number', 'end?': 'number', text: 'text' } } },
        // 电话放完：最后几秒淡出、黑屏停几秒、放完时红色还剩多少（0~1）
        'phoneEnd?': { fields: { 'fadeOutSeconds?': 'number', 'blackSeconds?': 'number', 'redAtEnd?': 'number' } },
        sfx: { fields: { alarm: 'optionalAsset', ring: 'optionalAsset' } }, // 警报音、电话铃；空着用代码合成
        allowReplay: 'boolean', // true = 剧情完成后点电话重听《声入人心》那一通；false（默认）= 和平时一样随机放 phone.json 的音频
      },
    },
  },
  look: {
    label: '网页灯光与色彩微调',
    rule: {
      fields: {
        // 各盏灯的亮度（不写就用 src/scene/views.ts 里 LIGHTS 的默认值）
        'lights?': {
          fields: {
            'ambient?': 'number', // 整体环境光
            'environment?': 'number', // 金属反光
            'ceilingLamp?': 'number', // 穹顶吸顶灯
            'barPendant?': 'number', // 吧台上方的暖光（整体）
            'barSpot?': 'number', // 往下打到吧台台面的光圈
            'photoSpot?': 'number', // 照片墙射灯（每盏）
            'deskLamp?': 'number', // 书桌桌面的暖光
            'stringLights?': 'number', // 舷窗串灯
          },
        },
        // 按材质名（包含这几个字就算）微调模型：sheen 绒毛光泽倍数、brightness 颜色深浅倍数、roughness 粗糙度 0~1
        'materials?': { list: { fields: { name: 'text', 'sheen?': 'number', 'brightness?': 'number', 'roughness?': 'number', 'color?': 'color' } } },
        // 会发光的部件（酒架灯带 shelf_led）：intensity 自发光亮度、light 打出来的暖光（0 = 不打光）、lights 几盏、color 光的颜色
        'glow?': { list: { fields: { part: 'text', intensity: 'number', 'light?': 'number', 'lights?': 'number', 'distance?': 'number', 'color?': 'color' } } },
      },
    },
  },
  easter: {
    label: '隐藏彩蛋（左墙舷窗传送门）',
    rule: {
      fields: {
        porthole: {
          fields: {
            enabled: 'boolean', // false = 关掉彩蛋（舷窗只显示星空，点了没反应）
            openSeconds: 'number', // 传送门从中心展开用几秒
            stayOpenSeconds: 'number', // 开着多久自动收回星空（开着时再点一下也会收回）
            closeSeconds: 'number', // 收回用几秒
            'spinSpeed?': 'number', // 漩涡转速倍数
            // core 中心亮色、swirl 漩涡主色、deep 漩涡暗部、glow 溢出到墙上的光
            colors: { fields: { core: 'color', swirl: 'color', deep: 'color', glow: 'color' } },
            glow: 'number', // 舷窗周围光晕的强度倍数（0 = 不要光晕）
            light: 'number', // 照亮墙面的绿光亮度（0 = 不照）
            image: 'optionalAsset', // 放了这张图就用它当漩涡（会慢慢转），代替代码画的
            video: 'optionalAsset', // 放了这段视频就循环播放它当漩涡（优先于图片）
            sound: 'optionalAsset', // 传送音效；文件不在就用代码合成的「嗡——」
            volume: 'number', // 音效音量 0~1
          },
        },
      },
    },
  },
  mailbox: {
    label: '左墙信箱（点了晃一下、飞出一封来信）',
    rule: {
      fields: {
        enabled: 'boolean', // false = 点信箱没反应（悬停照样发光）
        'maxOnFloor?': 'number', // 看完放下的信落在信箱前面的地上，最多留几封（刷新页面清掉）
        wobbleSeconds: 'number', // 晃多久（秒）
        wobbleDegrees: 'number', // 第一下晃多大（度），之后越来越小
        sound: 'optionalAsset', // 点信箱的纸张「沙沙」声；留空 / 文件不在就用代码合成的沙沙声
        volume: 'number', // 音量 0~1
      },
    },
  },
  phone: {
    label: '红色电话平时的通话（剧情外点电话随机放一段）',
    rule: {
      fields: {
        enabled: 'boolean', // false = 平时点电话没反应
        // 每段一行：{ "src": "assets/audio/phone/xxx.mp3" }；随机放，不连续两次放同一段
        clips: { list: { fields: { src: 'asset' } } },
        'volume?': 'number', // 音量 0~1
        'ui?': { fields: { 'calling?': 'text', 'hangUp?': 'text' } }, // 屏幕下方的「通话中」「挂断」
      },
    },
  },
  decor: {
    label: '墙上 / 地上的装饰（画架、相框、海报、毛毡板）',
    rule: {
      fields: {
        enabled: 'boolean', // false = 一个装饰都不摆
        zoom: 'boolean', // 点装饰能不能推近看大图（每一项也可以自己写 zoom 覆盖）
        'zoomDistance?': 'number', // 点了镜头停在离画面多远（米，默认 1.6；越大越远，很大的装饰本来就离得远就不再往后退）
        'brightness?': 'number', // 图片自己微微发亮多少（0 = 完全靠场景灯光；0.18 左右图更清楚）
        items: {
          list: {
            fields: {
              id: 'text', // 别改（代码认它）
              name: 'text', // 名字（大图窗口的标题）
              type: { pattern: /^(easel|frame|poster|board)$/, desc: 'easel / frame / poster / board 之一' },
              image: 'asset',
              'model?': 'optionalAsset', // 正式模型（比如 assets/models/easel.glb）；空着 = 代码拼的
              wall: { pattern: /^(front|right|back|left)$/, desc: 'front / right / back / left 之一' },
              x: 'number', // 沿墙左右多少米（面对那面墙，0 = 正中，正数往右）
              y: 'number', // 画架：0（放地上）；墙上的：画面中心离地多高
              width: 'number', // 画面宽多少米，高按图片比例自动算
              'height?': 'number', // 画架整体高（米）
              'out?': 'number', // 离墙多远（米）
              'tilt?': 'number', // 歪多少度（正数逆时针）
              'turn?': 'number', // 画架：从上往下看转多少度
              'style?': { pattern: /^(walnut|silver|wood)$/, desc: 'walnut 胡桃木 / silver 银色 / wood 浅色木 之一' },
              'mat?': 'number', // 相框：白色卡纸内衬宽多少米
              'mount?': { pattern: /^(none|clips|frame)$/, desc: 'none 纸直接贴墙 / clips 四角银色长尾夹 / frame 细银框 之一（海报用）' },
              'pins?': { list: { list: 'number' } }, // 海报贴墙（或夹子）的几个点在图片里哪（[横, 竖]，0~1，从左上量）
              'zoom?': 'boolean',
              // 毛毡板上能单独晃的拍立得：corners 是图片里四个角的像素位置（左上、右上、右下、左下），pin 是图钉位置（绕它晃）
              'pieces?': { list: { fields: { 'name?': 'text', corners: { list: { list: 'number' } }, pin: { list: 'number' } } } },
              'base?': 'optionalAsset', // 毛毡板：纸片位置补成软木的底图（npm run decor:models 自动生成）
              'corkSample?': { list: 'number' }, // 毛毡板：取哪块干净的软木当样本 [x0, y0, x1, y1]（像素）
              'pixelSize?': { list: 'number' }, // pieces 的像素坐标是按多大的图量的，比如 [1280, 720]
            },
          },
        },
      },
    },
  },
  letters: {
    label: '信箱来信（点信箱抽到的手写信）',
    rule: {
      fields: {
        enabled: 'boolean', // false = 信箱只晃不出信
        // 第一次点信箱一定抽到的那封（写 letters 里的 id）；留空 "" = 全部随机
        pinnedFirst: 'text',
        // 每封信：id（存档用，别改）、from 署名（只给人看，网页不显示）、pages 每页一张图（多页信按顺序翻）
        letters: { list: { fields: { id: 'text', 'from?': 'text', pages: { list: 'asset', min: 1 } } }, min: 1 },
        // 看信界面的文字
        'ui?': {
          fields: {
            'again?': 'text', // 「再抽一封」按钮
            'empty?': 'text', // 一轮抽完后的提示
            'close?': 'text', // 右上角 × 的说明
            'tapHint?': 'text', // 底部小字提示
            'prev?': 'text',
            'next?': 'text',
            'loading?': 'text',
            'missing?': 'text', // 图片读不到时
          },
        },
      },
    },
  },
  save: {
    label: '存档（右上角「重新开始」按钮、开场「继续旅程」）',
    rule: {
      fields: {
        resetButton: {
          fields: {
            enabled: 'boolean', // false = 不显示「重新开始」按钮
            tooltip: 'text', // 鼠标悬停时显示的字
            title: 'text', // 确认框第一行（大字）
            message: 'text', // 确认框说明
            wishNote: 'text', // 玩家写过结局信祝福时多出来的一行小字
            cancel: 'text', // 「再想想」
            confirm: 'text', // 「重新开始」
            'storyBusy?': 'text', // 黑化剧情进行中按钮变灰时，悬停显示的字
          },
        },
        continueJourney: {
          fields: {
            enabled: 'boolean', // false = 老玩家开场也不显示「继续旅程」
            label: 'text', // 开场右下角的字
          },
        },
      },
    },
  },
  achievements: {
    label: '成就（右上角四角星按钮、解锁提示、十个全解锁后的信）',
    rule: {
      fields: {
        enabled: 'boolean', // false = 没有成就系统（不显示按钮、不弹提示）
        // 界面文字；progress / gestureProgress 里的 {n} {total} 会换成数字
        ui: {
          fields: {
            button: 'text',
            title: 'text',
            progress: 'text',
            toastTitle: 'text',
            locked: 'text',
            openLetter: 'text',
            close: 'text',
          },
        },
        // 十个成就：id 是代码认的（别改，改了解锁条件就对不上），name 随便改，顺序 = 面板里的顺序。
        // 面板和提示里只显示名字，不写怎么解锁（让玩家自己发现）
        list: { list: { fields: { id: 'text', name: 'text' } }, min: 1 },
        photowallRatio: 'number', // 「线下达人」：照片墙点亮多少比例算数（0.3333 = 三分之一）
        finale: {
          fields: {
            enabled: 'boolean', // false = 全解锁也不弹信
            // 信的每一段：style 可写 to（开头）/ from（落款）/ thanks（致谢小字）/ qrcode（这里放二维码图，text 留空）；不写 = 正文
            lines: { list: { fields: { text: 'text', 'style?': 'text' } }, min: 1 },
            qrcode: 'optionalAsset', // 二维码图片（png / webp），留空 = 不显示二维码那一行
            seconds: 'number', // 整封信从下往上升完用几秒
            delaySeconds: 'number', // 第十个成就解锁后等几秒再弹信（先让解锁提示看完）
            skipHint: 'text',
            back: 'text', // 「回到飞船」
            restart: 'text', // 「重新开始新的旅程」
            confirmTitle: 'text',
            confirmMessage: 'text',
            confirmCancel: 'text',
            confirmOk: 'text',
          },
        },
      },
    },
  },
} satisfies Record<string, { label: string; rule: Rule }>;

export type ContentName = keyof typeof CONTENT_FILES;
