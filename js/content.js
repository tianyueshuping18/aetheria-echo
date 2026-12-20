// ============================================================================
// js/content.js — AETHERIA ECHO 内容数据（owner: content-agent）
// ----------------------------------------------------------------------------
// 纯数据。不 import 任何模块、无副作用、可 JSON 序列化。
//
// 世界观：大地被「碑」钉住地脉；元素是物质退场时留下的「余响」；
//         能听见余响、并让它们排队的人，叫「回响者」。
//
// 章节：c1 风起之野 / c2 苍岩台地 / c3 墟海 / c4 熔风谷
// 导出：NPCS, DIALOGUES, QUESTS, SPAWNS, STORY, CHAPTER_INTRO（见文件末尾）
// ============================================================================

// ---------------------------------------------------------------------------
// NPC — 每章 3 人，id 固定 c1_npc1 .. c4_npc3
// 字段：{ id, name, title, elem, color, lines[5] }
// ---------------------------------------------------------------------------
const NPCS = {
  c1: [
    {
      id: 'c1_npc1',
      name: '陶禾',
      title: '引路人',
      elem: 'anemo',
      color: '#8fd0c8',
      lines: [
        '风起之野没有路，只有被风记下来的脚印。你跟着我的绳子走，别跟着眼睛。',
        '我把布条系在草上，风一过就朝一个方向倒。倒久了，那片草就自己长歪了。',
        '外乡人常在同一个坡上转三圈。不是迷路，是不肯承认自己在转。',
        '夜里别点火。这儿的火苗会横着烧，烧完往东边跑。',
        '我爹说从前这儿是有村子的。风把屋顶吹走了，只剩门框站着。'
      ]
    },
    {
      id: 'c1_npc2',
      name: '敖岑',
      title: '牧风人',
      elem: 'anemo',
      color: '#a8c9a2',
      lines: [
        '我放的不是羊，是风。羊自己会回家，风不会。',
        '你听，南边那阵声音是空的。空的那边，地脉没钉牢。',
        '羊走到碑下就不肯往前了。它们比人先听见。',
        '我把铃铛挂在最高的那根杆上，响三天，就该收群了。',
        '你要找的东西在低处。风只在高处留话，不留东西。'
      ]
    },
    {
      id: 'c1_npc3',
      name: '陇七',
      title: '拆件匠',
      elem: 'geo',
      color: '#c9b184',
      lines: [
        '这些铁架原来是测风的。现在风把测风的也吹坏了。',
        '拆下来的螺丝我按大小分了七堆。少一堆我不睡。',
        '巨像走过来的时候，脚下的碎石是往上跳的。我见过一次。',
        '我不修风车。我只拆，拆到它不再响为止。',
        '你要过那道梁，走我垫的三块石头。第四块是空的。'
      ]
    }
  ],

  c2: [
    {
      id: 'c2_npc1',
      name: '石卯',
      title: '矿工',
      elem: 'geo',
      color: '#c2a266',
      lines: [
        '台地的石头一层一层，像被人码过。凿开是硬的，敲久了出粉。',
        '我们不打深井。井一深，底下的回声就不是自己的了。',
        '灯别举高。举高了照不见脚。',
        '这儿的石缝会自己合上。昨天塞进去的楔子，今天找不着了。',
        '三班倒，交接时数人头。少一个，井口就封。'
      ]
    },
    {
      id: 'c2_npc2',
      name: '段槐',
      title: '守碑人',
      elem: 'geo',
      color: '#b0916a',
      lines: [
        '碑不是石头。石头会裂，碑只是把裂的地方记下来。',
        '我每天擦一遍。不是在擦灰，是在看字有没有多出来。',
        '有人来求碑改命。我说碑不改命，它只记账。',
        '上一任守碑人走的时候，把钥匙埋在门槛下。门槛现在是墙。',
        '你要点碑，先把手心的汗擦干。汗会让字滑走。'
      ]
    },
    {
      id: 'c2_npc3',
      name: '卫三',
      title: '窑工',
      elem: 'pyro',
      color: '#c98a5e',
      lines: [
        '台地上没什么可烧的，我们烧石头。烧到它自己认输。',
        '窑火要看着，不能睡。火一没人看，就学会自己想事。',
        '这批砖颜色不对。太红，红得像里面有东西在烧。',
        '我儿子在谷口运炭。他回来时脸是黑的、牙是白的，我就知道他还在。',
        '你要砖，我给你挑边角。中间那批留着压窑底。'
      ]
    }
  ],

  c3: [
    {
      id: 'c3_npc1',
      name: '芦汀',
      title: '摆渡人',
      elem: 'hydro',
      color: '#7fb4d6',
      lines: [
        '墟海不深，深的是底下那些还站着的墙。',
        '撑篙要斜着入水。直着下去，会碰到别人家的屋顶。',
        '我不载回头客。不是不吉利，是他们真的没回来。',
        '雾起来的时候，把船横过来。横着的船不会被推走。',
        '水面上的光看着像路。别信，那是底下在照你。'
      ]
    },
    {
      id: 'c3_npc2',
      name: '阿沅',
      title: '渔人',
      elem: 'hydro',
      color: '#6fa2c4',
      lines: [
        '这海里的鱼认得钟声。钟一响，它们就往深处沉。',
        '网要下在两道水流中间。鱼走缝，不走宽处。',
        '昨天捞上来一只碗，碗底有字，字被水磨平了。',
        '我不吃这里的鱼。它们的肚子里有瓦片。',
        '潮退的时候能走三里。三里之后，脚下就不是路了。'
      ]
    },
    {
      id: 'c3_npc3',
      name: '麦冬',
      title: '冰窖看守',
      elem: 'cryo',
      color: '#9fd6e4',
      lines: [
        '冰窖里存着渔获，也存着不该浮上来的东西。',
        '我一天开三次门。开第四次，冷气就跑光了。',
        '这块冰里有根草。草是绿的，冰是蓝的。别问怎么来的。',
        '有人出高价买我窖里最深那格。我没卖，也没敢开。',
        '你要是听见窖里有水声，就走远点。冰不会流水。'
      ]
    }
  ],

  c4: [
    {
      id: 'c4_npc1',
      name: '焦六',
      title: '鼓风匠',
      elem: 'pyro',
      color: '#e0914c',
      lines: [
        '熔风谷的风是热的。吸一口，嗓子疼一天。',
        '风箱我拉了三十年。现在听声音就知道火差几分。',
        '别站在风口。风会把你身上的汗先烧干，再烧别的。',
        '谷里的岩壁会自己掉渣。掉渣的地方，明天就是洞。',
        '我们叫它熔风，其实它不熔。它只是让一切变软。'
      ]
    },
    {
      id: 'c4_npc2',
      name: '陆照',
      title: '锻造师',
      elem: 'pyro',
      color: '#d2733f',
      lines: [
        '这块地不用买煤。地上就有火，只是它不听话。',
        '打铁看的是停手的那一下，不是砸下去的那一下。',
        '我打的刀不刻名。刻了名，它就只认一个人。',
        '赤王的东西别碰。碰过的手，握不住别的。',
        '你要一把能用的，还是能看的？能用的三天，能看的三年。'
      ]
    },
    {
      id: 'c4_npc3',
      name: '耿娘',
      title: '运炭人',
      elem: 'pyro',
      color: '#dfa463',
      lines: [
        '我一天走四趟。第四趟背的是空筐，压得最沉。',
        '炭要压紧。松了，一路走一路掉，到地方就只剩灰。',
        '谷口那块界石，去年在这边，今年在那边。没人搬它。',
        '我男人在窑上。他说火大的时候，窑会自己往里吸气。',
        '你别帮我抬。这筐我背了二十年，换肩就散了。'
      ]
    }
  ]
};

