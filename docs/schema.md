# 数据契约（schema）

> 本文定义「语文小站」`data/` 下 **8 个数据文件、14 个导出常量** 的字段契约，以及 `cpacks/` 内容包的格式与归属关系。它是内容写手与校验脚本 `cpacks/validate.mjs` 的共同依据；`data/*.js` 全部由 `cpacks/apply.py` 从内容包**全量再生**而来，不是手写文件。
>
> 模式来源：参考项目 `english-study` 的「内容片段包 + 幂等合并 + 字段契约校验」。区别在于合并策略——参考项目向既有 `data/*.js` 做锚点增量插入，本项目改为**全量再生**：`data/*.js` 的内容完全由 `cpacks/*.json` 决定，每次运行都从头重写，因此 data 文件永远不需要、也不允许手改。

---

## 一、总则

1. **文本全部简体中文**（引例原句、名言原文除外）。
2. **条目一律不写 id**：合并时由 `apply.py` 自动生成「包名-序号」（序号从 1 起）。例：`cpacks/tb-7.json` 第 3 条 → `id: "tb-7-3"`。包内嵌套层级（试卷的题、名著的问答、课文的思考题等）**一律不设 id**，也不做任何互引。
3. **长文用字符串数组分段**：凡正文类长文（原文、语篇、梗概、范文等），字段类型为 `str[]`，每个元素是一个自然段；短说明（赏析一句、公式、题干）用单个 `str`。
4. **禁止跨文件引用**：任何条目不得用 id、下标或「见某条」指向其他文件或其他条目，需要的内容就地内联。常量之间相互独立，可单独为空。
5. **不用布尔与空值**：可选字段不写即缺省，不要写 `null`、`true`、`false`、`""`。
6. **空数组合法**：内容未合并阶段，14 个常量均为 `[]`，此时校验也必须通过。
7. `data/*.js` 是生成物，文件头第一行注释固定为：`// 由 cpacks/apply.py 生成，勿手改`。

---

## 二、包格式（cpacks/<包名>.json）

- 一个包 = **一个 JSON 数组**，数组元素为对象（条目），对象键名遵循下文各常量的字段契约。
- 必须是合法 JSON：UTF-8、无注释、无尾逗号、键名带双引号。
- 条目一律不写 `id`（写了会被 `apply.py` 拒绝）。
- `cpacks/` 下出现**归属表之外**的包名，视为错误，`apply.py` 拒绝合并（防止内容被静默丢弃）。
- 任何包 JSON 解析失败或结构非法（顶层不是数组、条目不是对象、条目带 id），`apply.py` **不写任何文件**并以非 0 退出。

```json
[
  { "title": "观沧海", "author": "曹操", "stage": "初中", "grade": "七上" }
]
```

---

## 三、包归属表（31 个包 → 14 个常量 → 8 个文件）

同常量多包**按表中行序拼接**（即各包文件名在本表内的排列顺序，从上到下首尾相接），条目 id 中的序号在各包内部各自从 1 起。

| cpacks 包名 | → 导出常量 | 所在文件 |
| --- | --- | --- |
| `classics-junior-poem` | classics | data/classics.js |
| `classics-junior-prose` | classics | data/classics.js |
| `classics-senior` | classics | data/classics.js |
| `tb-7` | textbooks | data/textbooks.js |
| `tb-8` | textbooks | data/textbooks.js |
| `tb-9` | textbooks | data/textbooks.js |
| `tb-senior` | textbooks | data/textbooks.js |
| `basics-zyxz` | basics | data/basics.js |
| `basics-cy` | basics | data/basics.js |
| `basics-bjbd` | basics | data/basics.js |
| `basics-xxyy` | basics | data/basics.js |
| `basics-whcs` | basics | data/basics.js |
| `reading-jssw` | readings | data/reading.js |
| `reading-xsylw` | readings | data/reading.js |
| `reading-smfwl` | readings | data/reading.js |
| `reading-wyw` | readings | data/reading.js |
| `books-junior` | books | data/books.js |
| `books-senior` | books | data/books.js |
| `writing-prompts` | prompts | data/writing.js |
| `writing-skills` | skills | data/writing.js |
| `writing-materials-cl` | materials | data/writing.js |
| `writing-materials-mj` | materials | data/writing.js |
| `writing-essays` | essays | data/writing.js |
| `exam-zhongkao-a` | exams | data/exams.js |
| `exam-zhongkao-b` | exams | data/exams.js |
| `exam-gaokao-a` | exams | data/exams.js |
| `exam-gaokao-b` | exams | data/exams.js |
| `knowledge-whcs` | culture | data/knowledge.js |
| `knowledge-sf` | devices | data/knowledge.js |
| `knowledge-wyw` | wenyanWords | data/knowledge.js |
| `knowledge-mb` | templates | data/knowledge.js |

---

## 四、通用类型记号

| 记号 | 含义 |
| --- | --- |
| `str` | 非空字符串（去首尾空白后长度 > 0） |
| `str[]` | 字符串数组（元素均为非空字符串，且互不重复，避免列表渲染 key 冲突） |
| `num` | 有限数字 |
| `[{…}]` | 对象数组，元素字段见说明 |
| （可选） | 字段可以整体不写；一旦写了就必须满足契约 |

**共享枚举：**

- `stage`（学段）：`初中` / `高中`（课文、古诗文、名著）
- `stage`（考试）：`中考` / `高考` / `通用`（基础题、写作、模板；语篇与试卷只取前两个）
- `grade`（册别）：`七上` `七下` `八上` `八下` `九上` `九下` `必修上` `必修下` `选必上` `选必中` `选必下`。约束：`stage` 为 `初中` 时取前 6 个，`stage` 为 `高中` 时取后 5 个。

---

## 五、data/classics.js → `classics`（古诗文）

一篇一首（一则），覆盖统编版课内古诗文与课外诵读篇目。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 「包名-序号」，apply.py 自动生成，写包时不写 |
| title | str | 必填 | 篇名，如「观沧海」 |
| author | str | 必填 | 作者；无名氏写「佚名」 |
| dynasty | str | 必填 | 朝代，如「东汉末」「唐」「宋」 |
| genre | str | 必填 | 诗文类枚举：`诗` / `词` / `曲` / `文` |
| stage | str | 必填 | `初中` / `高中` |
| grade | str | 必填 | 册别枚举，须与 stage 对应（见第四节） |
| text | str[] | 必填 | 原文分段，逐字准确；**段数须与 translation 一一对齐** |
| translation | str[] | 必填 | 译文分段，按位置与 text 逐段对照 |
| notes | [{word, explain}] | 必填 | 注释，≥1 条；word=被注字词，explain=注释内容 |
| appreciation | str | 必填 | 赏析：写法 + 情感 + 意象 |
| examPoints | str[] | 必填 | 考点，≥1 条 |
| dictation | [{q, a}] | 必填 | 默写题，≥1 道；q=题目（直接默写或理解性默写），a=答案句子 |

**示例条目：**

