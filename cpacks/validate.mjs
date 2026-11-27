#!/usr/bin/env node
// 字段契约校验：直接 import 合并后的 data/*.js，逐条断言 docs/schema.md 里的字段契约。
// 空数组视为合法（内容未合并阶段也要能通过）；违规全部列出并以非 0 退出。
// 只做一次性静态检查，不启动应用、不联网。
// 用法：node cpacks/validate.mjs
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MODULES = {
  'data/classics.js': ['classics'],
  'data/textbooks.js': ['textbooks'],
  'data/basics.js': ['basics'],
  'data/reading.js': ['readings'],
  'data/books.js': ['books'],
  'data/writing.js': ['prompts', 'skills', 'materials', 'essays'],
  'data/exams.js': ['exams'],
  'data/knowledge.js': ['culture', 'devices', 'wenyanWords', 'templates'],
};

const errors = [];
const notes = [];
const fail = (where, msg) => errors.push(`${where}: ${msg}`);

/* ---------- 通用断言 ---------- */
const isArr = (v) => Array.isArray(v);
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasText = (v) => typeof v === 'string' && v.trim().length > 0;
const isInt = (v) => Number.isInteger(v);

function reqStr(at, obj, key, out) {
  if (!hasText(obj[key])) fail(out, `${at} 缺必填字段 ${key}（应为非空字符串）`);
  return hasText(obj[key]);
}

// kind = '字符串'（去重校验）或 '对象'
function reqArr(at, obj, key, out, min, kind = '字符串') {
  const v = obj[key];
  if (!isArr(v) || v.length < min) {
    fail(out, `${at} 的 ${key} 应为至少 ${min} 个元素的${kind}数组，实际 ${isArr(v) ? v.length : typeof v}`);
    return false;
  }
  if (kind === '字符串') {
    if (v.some((x) => !hasText(x))) fail(out, `${at} 的 ${key} 里有空串或非字符串项`);
    if (new Set(v).size !== v.length) fail(out, `${at} 的 ${key} 有重复项（列表渲染会 key 冲突）`);
  } else if (v.some((x) => !isObj(x))) {
    fail(out, `${at} 的 ${key} 里有非对象项`);
  }
  return true;
}

function reqEnum(at, obj, key, out, values) {
  if (!values.includes(obj[key])) fail(out, `${at} 的 ${key}='${obj[key] ?? ''}' 不在枚举里（${values.join('、')}）`);
  return values.includes(obj[key]);
}

const STAGE2GRADE = {
  初中: ['七上', '七下', '八上', '八下', '九上', '九下'],
  高中: ['必修上', '必修下', '选必上', '选必中', '选必下'],
};
function reqStageGrade(at, obj, out) {
  const stage = obj.stage;
  const grades = STAGE2GRADE[stage];
  if (!grades) return; // stage 枚举错误已由 reqEnum 报过
  if (!grades.includes(obj.grade)) {
    fail(out, `${at} 的 stage='${stage}' 与 grade='${obj.grade ?? ''}' 不对应（该学段只认 ${grades.join('、')}）`);
  }
}

// 选项题契约：options 至少 2 个且不重复；answer 是单个大写字母，指向存在的选项。
function checkChoice(at, obj, out, { required = false } = {}) {
  const opts = obj.options;
  if (!isArr(opts) || opts.length === 0) {
    if (required) fail(out, `${at} 的 type='${obj.type ?? ''}' 必须带 options`);
    else if (opts !== undefined) fail(out, `${at} 的 options 应为字符串数组`);
    return false;
  }
  if (opts.length < 2) fail(out, `${at} 选项题的 options 至少要 2 个，实际 ${opts.length} 个`);
  if (opts.some((o) => !hasText(o))) fail(out, `${at} 的 options 里有空选项`);
  if (new Set(opts).size !== opts.length) fail(out, `${at} 的 options 有重复选项`);
  if (!/^[A-Z]$/.test(obj.answer)) {
    fail(out, `${at} 带 options 时 answer 应为单个大写字母（指向正确选项），实际 '${obj.answer ?? ''}'`);
    return true;
  }
  const idx = obj.answer.charCodeAt(0) - 65;
  if (idx >= opts.length) {
    fail(out, `${at} 的 answer='${obj.answer}' 指向的选项不存在（共 ${opts.length} 个选项），答案不在选项内`);
  }
  return true;
}