// ---------------------------------------------------------------------------
// DIALOGUES — 每章四组：intro / midway / boss / after
// 每条 { who, text }；who 为 npc id 或 'guide'（引导者「墨」）
// ---------------------------------------------------------------------------
const DIALOGUES = {
  c1: {
    intro: [
      { who: 'guide', text: '这里是风起之野。风把土吹走了，只剩石头和草根。没人打算在这儿盖房。' },
      { who: 'guide', text: '大地被「碑」钉着。碑一松，地脉就往上翻。你脚下这片，已经松了。' },
      { who: 'c1_npc1', text: '我带你去西边的界桩。走绳内，绳外是空的。' },
      { who: 'c1_npc1', text: '谷口那群东西是从裂缝里爬出来的。它们不怕风，只怕你站着不动。' },
      { who: 'guide', text: '听见了吗？风里有别人的呼吸。那叫余响。能听清的人叫回响者——你就是。' },
      { who: 'c1_npc2', text: '我放了三天羊，少了两只。碑下的草是秃的。' }
    ],
    midway: [
      { who: 'c1_npc2', text: '羊不肯往北走。北边那道梁，风是倒着吹的。' },
      { who: 'guide', text: '把这几处响动清掉。余响排不上队，就会自己找出路，而出口一般在活物身上。' },
      { who: 'c1_npc3', text: '巨像？我见过一次。它走一步，脚下的碎石往上跳一步。' },
      { who: 'c1_npc1', text: '方碑在梁下。别用刀碰字。' }
    ],
    boss: [
      { who: 'guide', text: '它醒了。别抬头看它的脸，看它的脚。' },
      { who: 'c1_npc3', text: '风停了。这儿的风一停，就是它在吸气。' },
      { who: 'guide', text: '它身上每一道凹痕都是风磨的。你不是在跟石头打，是在跟几十年的风打。' },
      { who: 'c1_npc1', text: '撑住。我把绳子系在桩上了，绳子在，路就在。' }
    ],
    after: [
      { who: 'c1_npc2', text: '风回来了，羊也回来了。少的那两只，自己走回来的。' },
      { who: 'guide', text: '碑上的字……多了一道。不是我刻的。' },
      { who: 'c1_npc3', text: '我拆了半辈子铁，没见过铁自己长纹。这道纹是新的。' },
      { who: 'guide', text: '先别管。往南走，苍岩台地那块碑，上次也在响。' }
    ]
  },

  c2: {
    intro: [
      { who: 'guide', text: '苍岩台地。石头一层一层，像有人码过。' },
      { who: 'c2_npc2', text: '守碑人是我。碑在我这儿，字不全在我这儿。' },
      { who: 'c2_npc1', text: '井打到第三层就停。再往下，回声就不是自己的了。' },
      { who: 'guide', text: '这儿的余响沉。沉的东西，得用更重的法子撬。' },
      { who: 'c2_npc1', text: '你要过矿道就跟我走。灯别举高。' },
      { who: 'c2_npc2', text: '台心那块碑今夜会响。响了三次，就该有人去点。' }
    ],
    midway: [
      { who: 'c2_npc1', text: '井口塌了半边。塌的地方是新土，新土不是我们翻的。' },
      { who: 'guide', text: '岩里的东西靠震动认人。你脚步越轻，它越找不着你。' },
      { who: 'c2_npc2', text: '字又多了一笔。上一笔是三十年前。' },
      { who: 'c2_npc3', text: '窑里出一批红砖。红得不正常，像里面有东西在烧。' }
    ],
    boss: [
      { who: 'c2_npc2', text: '来了。它每来一次，碑就矮一寸。' },
      { who: 'guide', text: '它不躲，也不追。它只是往前走。你别站在它要走的地方。' },
      { who: 'c2_npc1', text: '我炸过矿。炸矿要听引线。它没有引线。' },
      { who: 'guide', text: '它的壳是台地的旧皮。你打它，等于打这座台地。' }
    ],
    after: [
      { who: 'c2_npc3', text: '红砖裂了。裂口里是空的，空的里面凉。' },
      { who: 'guide', text: '碑上的字齐了。原来那一道不是多出来的，是被拆开的。' },
      { who: 'c2_npc2', text: '守碑人传了七代，没听过字会自己补全。' },
      { who: 'guide', text: '墟海那边，水底下也有一块。据说是倒着钉的。' }
    ]
  },

  c3: {
    intro: [
      { who: 'guide', text: '墟海。这里原本是城，后来沉了，水没走。' },
      { who: 'c3_npc1', text: '上船。别数底下的屋顶，数了你会想下去。' },
      { who: 'c3_npc2', text: '潮一天退两次。退的时候能走三里，三里之后脚下不是路。' },
      { who: 'guide', text: '水里的余响最吵。它们排不上队，就互相挤。' },
      { who: 'c3_npc2', text: '我网里捞过一只碗，碗底有字。字磨平了，可还有形。' },
      { who: 'c3_npc1', text: '雾起来就把船横过来。横着的船不会被推走。' }
    ],
    midway: [
      { who: 'c3_npc1', text: '前面那片墙还站着。墙里有人敲，一天三下。' },
      { who: 'guide', text: '你听水声。平常的水是散的，这里的水是收着的，像在往一个口子里去。' },
      { who: 'c3_npc3', text: '我窖里最深那格，没人敢开。开了会流水。' },
      { who: 'c3_npc2', text: '鱼都往深处沉。它们比我们先知道。' }
    ],
    boss: [
      { who: 'guide', text: '它在下面张嘴。你看见水面往下凹，那就是它在吸。' },
      { who: 'c3_npc1', text: '篙插不住了。底下的水在往上走。' },
      { who: 'c3_npc3', text: '窖里的冰在化。这个季节不该化。' },
      { who: 'guide', text: '打它的时候别停。水会等你停。' }
    ],
    after: [
      { who: 'c3_npc2', text: '潮退了。退得比平常远，露出了第二层台阶。' },
      { who: 'c3_npc1', text: '台阶是往上走的。可这座城是沉的，台阶不该朝上。' },
      { who: 'guide', text: '碑在水底，倒着钉——尖朝上，钉的是天。' },
      { who: 'c3_npc3', text: '我开了最深那格。里面是一块拓片。字跟这儿的一样。' }
    ]
  },

  c4: {
    intro: [
      { who: 'guide', text: '熔风谷。风是热的，吸一口嗓子疼一天。' },
      { who: 'c4_npc1', text: '别站风口。风先把汗烧干，再烧别的。' },
      { who: 'c4_npc2', text: '地上就有火，只是它不听话。' },
      { who: 'guide', text: '火里的余响最急。它不等你，它烧。' },
      { who: 'c4_npc3', text: '谷口界石去年在这边，今年在那边。没人搬它。' },
      { who: 'c4_npc2', text: '赤王的东西别碰。碰过的手，握不住别的。' }
    ],
    midway: [
      { who: 'c4_npc1', text: '风箱拉不动了。火自己在往里吸气。' },
      { who: 'guide', text: '前三块碑都在往同一个方向偏。你算算，它们指的是哪儿。' },
      { who: 'c4_npc3', text: '我第四趟背的是空筐，压得最沉。' },
      { who: 'c4_npc2', text: '我打了三十年铁。今天第一次，铁自己热了。' }
    ],
    boss: [
      { who: 'guide', text: '它在炉心。那不是炉，是它张着的口。' },
      { who: 'c4_npc2', text: '我的砧子熔了半边。铁水往它那边流。' },
      { who: 'c4_npc1', text: '风停了。热的地方没有风。' },
      { who: 'guide', text: '它烧了几百年，没人给它添过柴。它在烧自己。' }
    ],
    after: [
      { who: 'c4_npc2', text: '火灭了。灭得干净，连灰都不烫。' },
      { who: 'c4_npc3', text: '界石不动了。它回到了去年的位置。' },
      { who: 'guide', text: '四块碑都点过了。它们不在钉地脉——它们在钉同一个东西的四个角。' },
      { who: 'c4_npc1', text: '那东西在哪儿？' },
      { who: 'guide', text: '在我们脚下，也在我们上面。这四章，只是它的边。' }
    ]
  }
};