```js
{
  id: 'classics-junior-poem-1',
  title: '观沧海',
  author: '曹操',
  dynasty: '东汉末',
  genre: '诗',
  stage: '初中',
  grade: '七上',
  text: [
    '东临碣石，以观沧海。',
    '水何澹澹，山岛竦峙。',
    '树木丛生，百草丰茂。',
    '秋风萧瑟，洪波涌起。',
    '日月之行，若出其中；星汉灿烂，若出其里。',
    '幸甚至哉，歌以咏志。',
  ],
  translation: [
    '向东登上碣石山，来观赏那苍茫的大海。',
    '海水多么宽阔浩荡，山岛高高地挺立在海边。',
    '岛上树木丛生，各种草长得很繁茂。',
    '秋风吹动树木发出萧瑟的声响，海中翻涌着巨大的波涛。',
    '日月的运行，好像出自这大海之中；灿烂的银河，好像出自这大海之间。',
    '庆幸得很，好极了，就用这首诗歌来抒发自己的心志吧。',
  ],
  notes: [
    { word: '临', explain: '到达，登上。' },
    { word: '碣石', explain: '山名，在今河北昌黎。' },
    { word: '澹澹', explain: '水波荡漾的样子。' },
    { word: '竦峙', explain: '耸立。竦、峙，都是挺立的意思。' },
    { word: '星汉', explain: '银河。' },
  ],
  appreciation: '全诗以「观」字统领，由实到虚：先写大海吞吐日月、含蓄星汉的壮阔景象，再借想象抒写博大胸襟与建功立业的豪情。景物描写动静结合，「涌」字写尽沧海气势，是曹操诗「慷慨悲壮」风格的代表。',
  examPoints: [
    '默写：全诗为必背篇目，重点「澹澹」「竦峙」「星汉」等易错字',
    '赏析：借景抒情、虚实结合的手法及「日月之行」四句的想象',
    '情感：统一天下、建功立业的雄心壮志',
  ],
  dictation: [
    { q: '东临碣石，__________。', a: '以观沧海' },
    { q: '诗中借想象表现大海吞吐日月星辰、体现诗人博大胸襟的句子是：__________，__________；__________，__________。', a: '日月之行，若出其中；星汉灿烂，若出其里' },
  ],
}
```

---

## 六、data/textbooks.js → `textbooks`（课文）

统编版教材每一课一条（教读、自读、古诗文、整本书阅读导引均含）。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| stage | str | 必填 | `初中` / `高中` |
| grade | str | 必填 | 册别枚举，须与 stage 对应 |
| unit | num | 必填 | 教材单元序号，整数 ≥1；册末「古诗词诵读」等无单元号栏目统一写 `0` |
| title | str | 必填 | 课名，如「春」 |
| author | str | 必填 | 作者，无名氏写「佚名」 |
| genre | str | 必填 | 文体枚举：`记叙文` / `散文` / `小说` / `诗歌` / `戏剧` / `议论文` / `说明文` / `文言文` / `新闻` / `演讲` |
| authorInfo | str | 必填 | 作者简介（生平、代表作、文学地位） |
| summary | str | 必填 | 核心内容概括 |
| keyPoints | str[] | 必填 | 精讲要点（段落精讲、写法、文体知识），≥2 条 |
| questions | [{q, a}] | 必填 | 理解问答，≥1 题；q=问题，a=参考答案 |
| examPoints | str[] | 必填 | 常考考点，≥1 条 |

**示例条目：**

```js
{
  id: 'tb-7-1',
  stage: '初中',
  grade: '七上',
  unit: 1,
  title: '春',
  author: '朱自清',
  genre: '散文',
  authorInfo: '朱自清（1898—1948），字佩弦，号秋实，江苏扬州人，现代散文家、诗人、学者。散文风格朴素缜密、清隽沉郁，代表作有《背影》《荷塘月色》《匆匆》等，收入中学语文教材多篇。',
  summary: '全文以「盼春—绘春—赞春」为线索，围绕春草、春花、春风、春雨、迎春五幅图画，用细腻的观察与多感官描写，写尽早春的生机与喜悦，结尾以三个比喻句赞美春天的新、美、力。',
  keyPoints: [
    '结构精讲：盼春（总起）→ 绘春（五幅图画）→ 赞春（三喻收束），首尾呼应，思路清晰',
    '写法精讲：多感官描写（视觉、听觉、嗅觉、触觉）与拟人、比喻、排比的综合运用，如「红的像火，粉的像霞，白的像雪」',
    '文体知识：写景抒情散文「情景交融」的典型样本，常与《济南的冬天》对比考查',
  ],
  questions: [
    { q: '文章结尾三个比喻句的顺序能否调换？为什么？', a: '不能。三句分别对应春天的「新」「美」「力」，由生长到姿容再到力量，层层递进，且与全文赞颂春天生机勃勃的主旨相合，调换会破坏递进逻辑。' },
    { q: '「小草偷偷地从土里钻出来」中「偷偷」「钻」用得好在哪里？', a: '「偷偷」赋予小草以人的情态，写出春草在不知不觉中破土而出的悄静；「钻」写出春草破土的挤劲与顽强生命力，一字传神，表现了作者发现春草的惊喜。' },
  ],
  examPoints: [
    '默写与填空：五幅图画的名称与顺序',
    '赏析：比喻、拟人句的表达效果（常考「钻」「闹」「酝酿」等字）',
    '对比阅读：与《济南的冬天》在写景角度与情感上的异同',
  ],
}
```

---

## 七、data/basics.js → `basics`（基础题）

一题一条，扁平结构。一个包内可混排选择与填空两种形态。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| type | str | 必填 | 题型枚举：`字音` / `字形` / `词语成语` / `病句` / `标点` / `修辞` / `语言运用` / `文化常识` |
| stage | str | 必填 | `中考` / `高考` / `通用` |
| question | str | 必填 | 题干 |
| options | str[] | 可选 | 选项文本，不带「A．」前缀（渲染层自动加字母）；**一旦带了就按选项题契约校验：≥2 个、互不重复、answer 为指向存在选项的大写字母** |
| answer | str 或 num 之外 | 必填 | 带 options 时：单个大写字母 `A`…，指向正确选项；不带 options 时：非空字符串（填空、简答参考答案），不应是单个大写字母 |
| explain | str | 必填 | 解析，必填非空；讲「为什么」与「怎么想」，不能只给答案 |

**示例条目：**

```js
{
  id: 'basics-zyxz-1',
  type: '字音',
  stage: '中考',
  question: '下列词语中加点字的读音完全正确的一项是（　）',
  options: [
    '称心（chèn）　惩罚（chéng）　娱乐（yú）',
    '称心（chèn）　惩罚（chěng）　娱乐（yú）',
    '称心（chēn）　惩罚（chéng）　娱乐（yú）',
    '称心（chèn）　惩罚（chéng）　娱乐（yù）',
  ],
  answer: 'A',
  explain: '「惩」读 chéng，易误读为 chěng；「称心如意」的「称」读 chèn，是「适合、相当」义；「娱乐」的「娱」读 yú，易误读为 yù。B 项惩、C 项称、D 项娱注音有误。',
}
```