// 文本型答案（不带 options）：非空字符串，且不应是单个大写字母（像选项题答案误放）。
function checkTextAnswer(at, obj, out) {
  if (!hasText(obj.answer)) fail(out, `${at} 缺必填字段 answer（非选项题应为非空字符串参考答案）`);
  else if (/^[A-Z]$/.test(obj.answer.trim())) fail(out, `${at} 没有选项，answer 却是字母 '${obj.answer}'，像选项题答案误放`);
}

// 注释/问答等 {word, explain} 或 {q, a} 结构
function checkPairs(at, list, out, keyA, keyB) {
  list.forEach((item, i) => {
    reqStr(`${at} 第 ${i + 1} 项`, item, keyA, out);
    reqStr(`${at} 第 ${i + 1} 项`, item, keyB, out);
  });
}

/* ---------- 加载真实数据文件 ---------- */
const data = {};
for (const [rel, names] of Object.entries(MODULES)) {
  try {
    const mod = await import(pathToFileURL(path.join(ROOT, rel)).href);
    data[rel] = Object.fromEntries(names.map((n) => [n, mod[n]]));
  } catch (error) {
    fail(rel, `无法 import（不是合法 ESM 或文件缺失）：${error.message}`);
    data[rel] = Object.fromEntries(names.map((n) => [n, undefined]));
  }
}

const seenIds = new Map();
function checkId(at, obj, out) {
  const v = obj.id;
  if (!hasText(v)) {
    fail(out, `${at} 缺 id（应由 cpacks/apply.py 自动生成，格式「包名-序号」）`);
    return;
  }
  if (!/^[a-z0-9][a-z0-9-]*-\d+$/.test(v)) fail(out, `${at} 的 id='${v}' 不符合「包名-序号」格式`);
  if (seenIds.has(v)) fail(out, `${at} 的 id='${v}' 与 ${seenIds.get(v)} 重复`);
  else seenIds.set(v, at);
}

const list = (rel, name) => {
  const v = data[rel]?.[name];
  if (!isArr(v)) fail(`${rel}#${name}`, `未导出数组 ${name}（实际 ${v === undefined ? '不存在' : typeof v}），确认文件由 cpacks/apply.py 生成`);
  return isArr(v) ? v : [];
};

/* ---------- classics ---------- */
{
  const items = list('data/classics.js', 'classics');
  items.forEach((c, i) => {
    const at = `classics[${i}] ${c.title || '?'}`;
    const out = 'data/classics.js';
    checkId(at, c, out);
    for (const k of ['title', 'author', 'dynasty', 'appreciation']) reqStr(at, c, k, out);
    reqEnum(at, c, 'genre', out, ['诗', '词', '曲', '文']);
    reqEnum(at, c, 'stage', out, ['初中', '高中']);
    reqEnum(at, c, 'grade', out, [...STAGE2GRADE.初中, ...STAGE2GRADE.高中]);
    reqStageGrade(at, c, out);
    const okText = reqArr(at, c, 'text', out, 1);
    const okTrans = reqArr(at, c, 'translation', out, 1);
    if (okText && okTrans && c.text.length !== c.translation.length) {
      fail(out, `${at} 段数不等：text ${c.text.length} 段 vs translation ${c.translation.length} 段（译文按位置对照原文，会错位）`);
    }
    if (reqArr(at, c, 'notes', out, 1, '对象')) checkPairs(at, c.notes, out, 'word', 'explain');
    reqArr(at, c, 'examPoints', out, 1);
    if (reqArr(at, c, 'dictation', out, 1, '对象')) checkPairs(at, c.dictation, out, 'q', 'a');
  });
  notes.push(`古诗文 ${items.length} 篇`);
}

/* ---------- textbooks ---------- */
{
  const items = list('data/textbooks.js', 'textbooks');
  items.forEach((t, i) => {
    const at = `textbooks[${i}] ${t.title || '?'}`;
    const out = 'data/textbooks.js';
    checkId(at, t, out);
    for (const k of ['title', 'author', 'authorInfo', 'summary']) reqStr(at, t, k, out);
    reqEnum(at, t, 'stage', out, ['初中', '高中']);
    reqEnum(at, t, 'grade', out, [...STAGE2GRADE.初中, ...STAGE2GRADE.高中]);
    reqStageGrade(at, t, out);
    if (!isInt(t.unit) || t.unit < 0) fail(out, `${at} 的 unit 应为非负整数（0 表示「古诗词诵读」等册末栏目）`);
    reqEnum(at, t, 'genre', out, ['记叙文', '散文', '小说', '诗歌', '戏剧', '议论文', '说明文', '文言文', '新闻', '演讲']);
    reqArr(at, t, 'keyPoints', out, 2);
    if (reqArr(at, t, 'questions', out, 1, '对象')) checkPairs(at, t.questions, out, 'q', 'a');
    reqArr(at, t, 'examPoints', out, 1);
  });
  notes.push(`课文 ${items.length} 篇`);
}