// ---------------------------------------------------------------------------
// QUESTS — 4 章 × 4 幕 = 16 条，每幕 1 条
// 单章链条：向导对话 → 清怪 → 开箱/采集 → 点方碑 → Boss → 回访 NPC
// step 类型：goto | talk | kill | collect | use
//   goto:    target = 'wp' | 'ruin' | 'boss'
//   talk:    target = npc id
//   kill:    target = 'slime'|'raider'|'mage'|'golem'|'specter'|'beast'|'elite'|'boss'
//   collect: target = 'chest'
//   use:     target = 'monument'
// ---------------------------------------------------------------------------
const QUESTS = [
  // ============================ c1 风起之野 ============================
  {
    id: 'c1a1q1',
    chapter: 1,
    act: 1,
    title: '风里的脚印',
    desc: '界桩插在低处，风把话留在高处。先找到带路的人，再谈别的。',
    steps: [
      { type: 'goto', target: 'wp', n: 1, hint: '从出生地往西南走，界桩插在两块石头中间', marker: { x: -110, z: -124 } },
      { type: 'talk', target: 'c1_npc1', n: 1, hint: '引路人陶禾在界桩旁收绳', marker: { x: -132, z: -116 } },
      { type: 'kill', target: 'slime', n: 3, hint: '草根下钻出的风史莱姆，别站在下坡一侧', marker: { x: -150, z: -100 } },
      { type: 'kill', target: 'raider', n: 2, hint: '谷口有拾荒的人在拆铁架', marker: { x: -88, z: -112 } },
      { type: 'talk', target: 'c1_npc2', n: 1, hint: '牧风人敖岑在坡上找走失的羊', marker: { x: -138, z: -64 } }
    ],
    rewards: { primogems: 70, mora: 900, exp: 220, item: 'crystal' }
  },
  {
    id: 'c1a2q1',
    chapter: 1,
    act: 2,
    title: '测风架的残件',
    desc: '旧测风架塌了半边，铁架还站着。拆它的人分成两拨，弓手在上风处。',
    steps: [
      { type: 'goto', target: 'ruin', n: 1, hint: '西北角的测风架，铁骨歪向一边', marker: { x: -158, z: -88 } },
      { type: 'kill', target: 'raider', n: 3, hint: '从下坡方向逼过去，别让弓手拉开距离', marker: { x: -148, z: -74 } },
      { type: 'kill', target: 'beast', n: 2, hint: '野猪被火苗惊了，正往坡下冲', marker: { x: -124, z: -70 } },
      { type: 'collect', target: 'chest', n: 1, hint: '零件箱埋在桩下，盖子上压着三块石头', marker: { x: -152, z: -56 } },
      { type: 'talk', target: 'c1_npc3', n: 1, hint: '拆件匠陇七要当面点数', marker: { x: -134, z: -52 } }
    ],
    rewards: { primogems: 90, mora: 1300, exp: 320, item: 'shard' }
  },
  {
    id: 'c1a3q1',
    chapter: 1,
    act: 3,
    title: '梁下的方碑',
    desc: '梁下的方碑歪了半寸。半寸的歪，够地脉翻一整夜。',
    steps: [
      { type: 'goto', target: 'ruin', n: 1, hint: '梁下有一圈被人踩平的空地', marker: { x: -78, z: -76 } },
      { type: 'use', target: 'monument', n: 1, hint: '把手心的汗擦干，再碰碑上的字', marker: { x: -84, z: -64 } },
      { type: 'kill', target: 'elite', n: 1, hint: '碑一响，附近的重甲就会过来', marker: { x: -70, z: -52 } },
      { type: 'kill', target: 'slime', n: 3, hint: '余响找出口，出口在活物身上', marker: { x: -96, z: -46 } },
      { type: 'talk', target: 'c1_npc1', n: 1, hint: '回界桩去，把点碑的经过说清楚', marker: { x: -74, z: -96 } }
    ],
    rewards: { primogems: 110, mora: 1800, exp: 480, item: 'sigil' }
  },
  {
    id: 'c1a4q1',
    chapter: 1,
    act: 4,
    title: '风蚀巨像',
    desc: '巨像醒了。它不追你，它只是往前走；走到哪儿，那儿的碑就矮一寸。',
    steps: [
      { type: 'goto', target: 'boss', n: 1, hint: '巨像在梁下站着，脚下的碎石往上跳', marker: { x: -110, z: -70 } },
      { type: 'kill', target: 'boss', n: 1, hint: '别看它的脸，看它的脚', marker: { x: -110, z: -64 } },
      { type: 'talk', target: 'c1_npc2', n: 1, hint: '敖岑在数羊，数完才肯开口', marker: { x: -126, z: -86 } },
      { type: 'talk', target: 'c1_npc3', n: 1, hint: '陇七发现铁上长出新纹', marker: { x: -96, z: -82 } }
    ],
    rewards: { primogems: 150, mora: 2600, exp: 760, item: 'ore' }
  },

  // ============================ c2 苍岩台地 ============================
  {
    id: 'c2a1q1',
    chapter: 2,
    act: 1,
    title: '石阶与井口',
    desc: '台地的坡是石头砌的。踩空一级，要滚三层。',
    steps: [
      { type: 'goto', target: 'wp', n: 1, hint: '台地北坡有石阶，一级比一级高', marker: { x: 90, z: -114 } },
      { type: 'talk', target: 'c2_npc1', n: 1, hint: '矿工石卯在井口换灯油', marker: { x: 74, z: -104 } },
      { type: 'kill', target: 'golem', n: 2, hint: '石壳的东西走得慢，绕到侧后打', marker: { x: 58, z: -92 } },
      { type: 'kill', target: 'raider', n: 3, hint: '坡上有散兵在撬石缝里的楔子', marker: { x: 120, z: -96 } },
      { type: 'talk', target: 'c2_npc2', n: 1, hint: '守碑人段槐每天擦一遍碑', marker: { x: 102, z: -66 } }
    ],
    rewards: { primogems: 70, mora: 1000, exp: 240, item: 'crystal' }
  },
  {
    id: 'c2a2q1',
    chapter: 2,
    act: 2,
    title: '矿道第三层',
    desc: '井打到第三层就得停。塌的那半边，土是新的，不是本地人翻的。',
    steps: [
      { type: 'goto', target: 'ruin', n: 1, hint: '矿道口塌了半边，新土颜色发亮', marker: { x: 46, z: -64 } },
      { type: 'kill', target: 'golem', n: 3, hint: '第三层的石壳被惊醒了', marker: { x: 38, z: -78 } },
      { type: 'kill', target: 'slime', n: 3, hint: '岩史莱姆贴在井壁上，别用刀背去拍', marker: { x: 132, z: -72 } },
      { type: 'collect', target: 'chest', n: 1, hint: '矿工的箱子压在支撑木下', marker: { x: 56, z: -52 } },
      { type: 'talk', target: 'c2_npc3', n: 1, hint: '窑工卫三要看那批料', marker: { x: 70, z: -46 } }
    ],
    rewards: { primogems: 90, mora: 1400, exp: 340, item: 'shard' }
  },
  {
    id: 'c2a3q1',
    chapter: 2,
    act: 3,
    title: '台心的碑',
    desc: '碑今夜响过三次。第三声落下时，字多了一笔。',
    steps: [
      { type: 'goto', target: 'ruin', n: 1, hint: '台心有一圈石栏，栏外是空的', marker: { x: 128, z: -52 } },
      { type: 'use', target: 'monument', n: 1, hint: '等它响第三次再点，早了不算', marker: { x: 126, z: -42 } },
      { type: 'kill', target: 'elite', n: 2, hint: '重甲两人一组，从不分开', marker: { x: 110, z: -36 } },
      { type: 'kill', target: 'slime', n: 3, hint: '石缝里的余响都往碑下挤', marker: { x: 96, z: -58 } },
      { type: 'talk', target: 'c2_npc2', n: 1, hint: '段槐要亲自看字有没有多', marker: { x: 100, z: -64 } }
    ],
    rewards: { primogems: 110, mora: 1900, exp: 500, item: 'book' }
  },
  {
    id: 'c2a4q1',
    chapter: 2,
    act: 4,
    title: '磐岩守望者',
    desc: '守望者每来一次，碑就矮一寸。这一次它没打算回去。',
    steps: [
      { type: 'goto', target: 'boss', n: 1, hint: '它从台心往南走，一步一寸', marker: { x: 90, z: -60 } },
      { type: 'kill', target: 'boss', n: 1, hint: '别站在它要走的地方', marker: { x: 90, z: -56 } },
      { type: 'talk', target: 'c2_npc1', n: 1, hint: '石卯要下井看有没有塌', marker: { x: 76, z: -74 } },
      { type: 'talk', target: 'c2_npc3', n: 1, hint: '卫三的窑里传出一声闷响', marker: { x: 64, z: -88 } }
    ],
    rewards: { primogems: 150, mora: 2700, exp: 780, item: 'ore' }
  },

  // ============================== c3 墟海 ==============================
  {
    id: 'c3a1q1',
    chapter: 3,
    act: 1,
    title: '渡口无雾',
    desc: '船要横着靠岸。直着靠，浪会把它推回去。',
    steps: [
      { type: 'goto', target: 'wp', n: 1, hint: '渡口在浅滩边，桩上系着三条船', marker: { x: -80, z: 66 } },
      { type: 'talk', target: 'c3_npc1', n: 1, hint: '摆渡人芦汀只在雾散时开船', marker: { x: -96, z: 78 } },
      { type: 'kill', target: 'slime', n: 3, hint: '水边的史莱姆结成一团，别踩进去', marker: { x: -110, z: 92 } },
      { type: 'kill', target: 'specter', n: 2, hint: '墙影里有人形的雾在走', marker: { x: -52, z: 86 } },
      { type: 'talk', target: 'c3_npc2', n: 1, hint: '渔人阿沅的网挂上了瓦片', marker: { x: -112, z: 116 } }
    ],
    rewards: { primogems: 70, mora: 900, exp: 230, item: 'crystal' }
  },
  {
    id: 'c3a2q1',
    chapter: 3,
    act: 2,
    title: '三里之外',
    desc: '退潮三里，露出第二层台阶。台阶朝上走，可这座城是沉的。',
    steps: [
      { type: 'goto', target: 'ruin', n: 1, hint: '顺着退潮的方向走，第三里尽头有台阶', marker: { x: -34, z: 124 } },
      { type: 'kill', target: 'specter', n: 3, hint: '雾里的影子会顺着水声贴过来', marker: { x: -40, z: 108 } },
      { type: 'kill', target: 'raider', n: 2, hint: '有人先到了，正往墙上凿洞', marker: { x: -58, z: 136 } },
      { type: 'collect', target: 'chest', n: 1, hint: '箱子上缠着水草，锁是新的', marker: { x: -26, z: 96 } },
      { type: 'talk', target: 'c3_npc3', n: 1, hint: '冰窖看守麦冬想问一件东西的来路', marker: { x: -46, z: 142 } }
    ],
    rewards: { primogems: 90, mora: 1300, exp: 330, item: 'shard' }
  },
  {
    id: 'c3a3q1',
    chapter: 3,
    act: 3,
    title: '倒钉的碑',
    desc: '碑在水底，倒着钉。尖朝上，钉的是天。',
    steps: [
      { type: 'goto', target: 'ruin', n: 1, hint: '西岸的水下，退潮才看得见碑尖', marker: { x: -126, z: 130 } },
      { type: 'use', target: 'monument', n: 1, hint: '碑是倒的，字要反着读', marker: { x: -122, z: 140 } },
      { type: 'kill', target: 'elite', n: 1, hint: '水里浮上来一个穿重甲的东西', marker: { x: -104, z: 146 } },
      { type: 'kill', target: 'slime', n: 3, hint: '水史莱姆在碑脚积了一层', marker: { x: -134, z: 110 } },
      { type: 'talk', target: 'c3_npc1', n: 1, hint: '芦汀的篙插不住了', marker: { x: -96, z: 134 } }
    ],
    rewards: { primogems: 110, mora: 1800, exp: 470, item: 'book' }
  },
  {
    id: 'c3a4q1',
    chapter: 3,
    act: 4,
    title: '潮汐之喉',
    desc: '水面往下凹的时候，就是它在吸。',
    steps: [
      { type: 'goto', target: 'boss', n: 1, hint: '水面凹下去的地方，就是它的口', marker: { x: -80, z: 120 } },
      { type: 'kill', target: 'boss', n: 1, hint: '打它的时候别停，水会等你停', marker: { x: -80, z: 126 } },
      { type: 'talk', target: 'c3_npc2', n: 1, hint: '阿沅捞上来一只完整的碗', marker: { x: -98, z: 102 } },
      { type: 'talk', target: 'c3_npc3', n: 1, hint: '麦冬开了最深那格', marker: { x: -62, z: 108 } }
    ],
    rewards: { primogems: 150, mora: 2600, exp: 760, item: 'sigil' }
  },

  // ============================= c4 熔风谷 =============================
  {
    id: 'c4a1q1',
    chapter: 4,
    act: 1,
    title: '热风与界石',
    desc: '热风从谷口灌进来。走三十步，嗓子就开始疼。',
    steps: [
      { type: 'goto', target: 'wp', n: 1, hint: '谷口那块界石，去年在别处', marker: { x: 110, z: 66 } },
      { type: 'talk', target: 'c4_npc1', n: 1, hint: '鼓风匠焦六在风口背风站着', marker: { x: 94, z: 76 } },
      { type: 'kill', target: 'slime', n: 3, hint: '火史莱姆滚过来时，地面先烫', marker: { x: 78, z: 90 } },
      { type: 'kill', target: 'beast', n: 2, hint: '谷里还有会追人的东西', marker: { x: 142, z: 86 } },
      { type: 'talk', target: 'c4_npc2', n: 1, hint: '锻造师陆照只在淬火的间隙说话', marker: { x: 126, z: 120 } }
    ],
    rewards: { primogems: 70, mora: 1000, exp: 250, item: 'crystal' }
  },
  {
    id: 'c4a2q1',
    chapter: 4,
    act: 2,
    title: '窑上的红砖',
    desc: '这批砖红得不对。红得像里面有东西在烧。',
    steps: [
      { type: 'goto', target: 'ruin', n: 1, hint: '废窑在南坡，烟三十年没停过', marker: { x: 64, z: 128 } },
      { type: 'kill', target: 'raider', n: 3, hint: '拆窑的人带了戟，别贴太近', marker: { x: 58, z: 112 } },
      { type: 'kill', target: 'mage', n: 1, hint: '有人站在窑顶念东西，火就往上长', marker: { x: 156, z: 116 } },
      { type: 'collect', target: 'chest', n: 1, hint: '砖垛后面有个没上锁的箱', marker: { x: 72, z: 146 } },
      { type: 'talk', target: 'c4_npc3', n: 1, hint: '运炭人耿娘要问界石的事', marker: { x: 90, z: 138 } }
    ],
    rewards: { primogems: 90, mora: 1400, exp: 350, item: 'shard' }
  },
  {
    id: 'c4a3q1',
    chapter: 4,
    act: 3,
    title: '界石之内',
    desc: '界石去年在这边，今年在那边。线是它自己挪的。',
    steps: [
      { type: 'goto', target: 'ruin', n: 1, hint: '东侧的界石挪过位，地上留着旧坑', marker: { x: 150, z: 136 } },
      { type: 'use', target: 'monument', n: 1, hint: '这块碑要烧热了才认字', marker: { x: 146, z: 142 } },
      { type: 'kill', target: 'elite', n: 2, hint: '精英不走直线，它们会绕', marker: { x: 132, z: 154 } },
      { type: 'kill', target: 'slime', n: 3, hint: '界石一动，火史莱姆就往这边聚', marker: { x: 162, z: 124 } },
      { type: 'talk', target: 'c4_npc2', n: 1, hint: '陆照的砧子熔了半边', marker: { x: 136, z: 132 } }
    ],
    rewards: { primogems: 110, mora: 2000, exp: 520, item: 'book' }
  },
  {
    id: 'c4a4q1',
    chapter: 4,
    act: 4,
    title: '熔心赤王',
    desc: '炉心不是炉，是它张着的口。它烧的是自己，所以不会累。',
    steps: [
      { type: 'goto', target: 'boss', n: 1, hint: '炉心在谷底正中，热气会把脚底烤软', marker: { x: 110, z: 120 } },
      { type: 'kill', target: 'boss', n: 1, hint: '它烧了几百年，没人给它添过柴', marker: { x: 110, z: 126 } },
      { type: 'talk', target: 'c4_npc1', n: 1, hint: '焦六要重新拉起风箱', marker: { x: 96, z: 106 } },
      { type: 'talk', target: 'c4_npc3', n: 1, hint: '耿娘的空筐还压在肩上', marker: { x: 124, z: 90 } }
    ],
    rewards: { primogems: 160, mora: 3000, exp: 900, item: 'ore' }
  }
];