---

## 八、data/reading.js → `readings`（语篇）

一篇一条，全部为本项目原创语篇（不取真题教辅）。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| kind | str | 必填 | 文体枚举：`记叙文` / `散文` / `小说` / `议论文` / `说明文` / `非连续性文本` / `文言文` |
| stage | str | 必填 | `中考` / `高考` |
| title | str | 必填 | 篇名（自拟） |
| source | str | 必填 | 来源标注，须含「原创」二字，固定写「原创」 |
| passages | str[] | 必填 | 正文分段，≥1 段；图表类用文字表格呈现在段内 |
| questions | [{q, answer, explain, skill}] | 必填 | 题目 ≥1 道；q=题干，answer=参考答案，explain=解析非空，skill=能力点（如「概括」「词句赏析」「段落作用」「论证方法」「断句」「翻译」「信息筛选」） |
| notes | [{word, explain}] | 可选 | 注释；**kind 为「文言文」时必填且 ≥1 条** |
| method | str | 必填 | 本篇方法小结：这类文体怎么读、这套题怎么破 |

**示例条目：**

```js
{
  id: 'reading-wyw-1',
  kind: '文言文',
  stage: '中考',
  title: '苦竹记',
  source: '原创',
  passages: [
    '余家老圃善种苦竹。春时移根，夏即成丛，其节疏而叶细，风过之，瑟瑟然如雨声。',
    '或问曰：「竹之美者众矣，君独种苦竹，何也？」圃笑曰：「甜竹遇旱则槁，苦竹遇旱弥坚。去岁大旱，园中草木尽枯，独此竹青青如故。」',
    '吾始知甘苦不在根株，而在其性。人之立身，亦犹是也。',
  ],
  notes: [
    { word: '老圃', explain: '经验丰富的老园丁。圃，种植蔬果的园地。' },
    { word: '槁', explain: '枯萎。' },
    { word: '弥', explain: '更加、越发。' },
    { word: '犹', explain: '如同、好像。' },
  ],
  questions: [
    { q: '用「/」给下面的句子断句。（限断两处）春时移根夏即成丛其节疏而叶细', answer: '春时移根/夏即成丛/其节疏而叶细', explain: '「春时移根」与「夏即成丛」季节对举、句式整齐，其间必断；「其节疏而叶细」转写竹之形态，另起一层。', skill: '断句' },
    { q: '解释文中「苦竹遇旱弥坚」的「弥」。', answer: '更加、越发。', explain: '语境是越旱越坚强，「弥」取「更加」义，与「欲盖弥彰」「仰之弥高」同。', skill: '实词' },
    { q: '把「人之立身，亦犹是也」翻译成现代汉语。', answer: '人立身处世，也是像这样的。', explain: '采分点：「立身」译作「立身处世」，「犹是」译作「像这样」，「亦」译作「也」。', skill: '翻译' },
    { q: '老圃独种苦竹的原因是什么？请用文中句子回答。', answer: '甜竹遇旱则槁，苦竹遇旱弥坚。', explain: '题干限定「用文中句子回答」，直接筛选老圃的原话即可，不必转述。', skill: '信息筛选' },
  ],
  method: '文言说理短文多借「问答」明观点：先借注释扫清字词读通事件，再抓住对话中的观点句（本文即「苦竹遇旱弥坚」），最后把物性与人事对应——末句由竹及人，主旨题自然落地。',
}
```

---

## 九、data/books.js → `books`（名著）

一部（一种）一条。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| title | str | 必填 | 书名，如「西游记」 |
| author | str | 必填 | 作者 |
| stage | str | 必填 | `初中` / `高中` |
| tagline | str | 必填 | 一句话简介 |
| plot | str[] | 必填 | 情节梗概分段，≥1 段 |
| characters | [{name, intro}] | 必填 | 主要人物 ≥2 人；name=姓名，intro=性格 + 相关情节 |
| themes | str[] | 必填 | 主题思想，≥1 条 |
| examPoints | str[] | 必填 | 常考考点，≥1 条 |
| quotes | str[] | 必填 | 精选名句，≥1 条 |
| faqs | [{q, a}] | 必填 | 简答题 ≥1 道，q=问题，a=参考答案 |
| quizzes | [{q, options, answer, explain}] | 必填 | 选择题 ≥1 道；options ≥2 个不带字母前缀，answer 为大写字母，explain 解析非空 |

**示例条目：**

```js
{
  id: 'books-junior-1',
  title: '西游记',
  author: '吴承恩',
  stage: '初中',
  tagline: '一部师徒四人降妖伏魔、历经九九八十一难终取真经的神魔小说。',
  plot: [
    '全书前七回写孙悟空出世、拜师学艺、大闹天宫被压五行山下；第八至十二回交代取经缘起，魏征斩龙、唐太宗入冥，唐僧奉旨西行。',
    '主体部分写唐僧收悟空、白龙马、八戒、沙僧为徒后，师徒一路降妖除魔，历九九八十一难，终达灵山取得真经，五圣成真。',
  ],
  characters: [
    { name: '孙悟空', intro: '桀骜不驯、敢于反抗，又忠诚机智。相关情节：大闹天宫、三打白骨精、真假美猴王。' },
    { name: '猪八戒', intro: '好吃懒做、贪恋女色，却憨厚淳朴、作战勇敢，是团队的润滑剂。相关情节：义激美猴王、四圣试禅心。' },
    { name: '唐僧', intro: '信念坚定、慈悲为怀，但肉眼凡胎、不辨真伪。相关情节：女儿国不动心、屡逐悟空又复收。' },
  ],
  themes: [
    '磨难与成长：八十一难是修心的隐喻，降妖亦是降伏心魔',
    '团队与信念：性格迥异的四人互补协作，靠共同信念走到灵山',
  ],
  examPoints: [
    '经典情节细节题：三打白骨精、三借芭蕉扇、真假美猴王的人物与顺序',
    '人物形象题：结合情节分析悟空的反抗精神与八戒的喜剧色彩',
    '主题理解题：「取经」的象征意义与磨难叙事',
  ],
  quotes: [
    '皇帝轮流做，明年到我家。（第七回）',
    '山高自有客行路，水深自有渡船人。（第七十四回）',
    '人心生一念，天地尽皆知。善恶若无报，乾坤必有私。',
  ],
  faqs: [
    { q: '简要概括「三打白骨精」的情节，并说明悟空三次被逐之外的这一次遭遇体现了什么。', a: '白骨精先后变作村姑、老妇、老翁迷惑唐僧，悟空三次识破并打杀，唐僧肉眼不辨真伪，怒而写贬书逐走悟空。情节体现悟空的火眼金睛与除恶务尽，也体现唐僧的不辨真伪与悟空被误解后的委屈忠心。' },
    { q: '「真假美猴王」一回中，谁最终识破了六耳猕猴？这说明什么？', a: '谛听听出真假却不敢说破，最终由如来佛祖辨明。说明二人容貌言语毫无二致，唯有法力至高者可鉴；此难实为悟空「二心」之争，是修心主题的又一体现。' },
  ],
  quizzes: [
    { q: '下列情节与人物对应不正确的一项是（　）', options: ['车迟国斗法——孙悟空与虎力、鹿力、羊力大仙', '四圣试禅心——黎山老母与三位菩萨试八戒', '误饮子母河水——唐僧与八戒', '凤仙郡求雨——猪八戒施法布雨'], answer: 'D', explain: '凤仙郡因郡主冒犯上天而三年无雨，是孙悟空劝善并最终求得降雨，与猪八戒无关。A、B、C 对应均正确。' },
  ],
}
```