/* ---------- basics ---------- */
{
  const items = list('data/basics.js', 'basics');
  items.forEach((b, i) => {
    const at = `basics[${i}]`;
    const out = 'data/basics.js';
    checkId(at, b, out);
    reqEnum(at, b, 'type', out, ['字音', '字形', '词语成语', '病句', '标点', '修辞', '语言运用', '文化常识']);
    reqEnum(at, b, 'stage', out, ['中考', '高考', '通用']);
    reqStr(at, b, 'question', out);
    reqStr(at, b, 'explain', out);
    if (b.options === undefined) checkTextAnswer(at, b, out);
    else checkChoice(at, b, out);
  });
  notes.push(`基础题 ${items.length} 题`);
}

/* ---------- readings ---------- */
{
  const items = list('data/reading.js', 'readings');
  items.forEach((r, i) => {
    const at = `readings[${i}] ${r.title || '?'}`;
    const out = 'data/reading.js';
    checkId(at, r, out);
    reqEnum(at, r, 'kind', out, ['记叙文', '散文', '小说', '议论文', '说明文', '非连续性文本', '文言文']);
    reqEnum(at, r, 'stage', out, ['中考', '高考']);
    for (const k of ['title', 'method']) reqStr(at, r, k, out);
    if (reqStr(at, r, 'source', out) && !r.source.includes('原创')) {
      fail(out, `${at} 的 source='${r.source}' 应标注原创（本项目语篇全部原创）`);
    }
    reqArr(at, r, 'passages', out, 1);
    if (reqArr(at, r, 'questions', out, 1, '对象')) {
      r.questions.forEach((q, qi) => {
        const qat = `${at} 第 ${qi + 1} 题`;
        reqStr(qat, q, 'q', out);
        reqStr(qat, q, 'answer', out);
        reqStr(qat, q, 'explain', out);
        reqStr(qat, q, 'skill', out);
      });
    }
    if (r.notes !== undefined && reqArr(at, r, 'notes', out, 1, '对象')) checkPairs(at, r.notes, out, 'word', 'explain');
    if (r.kind === '文言文' && (!isArr(r.notes) || r.notes.length < 1)) {
      fail(out, `${at} 的 kind 是文言文，必须带注释 notes（≥1 条）`);
    }
  });
  notes.push(`阅读语篇 ${items.length} 篇`);
}

/* ---------- books ---------- */
{
  const items = list('data/books.js', 'books');
  items.forEach((bk, i) => {
    const at = `books[${i}] ${bk.title || '?'}`;
    const out = 'data/books.js';
    checkId(at, bk, out);
    for (const k of ['title', 'author', 'tagline']) reqStr(at, bk, k, out);
    reqEnum(at, bk, 'stage', out, ['初中', '高中']);
    reqArr(at, bk, 'plot', out, 1);
    if (reqArr(at, bk, 'characters', out, 1, '对象')) {
      bk.characters.forEach((ch, ci) => {
        const cat = `${at} 人物 ${ci + 1}`;
        reqStr(cat, ch, 'name', out);
        reqStr(cat, ch, 'intro', out);
      });
    }
    reqArr(at, bk, 'themes', out, 1);
    reqArr(at, bk, 'examPoints', out, 1);
    reqArr(at, bk, 'quotes', out, 1);
    if (reqArr(at, bk, 'faqs', out, 1, '对象')) checkPairs(at, bk.faqs, out, 'q', 'a');
    if (reqArr(at, bk, 'quizzes', out, 1, '对象')) {
      bk.quizzes.forEach((q, qi) => {
        const qat = `${at} 选择题 ${qi + 1}`;
        reqStr(qat, q, 'q', out);
        checkChoice(qat, q, out, { required: true });
        reqStr(qat, q, 'explain', out);
      });
    }
  });
  notes.push(`名著 ${items.length} 部`);
}