// ---------------------------------------------------------------------------
// SPAWNS — 每章 8–10 组；Boss 单独放在章中心 (0,+20) 偏移处，n:1
// defId 取值限于 26 种敌人定义
// ---------------------------------------------------------------------------
const SPAWNS = {
  c1: [
    { defId: 'anemo_slime', x: -148, z: -104, n: 3 },
    { defId: 'anemo_slime', x: -126, z: -58, n: 4 },
    { defId: 'raider', x: -98, z: -104, n: 3 },
    { defId: 'raider_bow', x: -140, z: -72, n: 2 },
    { defId: 'raider_axe', x: -88, z: -118, n: 2 },
    { defId: 'beast_boar', x: -70, z: -60, n: 3 },
    { defId: 'beast_wolf', x: -136, z: -44, n: 2 },
    { defId: 'specter', x: -76, z: -96, n: 2 },
    { defId: 'elite_guard', x: -112, z: -44, n: 1, elite: true },
    { defId: 'boss_wind', x: -110, z: -70, n: 1 }
  ],
  c2: [
    { defId: 'geo_slime', x: 58, z: -96, n: 3 },
    { defId: 'geo_slime', x: 126, z: -64, n: 4 },
    { defId: 'golem', x: 44, z: -70, n: 2 },
    { defId: 'golem_geo', x: 132, z: -44, n: 2 },
    { defId: 'elite_guard', x: 72, z: -46, n: 1, elite: true },
    { defId: 'elite_axe', x: 108, z: -40, n: 1, elite: true },
    { defId: 'raider_axe', x: 156, z: -92, n: 2 },
    { defId: 'beast_boar', x: 30, z: -106, n: 3 },
    { defId: 'golem', x: 96, z: -118, n: 1 },
    { defId: 'boss_rock', x: 90, z: -60, n: 1 }
  ],
  c3: [
    { defId: 'hydro_slime', x: -112, z: 88, n: 4 },
    { defId: 'hydro_slime', x: -44, z: 124, n: 3 },
    { defId: 'specter', x: -58, z: 140, n: 3 },
    { defId: 'specter_hydro', x: -124, z: 132, n: 2 },
    { defId: 'mage_hydro', x: -30, z: 96, n: 2 },
    { defId: 'cryo_slime', x: -96, z: 154, n: 3 },
    { defId: 'raider_bow', x: -140, z: 96, n: 2 },
    { defId: 'beast_wolf', x: -70, z: 66, n: 2 },
    { defId: 'elite_mage', x: -108, z: 148, n: 1, elite: true },
    { defId: 'boss_tide', x: -80, z: 120, n: 1 }
  ],
  c4: [
    { defId: 'pyro_slime', x: 78, z: 84, n: 4 },
    { defId: 'pyro_slime', x: 146, z: 120, n: 3 },
    { defId: 'mage_pyro', x: 64, z: 132, n: 2 },
    { defId: 'raider_axe', x: 158, z: 96, n: 3 },
    { defId: 'elite_guard', x: 86, z: 142, n: 1, elite: true },
    { defId: 'elite_axe', x: 140, z: 146, n: 1, elite: true },
    { defId: 'elite_mage', x: 120, z: 72, n: 1, elite: true },
    { defId: 'beast_wolf', x: 66, z: 108, n: 2 },
    { defId: 'raider', x: 100, z: 58, n: 3 },
    { defId: 'boss_ember', x: 110, z: 120, n: 1 }
  ]
};