---

## 十、data/writing.js → `prompts` / `skills` / `materials` / `essays`

一个文件四个常量。

### 10.1 `prompts`（作文题）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| title | str | 必填 | 题目（含引材料时的材料摘录） |
| stage | str | 必填 | `中考` / `高考` / `通用` |
| genre | str | 必填 | 枚举：`命题作文` / `半命题作文` / `材料作文` / `话题作文` / `任务驱动` |
| analyze | str | 必填 | 审题立意分析（审什么、关键词何在） |
| angles | str[] | 必填 | 立意角度，≥1 条（建议 3 条） |
| outline | str[] | 必填 | 提纲示范，≥1 条，每条一个写作步骤 |
| scorePoints | str[] | 必填 | 评分要点，≥1 条 |

**示例条目：**

```js
{
  id: 'writing-prompts-1',
  title: '跨越',
  stage: '中考',
  genre: '命题作文',
  analyze: '「跨越」是动词，必须写出一个「从这一边到那一边」的过程：跨越的对象可以是实体的（一道坎、一条河），更应是抽象的（怯懦、隔阂、瓶颈、失败）。审题要点是写出「跨越前之难—跨越中之挣—跨越后之变」，缺了过程就成了流水账。',
  angles: [
    '记叙角度：跨越自卑——从不敢举手到站上讲台，以一次具体经历写心理变化',
    '思辨角度：跨越不等于抛弃——跨越山丘不是为了蔑视来路，而是为了看见更远处',
    '群体角度：一代人的跨越——从父辈的绿皮车到今天的高铁，写时代里的接力',
  ],
  outline: [
    '开头：以一个具体的「坎」的场景切入，设悬——我今天必须面对它',
    '主体：两波三折——第一次尝试的退缩、关键人物的点拨、再次尝试时的心理挣扎',
    '高潮与结尾：跨越成功那一刻的细节特写 + 由事及理，点出「跨越的是坎，长出的是胆气」',
  ],
  scorePoints: [
    '立意：是否写出真实的「跨越过程」与心理转变，而非只写结果',
    '结构：波澜与详略，跨越中的挣扎是否成为重心',
    '语言：细节描写与心理描写的质量，结尾由事及理是否自然',
  ],
}
```

### 10.2 `skills`（写作技法）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| title | str | 必填 | 技法名，如「设置悬念，扣人心弦」 |
| genre | str | 必填 | 文体枚举：`记叙文` / `议论文` / `散文` / `应用文` |
| stage | str | 必填 | `中考` / `高考` / `通用` |
| intro | str | 必填 | 技法讲解（是什么、为什么有效） |
| template | str[] | 必填 | 结构模板，每条一段式，≥1 条 |
| dos | str[] | 必填 | 要这样，≥1 条 |
| donts | str[] | 必填 | 别这样，≥1 条 |
| upgrade | str | 可选 | 升格示例片段（原文片段 → 改后片段） |

**示例条目：**

```js
{
  id: 'writing-skills-1',
  title: '设置悬念，扣人心弦',
  genre: '记叙文',
  stage: '中考',
  intro: '悬念是把「答案」往后藏的艺术：先给出反常的画面或未完成的动作，让读者带着疑问往下走。阅卷场上，开头三十字内立起悬念的文章，天然比平铺直叙的多一分「想读完」的冲动。',
  template: [
    '开头（埋）：反常细节开场，如「奶奶的手，今天第一次抖了」',
    '中段（延）：一件件铺陈，每一次都给出部分线索又留下新疑问',
    '结尾（揭与回扣）：揭晓原因，并回望开头那个细节，让全文闭合',
  ],
  dos: [
    '悬念要与主旨相关，揭晓时能让读者「原来如此」并加深理解',
    '中段要持续「喂线索」，让读者始终差一步看穿',
  ],
  donts: [
    '不要为悬念而悬念，结尾揭晓的东西与主题无关',
    '不要把答案藏到底也不揭，变成故弄玄虚',
  ],
  upgrade: '原句：「今天奶奶病了，我很着急。」升格：「奶奶的粥，三十年来头一回没有在六点冒热气。」——把「病了」藏进细节，把「着急」交给读者。',
}
```

### 10.3 `materials`（素材）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| title | str | 必填 | 素材名，如「敦煌的樊锦诗」 |
| category | str | 必填 | 枚举：`人物` / `时新` / `名言` / `哲理` |
| theme | str | 必填 | 适用主题，如「坚守」「家国」「挫折」 |
| content | str | 必填 | 素材本体：事迹概述 / 事件描述 / 名言原文 / 哲理语段 |
| source | str | 可选 | 出处或背景说明；**category 为「名言」时必填**（写明作者与作品） |
| usage | str | 必填 | 化用示范：给出把这条素材嵌进作文的具体段落示范 |

**示例条目：**

```js
{
  id: 'writing-materials-cl-1',
  title: '敦煌的樊锦诗',
  category: '人物',
  theme: '坚守与热爱',
  content: '樊锦诗自北京大学毕业后扎根大漠五十余年，主持莫高窟的抢救性保护，推动「数字敦煌」让千年壁画在云端永生。从青丝到白发，她说「我心归处是敦煌」。',
  source: '据《我心归处是敦煌》及相关公开报道',
  usage: '写「坚守」可这样化用：「真正的坚守未必慷慨激昂。樊锦诗把大漠的风沙过成了日常，五十年只做一件事——让敦煌再活一千年。原来所谓热爱，不过是把别人眼中的苦，过成了自己心里的甜。」',
}
```

### 10.4 `essays`（范文）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| title | str | 必填 | 文题 |
| stage | str | 必填 | `中考` / `高考` |
| genre | str | 可选 | 枚举：`记叙文` / `议论文` / `散文` / `应用文` |
| essay | str[] | 必填 | 正文分段，≥1 段；**段数须与 comments 一一对齐** |
| comments | str[] | 必填 | 逐段点评（该段写法、作用与可提升处），按位置与 essay 对照 |
| highlight | str[] | 必填 | 亮点批注，≥1 条 |

**示例条目：**