/* ---------- writing: prompts / skills / materials / essays ---------- */
{
  const prompts = list('data/writing.js', 'prompts');
  prompts.forEach((p, i) => {
    const at = `prompts[${i}] ${p.title || '?'}`;
    const out = 'data/writing.js';
    checkId(at, p, out);
    reqStr(at, p, 'title', out);
    reqEnum(at, p, 'stage', out, ['中考', '高考', '通用']);
    reqEnum(at, p, 'genre', out, ['命题作文', '半命题作文', '材料作文', '话题作文', '任务驱动']);
    reqStr(at, p, 'analyze', out);
    reqArr(at, p, 'angles', out, 1);
    reqArr(at, p, 'outline', out, 1);
    reqArr(at, p, 'scorePoints', out, 1);
  });

  const skills = list('data/writing.js', 'skills');
  skills.forEach((s, i) => {
    const at = `skills[${i}] ${s.title || '?'}`;
    const out = 'data/writing.js';
    checkId(at, s, out);
    reqStr(at, s, 'title', out);
    reqEnum(at, s, 'genre', out, ['记叙文', '议论文', '散文', '应用文']);
    reqEnum(at, s, 'stage', out, ['中考', '高考', '通用']);
    reqStr(at, s, 'intro', out);
    reqArr(at, s, 'template', out, 1);
    reqArr(at, s, 'dos', out, 1);
    reqArr(at, s, 'donts', out, 1);
    if (s.upgrade !== undefined) reqStr(at, s, 'upgrade', out);
  });

  const materials = list('data/writing.js', 'materials');
  materials.forEach((m, i) => {
    const at = `materials[${i}] ${m.title || '?'}`;
    const out = 'data/writing.js';
    checkId(at, m, out);
    reqStr(at, m, 'title', out);
    reqEnum(at, m, 'category', out, ['人物', '时新', '名言', '哲理']);
    reqStr(at, m, 'theme', out);
    reqStr(at, m, 'content', out);
    if (m.source !== undefined) reqStr(at, m, 'source', out);
    if (m.category === '名言' && !hasText(m.source)) {
      fail(out, `${at} 的 category 是名言，必须标注出处 source`);
    }
    reqStr(at, m, 'usage', out);
  });

  const essays = list('data/writing.js', 'essays');
  essays.forEach((e, i) => {
    const at = `essays[${i}] ${e.title || '?'}`;
    const out = 'data/writing.js';
    checkId(at, e, out);
    reqStr(at, e, 'title', out);
    reqEnum(at, e, 'stage', out, ['中考', '高考']);
    if (e.genre !== undefined) reqEnum(at, e, 'genre', out, ['记叙文', '议论文', '散文', '应用文']);
    const okEssay = reqArr(at, e, 'essay', out, 1);
    const okComments = reqArr(at, e, 'comments', out, 1);
    if (okEssay && okComments && e.essay.length !== e.comments.length) {
      fail(out, `${at} 段数不等：essay ${e.essay.length} 段 vs comments ${e.comments.length} 段（点评按位置对照正文，会错位）`);
    }
    reqArr(at, e, 'highlight', out, 1);
  });
  notes.push(`写作：题目 ${prompts.length} / 技法 ${skills.length} / 素材 ${materials.length} / 范文 ${essays.length}`);
}

/* ---------- exams ---------- */
{
  const examTypes = ['选择题', '填空题', '默写题', '简答题', '翻译题', '断句题', '作文题'];
  const items = list('data/exams.js', 'exams');
  let qCount = 0;
  items.forEach((exam, i) => {
    const at = `exams[${i}] ${exam.name || '?'}`;
    const out = 'data/exams.js';
    checkId(at, exam, out);
    reqStr(at, exam, 'name', out);
    reqEnum(at, exam, 'stage', out, ['中考', '高考']);
    if (!isInt(exam.duration) || exam.duration <= 0) fail(out, `${at} 的 duration 应为正整数（分钟）`);
    if (!isArr(exam.sections) || exam.sections.length < 1) fail(out, `${at} 的 sections 应为至少 1 个板块的数组`);
    const sections = isArr(exam.sections) ? exam.sections : [];
    let total = 0;
    sections.forEach((sec, si) => {
      const sat = `${at} 第 ${si + 1} 板块「${sec.name || '?'}」`;
      reqStr(sat, sec, 'name', out);
      if (typeof sec.score !== 'number' || !(sec.score > 0)) fail(out, `${sat} 的 score 应为正数`);
      if (sec.passage !== undefined && !hasText(sec.passage)) fail(out, `${sat} 的 passage 应为非空字符串（板块公共语篇）`);
      if (!isArr(sec.questions) || sec.questions.length < 1) fail(out, `${sat} 的 questions 应为至少 1 题的数组`);
      let sum = 0;
      (isArr(sec.questions) ? sec.questions : []).forEach((q, qi) => {
        const qat = `${sat} 第 ${qi + 1} 题`;
        qCount += 1;
        reqEnum(qat, q, 'type', out, examTypes);
        reqStr(qat, q, 'stem', out);
        if (q.passage !== undefined && !hasText(q.passage)) fail(out, `${qat} 的 passage 应为非空字符串`);
        if (q.options !== undefined || q.type === '选择题') checkChoice(qat, q, out, { required: q.type === '选择题' });
        else checkTextAnswer(qat, q, out);
        if (typeof q.score !== 'number' || !(q.score > 0)) fail(out, `${qat} 的 score 应为正数`);
        else sum += q.score;
        reqStr(qat, q, 'explain', out);
      });
      if (typeof sec.score === 'number' && Math.abs(sum - sec.score) > 1e-6) {
        fail(out, `${sat} 各题 score 之和为 ${sum}，与板块 score ${sec.score} 不等（试卷契约：题分和=板块分）`);
      }
      total += typeof sec.score === 'number' ? sec.score : 0;
    });
    if (typeof exam.totalScore !== 'number' || !(exam.totalScore > 0)) fail(out, `${at} 的 totalScore 应为正数`);
    else if (Math.abs(total - exam.totalScore) > 1e-6) {
      fail(out, `${at} 各板块 score 之和为 ${total}，与 totalScore ${exam.totalScore} 不等（试卷契约：板块分和=总分）`);
    }
  });
  notes.push(`模拟卷 ${items.length} 套 / ${qCount} 题`);
}