// ---------------------------------------------------------------------------
// STORY — 6 段世界观短文
// ---------------------------------------------------------------------------
const STORY = [
  '碑不是人立的。有人说是大地自己长出来的，也有人说是被谁钉下去的。能确定的是：碑立在哪儿，哪儿的地就不动；碑一歪，土就往上翻，水就从底下冒出来。四野的人不看天，看碑。',

  '万物退场都会剩一点声音。石头砸过的地方留下闷响，火烧过的地方留下噼啪，人走过的地方留下脚步。这些声音不会消失，只是慢下来，堆在低处。人们叫它余响。余响本身不伤人，堆得太密才伤人。',

  '能听见余响的人不多。听见了还能让它们排队的人，更少。排队的法子不难：你得先认出哪一声是自己的，把它放到最前面，后面的才会跟着站好。做得到这一步的，叫回响者。大多数人一辈子只听见自己的那一声。',

  '四块地方脾性不同，碑的用法也不同。风起之野的风从不歇，碑要拿石头敲；苍岩台地一层叠一层，碑要天天擦；墟海原是城、后来沉了，碑得沉在水里等退潮；熔风谷的火从地下烧上来，碑要烧热了才认字。',

  '每块碑上都有字，字不多，也不成句。守碑的人说那不是给人看的，是给地看的——地要记账，记谁在什么时候欠了它一次。字会变多，也会变少。变多的时候，通常是有人来求过什么；变少的时候，没人敢问。',

  '「回响者」这名字听着响，其实是件安静的事：你要一直听，一直排。排不上队的声音会自己找出口，而出口一般在活物身上。所以四野的人见了回响者，一半敬，一半躲。他们不知道该谢你，还是该让你快点走。'
];

// ---------------------------------------------------------------------------
// CHAPTER_INTRO — 章节标题页短文
// ---------------------------------------------------------------------------
const CHAPTER_INTRO = {
  c1: '风把土吹走，只剩石头和草根。巨像在梁下站着，身上每一道凹痕都是风磨出来的。它是这片野上唯一不动的影子。',
  c2: '台地的石头一层一层，像有人码过。井打到第三层就得停。台心那块碑今夜会响，响三次，就该有人去点。',
  c3: '这里原本是城。城沉了，水没走。退潮时能走三里，三里之后脚下不再是路。潮汐之喉在下面张着口，水面凹下去的地方就是它。',
  c4: '风是热的，吸一口嗓子疼一天；地上就有火，可它不听话。熔风谷的人把火当邻居：不亲近，也不敢搬走。炉心那位烧了几百年，没人给它添过柴。'
};

// ---------------------------------------------------------------------------
// 导出：全部六个符号
// ---------------------------------------------------------------------------
export { NPCS, DIALOGUES, QUESTS, SPAWNS, STORY, CHAPTER_INTRO };