```js
{
  id: 'writing-essays-1',
  title: '跨越',
  stage: '中考',
  genre: '记叙文',
  essay: [
    '讲台的第一级台阶，在我眼里高过一切。语文课代表把稿子塞给我时，纸角还带着她掌心的温度：「下周晨会，你读。」我张了张嘴，「我口吃」三个字在舌尖上转了三圈，终究没敢说出来。',
    '那个星期，我把那五百字读了不下一百遍。对着镜子读，对着阳台上的旧风扇读，甚至学着把字咬碎了、掰开了，一个一个往外送。周五夜里，我梦里都在打绊，惊醒时窗外已泛白。',
    '晨会上，我攥着稿纸走上台阶，膝盖在裤管里打颤。第一句出口就劈了叉，台下起了一阵细碎的响动。我停下来，深吸一口气——忽然想起镜子前的一百遍。声音落回稿纸，一字一字，竟越走越稳。读罢鞠躬，掌声响起来的时候，我发现自己已经站在台阶之上，而且，是笑着站在这里的。原来所谓跨越，跨的从来不是那一级台阶，是心里那道反复丈量的坎。',
  ],
  comments: [
    '开头用「高过一切」的夸张写怯懦，悬念与冲突一句立起；「三个字在舌尖上转了三圈」是心理外化的好细节。',
    '本段以「一百遍」的具体反复写准备过程，避免空喊决心；「梦里都在打绊」承接口吃设定，细节自洽。',
    '高潮写「劈叉—停顿—想起一百遍—变稳」的转折，结尾「笑着站在台阶之上」回扣首段，由事及理点题自然。可提升处：台下反应可再简省，以免冲淡内心主线。',
  ],
  highlight: [
    '「跨的是心里那道坎」：象征物（台阶）与心理障碍完全咬合，点题不生硬',
    '全篇细节链完整：稿纸的温度—旧风扇—梦里打绊—膝盖打颤，处处照应「口吃」设定',
  ],
}
```

---

## 十一、data/exams.js → `exams`（模拟卷）

一套卷一条。语篇全部原创。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| name | str | 必填 | 卷名，如「中考语文模拟卷（一）」 |
| stage | str | 必填 | `中考` / `高考` |
| duration | num | 必填 | 考试时长（分钟），正整数 |
| totalScore | num | 必填 | 卷面总分（120 / 150），正数 |
| sections | [{name, score, passage?, questions}] | 必填 | 板块数组 ≥1，按卷面顺序排列 |

**板块字段：** `name`（str，板块名）、`score`（num，板块分值）、`passage`（str，可选，**板块公共语篇**——整段阅读材料放这里，避免逐题重复；无公共语篇的板块不写）、`questions`（题目数组 ≥1）。

**题目字段（题不设 id）：**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| type | str | 必填 | 枚举：`选择题` / `填空题` / `默写题` / `简答题` / `翻译题` / `断句题` / `作文题` |
| stem | str | 必填 | 题干 |
| passage | str | 可选 | 仅本题使用的材料（如翻译原句）；公共材料放板块 passage |
| options | str[] | 可选 | 选项文本，不带「A．」前缀；**type 为「选择题」时必填**；一旦带 options 即按选项题契约（≥2 个、不重复、answer 为字母） |
| answer | str | 必填 | 带 options 时：单个大写字母；否则为参考答案文本（默写给完整答案、作文给参考立意与提纲） |
| score | num | 必填 | 本题分值，正数 |
| explain | str | 必填 | 解析，必填非空 |

**试卷契约：每个板块内各题 score 之和 = 板块 score；全部板块 score 之和 = totalScore。**

**示例条目：**

```js
{
  id: 'exam-zhongkao-a-1',
  name: '中考语文模拟卷（格式示例）',
  stage: '中考',
  duration: 120,
  totalScore: 120,
  sections: [
    {
      name: '一、积累与运用',
      score: 20,
      questions: [
        {
          type: '选择题',
          stem: '下列句子中成语使用不恰当的一项是（　）',
          options: [
            '台风过境，海边三间老屋首当其冲，瓦片被掀了个精光。',
            '期末复习阶段，同学们处心积虑地整理错题，查漏补缺。',
            '他讲的笑话幽默生动，教室里人人忍俊不禁。',
            '元宵灯会上各式花灯造型精巧，令人美不胜收。',
          ],
          answer: 'B',
          score: 4,
          explain: '「处心积虑」指千方百计地盘算（多含贬义），用于褒扬同学复习是贬词褒用。A「首当其冲」指最先受到攻击或遭遇灾难，使用正确；C、D 亦正确。',
        },
        {
          type: '默写题',
          stem: '默写填空。（6 分）（1）东临碣石，__________。（曹操《观沧海》）（2）__________，志在千里。（曹操《龟虽寿》）（3）会当凌绝顶，__________。（杜甫《望岳》）',
          answer: '（1）以观沧海（2）老骥伏枥（3）一览众山小',
          score: 6,
          explain: '易错字提示：「沧」不要写作「苍」，「骥」注意「冀」部，「览」中有「见」。理解性默写还需注意审清题干限定的句子。',
        },
        {
          type: '简答题',
          stem: '学校将于 4 月 23 日 14:00 在报告厅举行「图书漂流」活动启动仪式，请你以学生会的名义给语文李老师写一段邀请语，邀请她担任首漂嘉宾。（10 分）',
          passage: '学校定于 4 月 23 日（世界读书日）14:00 在报告厅举行「图书漂流」活动启动仪式，现需邀请一位教师担任「首漂嘉宾」，为活动启幕荐书。',
          answer: '示例：李老师您好！我是学生会×××。4 月 23 日 14:00，学校将在报告厅举行「图书漂流」活动启动仪式，诚邀您担任首漂嘉宾，为同学们启幕荐书。您的指点会让同学们受益良多，盼您拨冗出席！',
          score: 10,
          explain: '得体要点四项：称呼与自报身份、活动信息（时间地点事项）、邀请意图、谦敬语气（「诚邀」「拨冗」）。每缺一项酌情扣分。',
        },
      ],
    },
    {
      name: '二、古诗文阅读',
      score: 15,
      passage: '王生家贫而好学，无书，常假于邻。邻人吝之，不予。生乃抄于市肆，昼夜不辍。三年，遂通诸经，乡人皆师之。（本篇为原创示例语段）',
      questions: [
        {
          type: '选择题',
          stem: '下列加点词的解释，不正确的一项是（　）',
          options: ['常假于邻。假：借', '邻人吝之。吝：舍不得', '昼夜不辍。辍：停止', '乡人皆师之。师：老师'],
          answer: 'D',
          score: 3,
          explain: '「师」在此是意动用法，「以……为师」，全句意为「乡人都把他当作老师」。A、B、C 解释均正确。',
        },
        {
          type: '翻译题',
          stem: '把「生乃抄于市肆，昼夜不辍」翻译成现代汉语。（6 分）',
          answer: '王生就到街市上的书铺（抄书），从白天到黑夜都不停止。',
          score: 6,
          explain: '采分点：「乃」译「就」，「于市肆」补出「到书铺抄书」的场所，「辍」译「停止」。每错漏一处酌扣。',
        },
        {
          type: '简答题',
          stem: '邻人「吝之，不予」，王生是如何解决无书可读问题的？请简要概括。（6 分）',
          answer: '借不到书，他就到街市书铺抄书，昼夜不停地坚持三年，最终通晓各经。',
          score: 6,
          explain: '信息筛选题：扣住「抄于市肆」「不辍」「三年」三个要点作答，每个要点 2 分，只答「抄书」不完整。',
        },
      ],
    },
    {
      name: '三、现代文阅读',
      score: 45,
      passage: '巷口的修鞋匠老周，一个摊子摆了三十年。他的工具箱永远擦得锃亮，锥子、麻线分门别类，一丝不乱。有学生的鞋开了胶，急着上课，他总是先修学生的，自己的午饭凉透了也顾不上。有人劝他涨价，他摆摆手：「街坊的生意，讲的是个信字。」（本篇为原创示例语段）',
      questions: [
        { type: '选择题', stem: '下列对文章内容的理解，不正确的一项是（　）', options: ['「锃亮」的工具箱是老周对手艺敬重的写照', '先修学生的鞋，表现他把街坊的需要放在前头', '「讲的是个信字」是全文的点睛之句', '老周不肯涨价是因为手艺不值钱'], answer: 'D', score: 6, explain: 'D 项曲解文意：老周不涨价源于对街坊情分与「信」字的持守，并非手艺不值钱。' },
        { type: '简答题', stem: '请概括老周的形象特点。（9 分）', answer: '①敬重手艺、一丝不苟（工具箱锃亮、工具分类）；②热心利他、先人后己（先修学生的鞋，午饭顾不上）；③重信轻利、质朴本分（不肯涨价，讲「信」字）。', score: 9, explain: '概括人物题公式：特点（四字短语）+ 情节依据。三点各 3 分，只举例子不概括特点的减半给分。' },
        { type: '选择题', stem: '下面对「他摆摆手」这一动作的理解，正确的一项是（　）', options: ['写出老周的不耐烦', '写出老周的质朴与不假思索', '写出老周的疲惫', '与主题无关，只是写实'], answer: 'B', score: 6, explain: '「摆摆手」是下意识的动作，与「讲的是个信字」的自语相连，见其视守信为当然，质朴本色。' },
        { type: '简答题', stem: '请赏析「自己的午饭凉透了也顾不上」的表达效果。（12 分）', answer: '示例：以「凉透了」的细节从侧面写老周修鞋之专注与待人之热心；不动声色的白描比直陈「他很热心」更具体可感；一个「也」字暗含作者的心疼与敬意。', score: 12, explain: '赏析句公式：手法（细节/白描）+ 内容（写了什么）+ 效果（侧面衬托）+ 情感（含蓄的褒扬）。四层缺一层扣 3 分。' },
        { type: '简答题', stem: '文章以老周的一句话收束，有什么作用？（12 分）', answer: '示例：①借人物之口点明主旨「信」，含蓄有力；②口语自语的形式与人物身份相称，真实自然；③结尾留白，把「信」字留给读者回味。', score: 12, explain: '结尾作用题从三处答：内容（点题）、形式（与人物/文体相称）、效果（余味）。每层 4 分。' },
      ],
    },
    {
      name: '四、写作',
      score: 40,
      questions: [
        {
          type: '作文题',
          stem: '阅读下面的材料，按要求作文。（40 分）巷口的修鞋匠老周说：「街坊的生意，讲的是个信字。」生活中，总有一些人把一个字守了一辈子。请以「守住」为题，写一篇不少于 600 字的文章，文体不限（诗歌除外）。',
          answer: '参考立意：①守住信用——以一次守约的经历写承诺的分量；②守住手艺与匠心——借一位手艺人写慢与专；③守住家传的规矩与温情——以物件为线索。提纲参考：开头由一件旧物或一句家常话切入 → 中段一波三折写「差点没守住」→ 结尾回扣题眼，写守住之后心安。',
          score: 40,
          explain: '审题提示：题眼在「守」的持续性与「住」的完成感，宜写出「差一点守不住」的张力；空谈道理而无具体人事的记叙文，二类下起步。',
        },
      ],
    },
  ],
}
```