/* ---------- knowledge: culture / devices / wenyanWords / templates ---------- */
{
  const culture = list('data/knowledge.js', 'culture');
  culture.forEach((c, i) => {
    const at = `culture[${i}] ${c.title || '?'}`;
    const out = 'data/knowledge.js';
    checkId(at, c, out);
    reqStr(at, c, 'title', out);
    reqEnum(at, c, 'category', out, ['称谓', '官职', '科举', '历法', '地理', '礼仪', '年龄', '音乐', '刑罚']);
    reqStr(at, c, 'content', out);
  });

  const devices = list('data/knowledge.js', 'devices');
  devices.forEach((d, i) => {
    const at = `devices[${i}] ${d.name || '?'}`;
    const out = 'data/knowledge.js';
    checkId(at, d, out);
    reqEnum(at, d, 'type', out, ['修辞', '表现手法', '描写方法', '论证方法']);
    for (const k of ['name', 'explain', 'example', 'effect']) reqStr(at, d, k, out);
  });

  const wenyanWords = list('data/knowledge.js', 'wenyanWords');
  wenyanWords.forEach((w, i) => {
    const at = `wenyanWords[${i}] ${w.word || '?'}`;
    const out = 'data/knowledge.js';
    checkId(at, w, out);
    reqEnum(at, w, 'kind', out, ['实词', '虚词']);
    reqStr(at, w, 'word', out);
    reqStr(at, w, 'usage', out);
    if (reqArr(at, w, 'meanings', out, 1, '对象')) {
      w.meanings.forEach((m, mi) => {
        const mat = `${at} 义项 ${mi + 1}`;
        reqStr(mat, m, 'sense', out);
        reqStr(mat, m, 'example', out);
        reqStr(mat, m, 'trans', out);
      });
    }
  });

  const templates = list('data/knowledge.js', 'templates');
  templates.forEach((t, i) => {
    const at = `templates[${i}] ${t.qtype || '?'}`;
    const out = 'data/knowledge.js';
    checkId(at, t, out);
    reqStr(at, t, 'qtype', out);
    reqEnum(at, t, 'module', out, ['现代文', '古诗文']);
    reqEnum(at, t, 'stage', out, ['中考', '高考', '通用']);
    reqStr(at, t, 'formula', out);
    reqArr(at, t, 'steps', out, 1);
    const ex = t.example;
    if (!isObj(ex)) fail(out, `${at} 的 example 应为对象（含 stem 题干与 answer 答案示范）`);
    else {
      reqStr(`${at} example`, ex, 'stem', out);
      reqStr(`${at} example`, ex, 'answer', out);
    }
  });
  notes.push(`速查：文化常识 ${culture.length} / 手法 ${devices.length} / 文言字词 ${wenyanWords.length} / 答题模板 ${templates.length}`);
}

/* ---------- 汇总 ---------- */
console.log('—— 内容规模 ——');
for (const note of notes) console.log(`  ${note}`);
console.log('');
if (errors.length) {
  console.log(`—— 发现问题 ${errors.length} 条 ——`);
  for (const error of errors.slice(0, 300)) console.log(`  ✗ ${error}`);
  if (errors.length > 300) console.log(`  …另外 ${errors.length - 300} 条`);
  process.exit(1);
}
console.log('校验通过：没有发现违反 docs/schema.md 字段契约的问题。');