---

## 十二、data/knowledge.js → `culture` / `devices` / `wenyanWords` / `templates`

一个文件四个常量，均为速查条目，无 stage 筛选。

### 12.1 `culture`（文化常识词条）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| title | str | 必填 | 词条名，如「及笄」 |
| category | str | 必填 | 枚举：`称谓` / `官职` / `科举` / `历法` / `地理` / `礼仪` / `年龄` / `音乐` / `刑罚` |
| content | str | 必填 | 词条解释（含义、出处、用法） |

**示例条目：**

```js
{
  id: 'knowledge-whcs-1',
  title: '及笄',
  category: '年龄',
  content: '古代女子满十五岁束发加笄（簪子），表示成年，可以许嫁，故称「及笄」。语出《礼记·内则》「十有五年而笄」。同系列的年龄代称还有：豆蔻（女子十三四岁）、束发（男子十五岁）、弱冠（男子二十岁）、而立（三十岁）、不惑（四十岁）。',
}
```

### 12.2 `devices`（手法）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| type | str | 必填 | 枚举：`修辞` / `表现手法` / `描写方法` / `论证方法` |
| name | str | 必填 | 手法名，如「比喻」 |
| explain | str | 必填 | 概念界定 |
| example | str | 必填 | 课文示例（注明出处） |
| effect | str | 必填 | 答题效果句式（可直接套用的规范表述） |

**示例条目：**

```js
{
  id: 'knowledge-sf-1',
  type: '修辞',
  name: '比喻',
  explain: '用跟甲事物有相似点的乙事物来描写或说明甲事物，分明喻、暗喻、借喻三类。本体喻体必须是本质不同的事物，且有相似点。',
  example: '「野花遍地是：杂样儿，有名字的，没名字的，散在草丛里，像眼睛，像星星，还眨呀眨的。」（朱自清《春》）',
  effect: '运用比喻的修辞手法，把……比作……，生动形象地写出了……（事物的……特点），表达了作者……的情感。',
}
```

### 12.3 `wenyanWords`（文言实词虚词）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| kind | str | 必填 | 枚举：`实词` / `虚词` |
| word | str | 必填 | 字词，如「亡」 |
| meanings | [{sense, example, trans}] | 必填 | 义项数组 ≥1 项；sense=义项（含词性与释义），example=教材例句（注明篇名），trans=例句翻译 |
| usage | str | 必填 | 用法小结与辨析（怎么区分这些义项） |

**示例条目：**

```js
{
  id: 'knowledge-wyw-1',
  kind: '实词',
  word: '亡',
  meanings: [
    { sense: '①动词：逃走、逃亡', example: '「今亡亦死，举大计亦死。」（《陈涉世家》）', trans: '现在逃跑也是死，发动起义也是死。' },
    { sense: '②动词：灭亡', example: '「国恒亡。」（《生于忧患，死于安乐》）', trans: '（这样的）国家常常会灭亡。' },
    { sense: '③通「无」，没有', example: '「河曲智叟亡以应。」（《愚公移山》）', trans: '河曲智叟没有话来回答。' },
  ],
  usage: '辨析看搭配：亡与「走、逃」类语境相连取「逃亡」义；主语是国家、政权取「灭亡」义；后面接动词或与「无」互换讲得通，即为通假「无」。',
}
```

### 12.4 `templates`（答题模板）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| id | str | 生成 | 自动生成 |
| qtype | str | 必填 | 题型名，如「赏析词句题」「炼字题」 |
| module | str | 必填 | 枚举：`现代文` / `古诗文` |
| stage | str | 必填 | `中考` / `高考` / `通用` |
| formula | str | 必填 | 答题公式，如「手法 + 内容 + 效果 + 情感」 |
| steps | str[] | 必填 | 操作步骤，≥1 条 |
| example | {stem, answer} | 必填 | 例题示范；stem=题干，answer=规范答案示范 |

**示例条目：**

```js
{
  id: 'knowledge-mb-1',
  qtype: '赏析词句题',
  module: '现代文',
  stage: '中考',
  formula: '手法 + 内容 + 效果 + 情感',
  steps: [
    '判断手法：动词形容词看炼字，修辞结构看句式',
    '结合语境说内容：这个字/句写了什么景、什么人、什么事',
    '说效果：生动形象/含蓄隽永/突出强调……落到具体特点上',
    '落到情感或主旨：表达作者什么情感，或为下文什么服务',
  ],
  example: {
    stem: '请赏析「小草偷偷地从土里钻出来」中「钻」字的表达效果。',
    answer: '「钻」运用拟人化的炼字手法，写出春草破土而出时的一股挤劲，表现了小草顽强的生命力；一个字让春的萌动有了动感和力度，传达出作者发现春草时的惊喜之情。',
  },
}
```

---

## 十三、全局契约（validate.mjs 逐条执行）

1. **数组契约**：14 个导出常量都必须是数组；空数组合法，但条目存在时字段契约必须全部满足。
2. **id 唯一**：所有条目的 id 在全部常量范围内唯一，且符合「包名-序号」格式（`/^[a-z0-9][a-z0-9-]*-\d+$/`）。
3. **枚举取值**：所有声明了枚举的字段（genre、kind、type、stage、grade、category、module 等）必须取枚举值；grade 还须与 stage 对应。
4. **解析非空**：`basics.explain`、`books.quizzes[].explain`、`readings.questions[].explain`、`exams` 各题的 `explain` 必须为非空字符串。
5. **选项题**：凡带 `options` 的条目/题目：options ≥2 个且互不重复，`answer` 为单个大写字母且指向存在的选项（答案在选项内）；试卷内 `type` 为「选择题」的题必须带 options。
6. **试卷分值总和**：`Σ题score = 板块score`，`Σ板块score = totalScore`。
7. **段数对齐**：`classics` 的 `text` 与 `translation` 段数相等；`essays` 的 `essay` 与 `comments` 段数相等。
8. **条件必填**：`kind=文言文` 的语篇必须带 `notes`；`category=名言` 的素材必须带 `source`；课文 `unit` 为非负整数。

---

## 十四、合并与校验工作流

```bash
python3 cpacks/apply.py     # 读全部 cpacks/*.json，全量再生 8 个 data/*.js；任何包非法则不写文件并退出非 0
node cpacks/validate.mjs    # import 真实 data/*.js，按本文契约逐条校验；违规全部列出并退出非 0
```

先改包、再合并、后校验；`data/*.js` 永远不手改。

---

## 应用层契约

> 本节由框架工程师维护，定义应用层（App.jsx / ui.jsx / useStudy.js / utils.js）对六个页面（`screens/`）的承诺。页面只依赖本节列出的 API 与 props，不得直接读写 localStorage。参考实现见根目录 `useStudy.js`、`App.jsx`、`ui.jsx`、`utils.js`。

### A1. 存储形状（localStorage 键 `chinese-study-v1`）

```js
{
  version: 1,
  settings: { stage: '全部' | '初中' | '高中', dailyGoal: 15 | 30 | 50 | 80 },
  xp: num,                // 累计经验值
  streak: num,            // 连续学习天数（按 dayKey 计）
  lastStudy: 'YYYY-MM-DD' | null,
  days: { 'YYYY-MM-DD': { dictation, practice, reading, writing, exam, xp } },  // 每日清单
  classicProgress: { [classics.id]: { box, due, seen, right, wrong, last } },   // 古诗文默写间隔复习
  mistakes: [Mistake],    // 错题本，见 A4
  drafts: { [prompts.id]: { text: str, updated: ISO 时间戳 } },                 // 作文练笔草稿
  writingDone: { [prompts.id]: { at: 'YYYY-MM-DD', words: num } },
  examHistory: [ExamRecord],  // 模拟卷成绩，见 A5，最多保留最近 30 条
}
```

- `days` 的活动槽位固定为 `dictation / practice / reading / writing / exam / xp`（`utils.js EMPTY_DAY`）。页面只能用这 5 个活动名调 `record()`，私造键名不会进近 7 天节奏统计。
- `settings.stage`（默认 `'全部'`）是全局学段筛选；`settings.dailyGoal`（默认 `30`）是每日 XP 目标，两者只在设置页修改，所有页面读取。

### A2. `useStudy()` 返回对象（`data / todayData / liveStreak + 全部 action`）

页面拿到的是整个对象（App.jsx 里以 `actions` 传入），字段如下：

| 成员 | 形态 | 说明 |
| --- | --- | --- |
| `data` | 全量 state | 上 A1 的形状，响应式 |
| `todayData` | `{ dictation, practice, reading, writing, exam, xp }` | 今天的 `days[dayKey()]`，无记录时为全 0 |
| `liveStreak` | num | 实时连续天数（昨天/今天有学习即有效） |
| `record(activity, amount=1, xp=0)` | fn | 通用记账；`activity ∈ dictation/practice/reading/writing/exam`，`amount<=0` 忽略 |
| `gradeClassic(classicId, grade)` | fn | 古诗文默写间隔复习；`grade: 'again'`（答错→盒 1、当天再复习、+1 XP）`'hard'`（模糊→留原盒、隔 1 天、+2）`'good'`（答对→盒 +1，隔 1/3/7/21 天，+3）；同时 `record('dictation', 1, xp)` |
| `addMistake(entry)` | fn | 错题入本（entry 见 A4）；`id` 已存在视为「再次做错」：解除已掌握标记并刷新 stem/answer 等字段；缺 `id` 或 `stem` 忽略 |
| `masterMistake(id)` | fn | 标记掌握 / 再次点击取消；首次标记 +2 XP 并计入当日活动 |
| `redoMistake(id, ok)` | fn | 重做错题：`ok=true` 记答对 +3 XP，`ok=false` 记答错 +1 XP 且自动取消已掌握标记；`redoCount` 与 `lastResult/lastAt` 随之更新 |
| `removeMistake(id)` | fn | 从错题本删除 |
| `saveDraft(promptId, text)` | fn | 练笔草稿落盘（页面输入时自行防抖 ~600ms 调用），`updated` 记录完整时间戳 |
| `markWriting(promptId, wordCount)` | fn | 完成一篇练笔：首次 +20 XP 并 `record('writing',1,20)`，之后重复调用只刷新字数 |
| `recordExam(result)` | fn | 模拟卷交卷（result 见 A5）：追加成绩 +30 XP 并 `record('exam',1,30)` |
| `updateSettings(patch)` | fn | 合并写 settings（学段、每日目标等） |
| `resetProgress()` | fn | 清除学习记录：进度、错题、草稿、成绩全清，**只保留 settings** |

### A3. `useStudy.js` 额外导出（纯函数与常量，可直接 import）

| 导出 | 形态 | 说明 |
| --- | --- | --- |
| `REVIEW_INTERVALS` | `{ 1:1, 2:3, 3:7, 4:21 }` | 默写间隔复习盒 → 间隔天数 |
| `MAX_BOX` | `4` | 最高复习盒 |
| `MISTAKE_MODULES` | `{ classics:'古诗文', textbooks:'课文', basics:'基础题', reading:'语篇阅读', books:'名著', exam:'模拟卷', other:'其他' }` | 错题 module 枚举 → 展示名 |
| `weekRhythm(days, today?)` | `[{ day, count, xp }] ×7` | 近 7 天节奏，旧 → 新含今天 |
| `buildDictationQueue(data, limit=8)` | `classics[]` | 默写队列：到期未复习在前（due 升序），其后是未学篇目 |
| `classicCounts(data)` | `{ total, fresh, due, learning, mastered }` | 古诗文默写统计（mastered = 盒 4） |
| `filterMistakes(mistakes, { module?, qtype?, includeMastered=true })` | `Mistake[]` | 错题筛选 |
| `mistakeStats(data)` | `{ total, open, mastered }` | 错题计数 |
| `groupMistakes(mistakes)` | `[{ module, qtype, count, items }]` | 错题按「模块 × 题型」二维分组 |
| `examStats(data, examId)` | `{ attempts, best, last, all }` | 一套卷的历史成绩 |

### A4. 错题条目（`data.mistakes[]`）与 id 约定

```js
{
  id: 'classics:classics-junior-poem-1:d0',  // 见下方约定，全局唯一
  module: 'classics',    // MISTAKE_MODULES 的键
  qtype: '默写',          // 页面自由文案：默写 / 字音 / 字形 / 选择题 / 简答 / 翻译 / 断句 …
  sourceId: 'classics-junior-poem-1',
  stem: '题干文本',
  answer: '参考答案',
  explain: '解析摘要（可空串）',
  added: 'YYYY-MM-DD',
  mastered: false,
  masteredAt: 'YYYY-MM-DD' | null,
  redoCount: 0,
  lastResult: 'wrong' | 'right' | null,
  lastAt: 'YYYY-MM-DD' | null,
}
```

`id` 由页面生成，约定 `module:sourceId[:定位]`：

- 古诗文默写错句：`classics:<classicId>:d<dictation 下标>`（0 起）
- 课文问答：`textbooks:<textbookId>:q<questions 下标>`
- 基础题：`basics:<basicsId>`
- 语篇阅读题：`reading:<readingId>:q<questions 下标>`
- 名著闯关：`books:<bookId>:q<quizzes 下标>`；简答 `…:f<faqs 下标>`
- 模拟卷题：`exam:<examId>:s<板块下标>q<题下标>`（板块、题目下标均 0 起）

### A5. 模拟卷成绩（`data.examHistory[]`）

```js
{
  examId: 'exam-zhongkao-a-1', name: '中考语文模拟卷（一）',
  stage: '中考' | '高考',
  total: 120, score: 96,           // 卷面总分与本次得分
  sections: [{ name: '一、积累与运用', score: 18, total: 20 }],  // 板块得分，页面自评后汇总
  durationUsed: 105 | null,        // 实际用时（分钟）
  at: 'YYYY-MM-DD',
}
```

### A6. `ui.jsx` 导出的通用组件

`Icon`（自绘 SVG，name 取值：`sun book cards pen trophy compass scroll bookmark flame play arrow left right down up volume mute check close settings sparkle clock target rotate eye hide search trash edit headphones layers leaf list plus star calendar chart`）、`ProgressRing`（进度环）、`ProgressBar`（线性进度条，`tone: green/amber/blue`）、`ScreenHeader`、`Card`、`Segmented`、`Chip`、`SpeakButton`（中文朗读，单击朗读/双击停止）、`SectionTitle`、`Sheet`（底部弹层）、`EmptyState`、`LevelBadge`（`tone: red/green/amber/blue/violet/teal`）。

### A7. 六个 screen 的 props 约定（App.jsx 按此传参）

| screen | props |
| --- | --- |
| `screens/Home.jsx` | `{ data, todayData, liveStreak, onNavigate, onOpenSettings }` |
| `screens/Learn.jsx` | `{ data, actions, intent }` |
| `screens/Practice.jsx` | `{ data, actions, intent }` |
| `screens/Exam.jsx` | `{ data, actions, intent }` |
| `screens/Writing.jsx` | `{ data, actions, intent }` |
| `screens/Lab.jsx` | `{ data, actions, intent }` |

- `data` = `useStudy().data`；`actions` = `useStudy()` 整个返回对象（A2 全部成员）；`onNavigate(tab, intent?)` = App 的跨页跳转；`onOpenSettings()` 打开设置弹层。
- `intent`：App 里 `navigate(tab, intent)` 写入的 `{ ...定位字段, nonce }`，切换 tab 即清空；`nonce` 保证同一目标连续两次触发也能被 effect 感知，页面消费一次即可。各页定位字段约定：
  - Home 不接收 intent（它是 intent 的生产方之一）。
  - Learn：`{ classicId?, dictation? }`——定位某篇古诗文详情，或直接进入默写训练。
  - Practice：`{ qtype? }`——定位题型分组。
  - Exam：`{ examId? }`——直接开卷。
  - Writing：`{ promptId? }`——直接进入该题练笔编辑器。
  - Lab：`{ view?: 'knowledge' | 'templates' | 'mistakes', mistakeId? }`——定位分区或某条错题。

### A8. 联调约定

- App.jsx 目前以 `Placeholder` 占位六个 tab；页面完成后替换为真实组件（App.jsx 内已留 `TODO(页面工程师)` 标记）并删除 Placeholder。
- 页面私有样式一律写 `styles/<page>.css`（类名加 `<page>-` 前缀），**不要在 jsx 里 import css**；根目录 `styles.css` 由 `python3 tools/merge_css.py` 全量再生（base.css 最前 + 其余按文件名排序），新增样式文件后重跑一次。
- XP 建议口径：训练答对 +3 / 答错 +1（`record('practice', 1, xp)`）、语篇阅读逐题自测 +3（`record('reading', 1, 3)`）、名著选择题答对 +2（`record('reading', 1, 2)`）；默写、练笔、模拟卷、标记掌握、错题重做的 XP 已内置于对应 action，页面不必重复给。
- 日期工具（`utils.js`）：`dayKey/addDays/formatDateCn/formatDay/greeting/speak/stopSpeak/countChars/countHanzi/shuffle/clamp01/EMPTY_DAY`；作文「字数」按稿纸口径用 `countChars`（去空白含标点），汉字数用 `countHanzi`。
