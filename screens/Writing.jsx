import { useEffect, useMemo, useRef, useState } from 'react';
import { essays, materials, prompts, skills } from '../data/writing.js';
import { clamp01, countChars, countHanzi, formatDay } from '../utils.js';
import {
  Card,
  Chip,
  EmptyState,
  Icon,
  LevelBadge,
  ProgressBar,
  ScreenHeader,
  Segmented,
  SectionTitle,
} from '../ui.jsx';

/* ============================================================
   作文页 · 题库 / 技法 / 素材 / 范文 / 我的练笔
   - 题库：审题立意 + 立意角度 / 提纲示范 / 评分要点，展开即读
   - 技法：按文体分组，讲解 + 结构模板 + 要这样/别这样 + 升格示例
   - 素材：分类 + 搜索（素材无学段字段，不做学段筛选）
   - 范文：正文分段 + 逐段点评对照 + 亮点批注
   - 我的练笔：选题 → 编辑器 → 稿纸口径字数统计 → 草稿防抖自动保存
     → 对照提纲与范文；「标记完成」走 markWriting（XP 已内置，勿重复记）
   - 学段筛选为页内 chip（默认取全局设置：初中→中考、高中→高考），
     仅影响题库/技法/范文/练笔选题，不写回 settings
   ============================================================ */

const LIST_PAGE = 20;
const STAGES = ['全部', '中考', '高考'];
const PROMPT_GENRE_ORDER = ['命题作文', '半命题作文', '材料作文', '话题作文', '任务驱动'];
const TEXT_GENRE_ORDER = ['记叙文', '议论文', '散文', '应用文'];
const MATERIAL_CATEGORIES = ['人物', '时新', '名言', '哲理'];
const STAGE_TONES = { 中考: 'blue', 高考: 'violet', 通用: 'teal' };
const PROMPT_GENRE_TONES = {
  命题作文: 'blue', 半命题作文: 'violet', 材料作文: 'amber', 话题作文: 'teal', 任务驱动: 'red',
};
const TEXT_GENRE_TONES = { 记叙文: 'green', 议论文: 'amber', 散文: 'teal', 应用文: 'blue' };
const MATERIAL_TONES = { 人物: 'green', 时新: 'amber', 名言: 'blue', 哲理: 'violet' };
const WORD_TARGET = { 中考: 600, 高考: 800 };
const DONE_MIN_CHARS = 300;

// 全局学段（初中/高中）到写作学段（中考/高考）的映射；「全部」保持原样。
const STAGE_ALIAS = { 初中: '中考', 高中: '高考' };

/* ---------- 纯函数：题库 ↔ 范文 展示层关联 ---------- */

// 去括注：剥掉（导语：…）（60 分）等补充说明。
const stripParens = (text) => String(text || '')
  .replace(/（[^（）]*）/g, '')
  .replace(/\([^()]*\)/g, '')
  .trim();

// 去全部空白后比较，避免排版空格干扰。
const normText = (text) => String(text || '').replace(/\s+/g, '');

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 关联权重：0 无关；1 去括注后同题；2 范文题名出现在题干中；3 半命题填空对上。
// 数据层禁止互引（docs/schema.md 总则 4），这里做纯展示匹配，导出仅供自查测试。
export function relate(prompt, essay) {
  if (!prompt || !essay || prompt.stage !== essay.stage) return 0;
  const promptBase = normText(stripParens(prompt.title));
  const promptFull = normText(prompt.title);
  const essayBase = normText(stripParens(essay.title));
  const essayFull = normText(essay.title);
  if (promptBase && essayBase && promptBase === essayBase) return 1;
  if (essayFull && promptFull.includes(essayFull)) return 2;
  if (promptBase.includes('____')) {
    const pattern = escapeRegExp(promptBase).replace(/_{2,}/g, '[\\s\\S]*');
    if (essayBase && new RegExp(`^${pattern}$`).test(essayBase)) return 3;
  }
  return 0;
}

export function matchEssaysForPrompt(prompt, list) {
  return list
    .map((essay) => ({ essay, weight: relate(prompt, essay) }))
    .filter((row) => row.weight > 0)
    .sort((a, b) => a.weight - b.weight)
    .map((row) => row.essay);
}

export function matchPromptForEssay(essay, list) {
  let best = null;
  for (const prompt of list) {
    const weight = relate(prompt, essay);
    if (weight > 0 && (!best || weight < best.weight)) best = { prompt, weight };
  }
  return best ? best.prompt : null;
}

// 题目的短标签：命题题取题名，题名过长时取题干里第一处「引语」，
// 都不行就退回题型名；半命题空线显示为「……」。
export function promptLabel(prompt) {
  const raw = String(prompt && prompt.title ? prompt.title : '');
  const base = stripParens(raw) || raw;
  if (base.length <= 16) return base.replace(/_{2,}/g, '……');
  const quoted = raw.match(/「([^」]{2,16})」/);
  if (quoted) return quoted[1];
  return prompt && prompt.genre === '任务驱动' ? '任务驱动题' : '材料作文';
}

const formatClock = (iso) => {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

// 学段过滤：写作类条目含「通用」时，任何具体学段都放行。
const stageMatches = (item, stage) => stage === '全部' || item.stage === stage || item.stage === '通用';

// 体裁 chip 顺序：按预设枚举排序，数据里新出现的体裁排在后面。
function genreChips(list, order) {
  const seen = new Set(list);
  const head = order.filter((item) => seen.has(item));
  const rest = list.filter((item) => !order.includes(item));
  return [...head, ...rest];
}

const essayChars = (essay) => countChars((essay.essay || []).join(''));

/* ---------- 页内小组件 ---------- */

// 学段筛选 chips（题库/技法/范文/练笔选题共用）。
function StageChips({ value, onChange }) {
  return (
    <div className="chip-row">
      {STAGES.map((item) => (
        <Chip key={item} active={value === item} onClick={() => onChange(item)}>
          {item === '全部' ? '全部学段' : item}
        </Chip>
      ))}
    </div>
  );
}

// 一道题的完整解读：审题立意 / 提纲示范 / 评分要点。
// 题库展开与练笔「对照」共用。
function PromptGuide({ prompt }) {
  return (
    <div className="writing-guide">
      <div className="writing-guide-sec">
        <p className="writing-guide-label"><Icon name="target" size={14} /> 审题立意</p>
        <p className="writing-info-block">{prompt.analyze}</p>
        <ul className="writing-guide-list dotted">
          {prompt.angles.map((angle) => <li key={angle}>{angle}</li>)}
        </ul>
      </div>
      <div className="writing-guide-sec">
        <p className="writing-guide-label"><Icon name="list" size={14} /> 提纲示范</p>
        <ol className="writing-guide-list steps">
          {prompt.outline.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </div>
      <div className="writing-guide-sec">
        <p className="writing-guide-label"><Icon name="check" size={14} /> 评分要点</p>
        <ul className="writing-guide-list dotted">
          {prompt.scorePoints.map((point) => <li key={point}>{point}</li>)}
        </ul>
      </div>
    </div>
  );
}

// 范文正文：段落与逐段点评按位置对齐（契约保证段数一致）。
function EssayBody({ essay }) {
  return (
    <div className="writing-essay-body">
      {(essay.essay || []).map((para, index) => (
        <div className="writing-essay-para" key={index}>
          <span className="writing-essay-no">{String(index + 1).padStart(2, '0')}</span>
          <div className="writing-essay-para-main">
            <p className="writing-essay-text">{para}</p>
            {essay.comments && essay.comments[index] && (
              <p className="writing-essay-comment">
                <span className="writing-essay-tag">点评</span>
                {essay.comments[index]}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function EssayHighlights({ essay }) {
  return (
    <div className="writing-highlights">
      <p className="writing-guide-label"><Icon name="sparkle" size={14} /> 亮点批注</p>
      <ul>
        {(essay.highlight || []).map((item) => (
          <li key={item}><Icon name="star" size={13} /><span>{item}</span></li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- 页面 ---------- */

export default function Writing({ data, actions, intent }) {
  const [view, setView] = useState('bank'); // bank 题库 / skills 技法 / materials 素材 / essays 范文 / practice 练笔
  const [stage, setStage] = useState(() => STAGE_ALIAS[data.settings && data.settings.stage] || '全部');

  // 各视图筛选
  const [bankGenre, setBankGenre] = useState('全部');
  const [skillGenre, setSkillGenre] = useState('全部');
  const [essayGenre, setEssayGenre] = useState('全部');
  const [materialCategory, setMaterialCategory] = useState('全部');
  const [search, setSearch] = useState('');

  // 长列表分页 + 展开/收起
  const [shownBank, setShownBank] = useState(LIST_PAGE);
  const [shownSkills, setShownSkills] = useState(LIST_PAGE);
  const [shownMaterials, setShownMaterials] = useState(LIST_PAGE);
  const [shownEssays, setShownEssays] = useState(LIST_PAGE);
  const [shownPicker, setShownPicker] = useState(LIST_PAGE);
  const [bankOpen, setBankOpen] = useState(null);
  const [skillOpen, setSkillOpen] = useState(null);
  const [materialOpen, setMaterialOpen] = useState(null);

  // 范文详情
  const [essayId, setEssayId] = useState(null);

  // 我的练笔
  const [activePromptId, setActivePromptId] = useState(null);
  const [texts, setTexts] = useState({});
  const [topicOpen, setTopicOpen] = useState(false);
  const [refTab, setRefTab] = useState('outline');
  const [refEssayId, setRefEssayId] = useState(null);

  const drafts = data.drafts || {};
  const writingDone = data.writingDone || {};

  // 跨页 intent：{ promptId } 直接进入该题练笔编辑器（docs/schema.md A7）。
  useEffect(() => {
    if (!intent) return;
    if (intent.promptId) {
      setView('practice');
      setActivePromptId(intent.promptId);
      setTopicOpen(false);
      setRefTab('outline');
      setRefEssayId(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [intent?.nonce]);

  // 筛选变化时分页从头开始。
  useEffect(() => { setShownBank(LIST_PAGE); }, [stage, bankGenre]);
  useEffect(() => { setShownSkills(LIST_PAGE); }, [stage, skillGenre]);
  useEffect(() => { setShownMaterials(LIST_PAGE); }, [materialCategory, search]);
  useEffect(() => { setShownEssays(LIST_PAGE); }, [stage, essayGenre]);
  useEffect(() => { setShownPicker(LIST_PAGE); }, [stage]);

  // —— 派生列表 ——
  const bankPool = useMemo(
    () => prompts.filter((item) => stageMatches(item, stage) && (bankGenre === '全部' || item.genre === bankGenre)),
    [prompts, stage, bankGenre],
  );
  const skillPool = useMemo(
    () => skills.filter((item) => stageMatches(item, stage) && (skillGenre === '全部' || item.genre === skillGenre)),
    [skills, stage, skillGenre],
  );
  const essayPool = useMemo(
    () => essays.filter((item) => stageMatches(item, stage) && (essayGenre === '全部' || item.genre === essayGenre)),
    [essays, stage, essayGenre],
  );
  const materialPool = useMemo(() => {
    const query = search.trim().toLowerCase();
    return materials.filter((item) => {
      if (materialCategory !== '全部' && item.category !== materialCategory) return false;
      if (!query) return true;
      const haystack = `${item.title} ${item.theme} ${item.content} ${item.source || ''} ${item.usage}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [materials, materialCategory, search]);

  // 练笔选题：有草稿的排前面（稳定排序保持原顺序）。
  const pickerPool = useMemo(() => {
    const rank = (id) => (drafts[id] && typeof drafts[id].text === 'string' && drafts[id].text.trim() ? 0 : 1);
    return prompts
      .filter((item) => stageMatches(item, stage))
      .sort((a, b) => rank(a.id) - rank(b.id));
  }, [prompts, stage, drafts]);

  const draftRows = useMemo(() => (
    Object.keys(drafts)
      .map((id) => ({ prompt: prompts.find((item) => item.id === id), draft: drafts[id] }))
      .filter((row) => row.prompt && typeof row.draft.text === 'string' && row.draft.text.trim())
      .sort((a, b) => String(b.draft.updated || '').localeCompare(String(a.draft.updated || '')))
  ), [drafts, prompts]);
  const doneCount = Object.keys(writingDone).length;

  // 体裁 / 分类 chips（数据里实际出现的取值）。
  const bankGenreChips = useMemo(() => genreChips(prompts.map((item) => item.genre), PROMPT_GENRE_ORDER), [prompts]);
  const skillGenreChips = useMemo(() => genreChips(skills.map((item) => item.genre), TEXT_GENRE_ORDER), [skills]);
  const essayGenreChips = useMemo(() => genreChips(essays.map((item) => item.genre), TEXT_GENRE_ORDER), [essays]);
  const materialCategoryChips = useMemo(
    () => genreChips(materials.map((item) => item.category), MATERIAL_CATEGORIES),
    [materials],
  );

  // —— 范文详情 ——
  const essayDetail = essayId ? essays.find((item) => item.id === essayId) : null;
  const pairedPrompt = essayDetail ? matchPromptForEssay(essayDetail, prompts) : null;

  // —— 练笔编辑器 ——
  const activePrompt = activePromptId ? prompts.find((item) => item.id === activePromptId) : null;
  const savedDraft = activePrompt ? drafts[activePrompt.id] : null;
  const savedText = savedDraft && typeof savedDraft.text === 'string' ? savedDraft.text : '';
  const activeText = activePromptId && texts[activePromptId] !== undefined ? texts[activePromptId] : savedText;
  const dirty = Boolean(activePrompt) && activeText !== savedText;
  const chars = countChars(activeText);
  const hanzi = countHanzi(activeText);
  const target = WORD_TARGET[activePrompt ? activePrompt.stage : '中考'] || 600;
  const doneInfo = activePrompt ? writingDone[activePrompt.id] : null;

  const refMatched = useMemo(
    () => (activePrompt ? matchEssaysForPrompt(activePrompt, essays) : []),
    [activePrompt, essays],
  );
  const refChoices = useMemo(() => {
    if (!activePrompt) return [];
    const matchedIds = new Set(refMatched.map((item) => item.id));
    const rest = essays.filter((item) => item.stage === activePrompt.stage && !matchedIds.has(item.id));
    return [...refMatched, ...rest];
  }, [activePrompt, refMatched, essays]);
  const refEssay = refEssayId
    ? essays.find((item) => item.id === refEssayId) || refMatched[0] || null
    : refMatched[0] || null;

  // 草稿防抖自动保存（~600ms）：只在内容相对落盘版本有变化时写入；
  // 无草稿且内容为空时不创建空草稿，避免污染草稿计数。
  useEffect(() => {
    if (!activePromptId) return undefined;
    const id = activePromptId;
    if (activeText === savedText) return undefined;
    const timer = setTimeout(() => {
      if (activeText || savedDraft) actions.saveDraft(id, activeText);
    }, 600);
    return () => clearTimeout(timer);
    // savedDraft 只用于存在性判断，取当次渲染快照即可；刻意不整体列入依赖。
  }, [activeText, activePromptId]);

  function flushDraft() {
    if (activePrompt && activeText !== savedText) actions.saveDraft(activePrompt.id, activeText);
  }

  // App 以 <main key={tab}> 切页，切走即卸载本页，防抖计时器随 cleanup 作废；
  // 卸载时同步落盘最后一次输入，与 Exam.jsx「切页不丢最后一次输入」同一口径。
  // flushRef 每次渲染指向最新闭包，[] 依赖保证只在真正卸载时触发，
  // 不会把防抖间隔内的每次按键都变成同步保存。
  const flushRef = useRef(() => {});
  flushRef.current = flushDraft;
  useEffect(() => () => flushRef.current(), []);

  function openPractice(id) {
    if (activePrompt && activePrompt.id !== id) flushDraft();
    setView('practice');
    setActivePromptId(id);
    setTopicOpen((prompts.find((item) => item.id === id)?.title || '').length > 120);
    setRefTab('outline');
    setRefEssayId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeEditor() {
    flushDraft();
    setActivePromptId(null);
    setTopicOpen(false);
    setRefEssayId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function saveNow() {
    if (activePrompt) actions.saveDraft(activePrompt.id, activeText);
  }

  function clearDraft() {
    if (!activePrompt) return;
    if (!window.confirm('清空当前练笔内容？草稿会被清成空白，这个操作不能撤销。')) return;
    setTexts((prev) => ({ ...prev, [activePrompt.id]: '' }));
    if (drafts[activePrompt.id]) actions.saveDraft(activePrompt.id, '');
  }

  function markDone() {
    if (!activePrompt || chars < DONE_MIN_CHARS) return;
    actions.markWriting(activePrompt.id, chars);
  }

  function openEssay(id) {
    setEssayId(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeEssay() {
    setEssayId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- 范文详情（整页接管） ---------- */
  if (essayDetail) {
    return (
      <div className="screen writing-screen">
        <button type="button" className="back-button" onClick={closeEssay}>
          <Icon name="left" size={18} /> 返回范文列表
        </button>

        <header className="writing-detail-head">
          <div className="writing-meta-row">
            <LevelBadge tone={STAGE_TONES[essayDetail.stage] || 'blue'}>{essayDetail.stage}</LevelBadge>
            <LevelBadge tone={TEXT_GENRE_TONES[essayDetail.genre] || 'blue'}>{essayDetail.genre}</LevelBadge>
            <span className="writing-meta-plain">{essayDetail.essay.length} 段 · 约 {essayChars(essayDetail)} 字</span>
          </div>
          <h1>{essayDetail.title}</h1>
          {essayDetail.comments.length === essayDetail.essay.length && (
            <p className="writing-detail-note">每段正文下面是对应的阅卷式点评，对照着读最容易学到写法。</p>
          )}
        </header>

        <EssayBody essay={essayDetail} />

        <Card>
          <EssayHighlights essay={essayDetail} />
        </Card>

        {pairedPrompt && (
          <button type="button" className="primary-button wide-button" onClick={() => { setEssayId(null); openPractice(pairedPrompt.id); }}>
            <Icon name="edit" size={16} /> 去练笔同题 · {promptLabel(pairedPrompt)}
          </button>
        )}
      </div>
    );
  }

  /* ---------- 主视图 ---------- */
  return (
    <div className="screen writing-screen">
      <ScreenHeader
        eyebrow="WRITING"
        title="作文"
        sub="审题有法、素材有库，读完范文动笔写。"
        right={(
          <span className="writing-head-count">
            {prompts.length}
            <small>道题 · {essays.length} 篇范文</small>
          </span>
        )}
      />

      <Segmented
        ariaLabel="切换作文分区"
        value={view}
        onChange={setView}
        options={[
          { value: 'bank', label: '题库', count: bankPool.length },
          { value: 'skills', label: '技法', count: skillPool.length },
          { value: 'materials', label: '素材', count: materialPool.length },
          { value: 'essays', label: '范文', count: essayPool.length },
          { value: 'practice', label: '练笔', count: doneCount },
        ]}
      />

      {/* ---------- 题库 ---------- */}
      {view === 'bank' && (
        prompts.length === 0 ? (
          <EmptyState icon="pen" title="作文题库还没有内容">
            题库内容包合并后，这里会按学段列出题目，附审题立意、提纲示范与评分要点。
          </EmptyState>
        ) : (
          <div className="writing-view">
            <StageChips value={stage} onChange={setStage} />
            <div className="chip-row">
              <Chip active={bankGenre === '全部'} onClick={() => setBankGenre('全部')}>全部题型</Chip>
              {bankGenreChips.map((item) => (
                <Chip key={item} active={bankGenre === item} onClick={() => setBankGenre(item)}>{item}</Chip>
              ))}
            </div>

            {bankPool.length === 0 ? (
              <EmptyState icon="search" title="这个范围暂无题目">换一个学段或题型看看。</EmptyState>
            ) : (
              <>
                <p className="writing-count">
                  共 {bankPool.length} 题{shownBank < bankPool.length ? `，已显示 ${shownBank} 题` : ''}
                </p>
                <div className="writing-list">
                  {bankPool.slice(0, shownBank).map((item) => {
                    const open = bankOpen === item.id;
                    const hasDraft = Boolean(drafts[item.id] && drafts[item.id].text && drafts[item.id].text.trim());
                    const done = writingDone[item.id];
                    return (
                      <div className={`writing-item ${open ? 'open' : ''}`} key={item.id}>
                        <button
                          type="button"
                          className="writing-item-row"
                          onClick={() => setBankOpen(open ? null : item.id)}
                          aria-expanded={open}
                        >
                          <span className="writing-item-main">
                            <span className="writing-item-title">{item.title}</span>
                            <span className="writing-item-meta">
                              <LevelBadge tone={STAGE_TONES[item.stage] || 'blue'}>{item.stage}</LevelBadge>
                              <LevelBadge tone={PROMPT_GENRE_TONES[item.genre] || 'blue'}>{item.genre}</LevelBadge>
                              {done && <LevelBadge tone="green">已练 {done.words} 字</LevelBadge>}
                              {!done && hasDraft && <LevelBadge tone="amber">有草稿</LevelBadge>}
                            </span>
                          </span>
                          <Icon name={open ? 'up' : 'down'} size={15} />
                        </button>
                        {open && (
                          <div className="writing-item-expand">
                            <PromptGuide prompt={item} />
                            <button type="button" className="primary-button wide-button" onClick={() => openPractice(item.id)}>
                              <Icon name="edit" size={16} /> {hasDraft ? '继续写这篇' : '写这篇'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {shownBank < bankPool.length && (
                  <button
                    type="button"
                    className="secondary-button wide-button writing-more"
                    onClick={() => setShownBank((n) => n + LIST_PAGE)}
                  >
                    加载更多（还剩 {bankPool.length - shownBank} 题）
                  </button>
                )}
              </>
            )}
          </div>
        )
      )}

      {/* ---------- 技法 ---------- */}
      {view === 'skills' && (
        skills.length === 0 ? (
          <EmptyState icon="list" title="技法库还没有内容">
            写作技法按文体合并后出现在这里：讲解、结构模板、正反示例与升格示范。
          </EmptyState>
        ) : (
          <div className="writing-view">
            <StageChips value={stage} onChange={setStage} />
            <div className="chip-row">
              <Chip active={skillGenre === '全部'} onClick={() => setSkillGenre('全部')}>全部文体</Chip>
              {skillGenreChips.map((item) => (
                <Chip key={item} active={skillGenre === item} onClick={() => setSkillGenre(item)}>{item}</Chip>
              ))}
            </div>

            {skillPool.length === 0 ? (
              <EmptyState icon="search" title="这个范围暂无技法">换一个学段或文体看看。</EmptyState>
            ) : (
              <>
                <p className="writing-count">
                  共 {skillPool.length} 条{shownSkills < skillPool.length ? `，已显示 ${shownSkills} 条` : ''}
                </p>
                <div className="writing-list">
                  {skillPool.slice(0, shownSkills).map((item) => {
                    const open = skillOpen === item.id;
                    return (
                      <div className={`writing-item ${open ? 'open' : ''}`} key={item.id}>
                        <button
                          type="button"
                          className="writing-item-row"
                          onClick={() => setSkillOpen(open ? null : item.id)}
                          aria-expanded={open}
                        >
                          <span className="writing-item-main">
                            <span className="writing-item-title">{item.title}</span>
                            <span className="writing-item-meta">
                              <LevelBadge tone={TEXT_GENRE_TONES[item.genre] || 'blue'}>{item.genre}</LevelBadge>
                              <LevelBadge tone={STAGE_TONES[item.stage] || 'teal'}>{item.stage}</LevelBadge>
                            </span>
                            <span className="writing-item-blurb">{item.intro}</span>
                          </span>
                          <Icon name={open ? 'up' : 'down'} size={15} />
                        </button>
                        {open && (
                          <div className="writing-item-expand">
                            <p className="writing-info-block">{item.intro}</p>
                            <div className="writing-guide-sec">
                              <p className="writing-guide-label"><Icon name="layers" size={14} /> 结构模板</p>
                              <ol className="writing-guide-list steps">
                                {item.template.map((step) => <li key={step}>{step}</li>)}
                              </ol>
                            </div>
                            <div className="writing-guide-sec">
                              <p className="writing-guide-label ok"><Icon name="check" size={14} /> 要这样</p>
                              <ul className="writing-guide-list mark ok">
                                {item.dos.map((line) => (
                                  <li key={line}><Icon name="check" size={13} /><span>{line}</span></li>
                                ))}
                              </ul>
                            </div>
                            <div className="writing-guide-sec">
                              <p className="writing-guide-label bad"><Icon name="close" size={14} /> 别这样</p>
                              <ul className="writing-guide-list mark bad">
                                {item.donts.map((line) => (
                                  <li key={line}><Icon name="close" size={13} /><span>{line}</span></li>
                                ))}
                              </ul>
                            </div>
                            {item.upgrade && (
                              <div className="writing-guide-sec">
                                <p className="writing-guide-label"><Icon name="sparkle" size={14} /> 升格示例</p>
                                <p className="writing-upgrade">{item.upgrade}</p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {shownSkills < skillPool.length && (
                  <button
                    type="button"
                    className="secondary-button wide-button writing-more"
                    onClick={() => setShownSkills((n) => n + LIST_PAGE)}
                  >
                    加载更多（还剩 {skillPool.length - shownSkills} 条）
                  </button>
                )}
              </>
            )}
          </div>
        )
      )}

      {/* ---------- 素材（无学段字段，仅分类 + 搜索） ---------- */}
      {view === 'materials' && (
        materials.length === 0 ? (
          <EmptyState icon="bookmark" title="素材库还没有内容">
            人物、时新、名言、哲理素材合并后出现在这里，可按分类浏览或搜索主题。
          </EmptyState>
        ) : (
          <div className="writing-view">
            <div className="chip-row">
              <Chip active={materialCategory === '全部'} onClick={() => setMaterialCategory('全部')}>全部分类</Chip>
              {materialCategoryChips.map((item) => (
                <Chip key={item} active={materialCategory === item} onClick={() => setMaterialCategory(item)}>{item}</Chip>
              ))}
            </div>
            <div className="writing-search">
              <Icon name="search" size={17} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜素材名、主题或内容关键词"
                aria-label="搜索素材"
              />
              {search && (
                <button type="button" className="icon-button tiny-button" onClick={() => setSearch('')} aria-label="清空搜索">
                  <Icon name="close" size={14} />
                </button>
              )}
            </div>

            {materialPool.length === 0 ? (
              <EmptyState icon="search" title="没有找到匹配的素材">
                换个关键词试试，或清空搜索按分类浏览。
              </EmptyState>
            ) : (
              <>
                <p className="writing-count">
                  共 {materialPool.length} 条{shownMaterials < materialPool.length ? `，已显示 ${shownMaterials} 条` : ''}
                </p>
                <div className="writing-list">
                  {materialPool.slice(0, shownMaterials).map((item) => {
                    const open = materialOpen === item.id;
                    return (
                      <div className={`writing-item ${open ? 'open' : ''}`} key={item.id}>
                        <button
                          type="button"
                          className="writing-item-row"
                          onClick={() => setMaterialOpen(open ? null : item.id)}
                          aria-expanded={open}
                        >
                          <span className="writing-item-main">
                            <span className="writing-item-title">{item.title}</span>
                            <span className="writing-item-meta">
                              <LevelBadge tone={MATERIAL_TONES[item.category] || 'blue'}>{item.category}</LevelBadge>
                              <span className="writing-item-theme">{item.theme}</span>
                            </span>
                            <span className="writing-item-blurb writing-material-blurb">{item.content}</span>
                          </span>
                          <Icon name={open ? 'up' : 'down'} size={15} />
                        </button>
                        {open && (
                          <div className="writing-item-expand">
                            <p className="writing-info-block">{item.content}</p>
                            <div className="writing-usage">
                              <p className="writing-usage-label"><Icon name="edit" size={13} /> 化用示范</p>
                              <p>{item.usage}</p>
                            </div>
                            {item.source && <p className="writing-source">来源 · {item.source}</p>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {shownMaterials < materialPool.length && (
                  <button
                    type="button"
                    className="secondary-button wide-button writing-more"
                    onClick={() => setShownMaterials((n) => n + LIST_PAGE)}
                  >
                    加载更多（还剩 {materialPool.length - shownMaterials} 条）
                  </button>
                )}
              </>
            )}
          </div>
        )
      )}

      {/* ---------- 范文 ---------- */}
      {view === 'essays' && (
        essays.length === 0 ? (
          <EmptyState icon="scroll" title="范文库还没有内容">
            范文合并后在这里阅读：正文分段，逐段配点评与亮点批注。
          </EmptyState>
        ) : (
          <div className="writing-view">
            <StageChips value={stage} onChange={setStage} />
            <div className="chip-row">
              <Chip active={essayGenre === '全部'} onClick={() => setEssayGenre('全部')}>全部文体</Chip>
              {essayGenreChips.map((item) => (
                <Chip key={item} active={essayGenre === item} onClick={() => setEssayGenre(item)}>{item}</Chip>
              ))}
            </div>

            {essayPool.length === 0 ? (
              <EmptyState icon="search" title="这个范围暂无范文">换一个学段或文体看看。</EmptyState>
            ) : (
              <>
                <p className="writing-count">
                  共 {essayPool.length} 篇{shownEssays < essayPool.length ? `，已显示 ${shownEssays} 篇` : ''}
                </p>
                <div className="writing-list">
                  {essayPool.slice(0, shownEssays).map((item) => (
                    <div className="writing-item" key={item.id}>
                      <button type="button" className="writing-item-row" onClick={() => openEssay(item.id)}>
                        <span className="writing-item-main">
                          <span className="writing-item-title">{item.title}</span>
                          <span className="writing-item-meta">
                            <LevelBadge tone={STAGE_TONES[item.stage] || 'blue'}>{item.stage}</LevelBadge>
                            <LevelBadge tone={TEXT_GENRE_TONES[item.genre] || 'blue'}>{item.genre}</LevelBadge>
                            <span className="writing-item-status">{item.essay.length} 段 · 约 {essayChars(item)} 字</span>
                          </span>
                        </span>
                        <Icon name="right" size={16} />
                      </button>
                    </div>
                  ))}
                </div>
                {shownEssays < essayPool.length && (
                  <button
                    type="button"
                    className="secondary-button wide-button writing-more"
                    onClick={() => setShownEssays((n) => n + LIST_PAGE)}
                  >
                    加载更多（还剩 {essayPool.length - shownEssays} 篇）
                  </button>
                )}
              </>
            )}
          </div>
        )
      )}

      {/* ---------- 我的练笔 ---------- */}
      {view === 'practice' && (
        activePrompt ? (
          <div className="writing-editor-wrap">
            <button type="button" className="back-button" onClick={closeEditor}>
              <Icon name="left" size={18} /> 返回选题
            </button>

            <Card className="writing-topic-card">
              <div className="writing-topic-badges">
                <LevelBadge tone={STAGE_TONES[activePrompt.stage] || 'blue'}>{activePrompt.stage}</LevelBadge>
                <LevelBadge tone={PROMPT_GENRE_TONES[activePrompt.genre] || 'blue'}>{activePrompt.genre}</LevelBadge>
                {doneInfo && <LevelBadge tone="green">已完成 {doneInfo.words} 字</LevelBadge>}
              </div>
              <button
                type="button"
                className="writing-topic-toggle"
                onClick={() => setTopicOpen((prev) => !prev)}
                aria-expanded={topicOpen}
              >
                <span className={`writing-topic-title ${topicOpen ? 'open' : ''}`}>{activePrompt.title}</span>
                {activePrompt.title.length > 60 && (
                  <span className="writing-topic-toggle-hint">
                    {topicOpen ? '收起完整题目' : '展开完整题目'}
                    <Icon name={topicOpen ? 'up' : 'down'} size={13} />
                  </span>
                )}
              </button>
            </Card>

            <Card className="writing-editor-card">
              <textarea
                className="writing-editor-input"
                value={activeText}
                onChange={(event) => setTexts((prev) => ({ ...prev, [activePrompt.id]: event.target.value }))}
                placeholder="动笔写在这里。草稿会自动保存，随时可以退出再回来接着写。"
                aria-label={`《${promptLabel(activePrompt)}》练笔编辑区`}
                spellCheck="false"
                rows={10}
              />
              <div className="writing-save-line">
                <span className={`writing-save-dot ${dirty ? 'dirty' : 'ok'}`} aria-hidden="true" />
                <span>
                  {dirty
                    ? '输入中，稍后自动保存'
                    : savedDraft && savedDraft.updated
                      ? `已自动保存 ${formatClock(savedDraft.updated)}`
                      : '尚未保存'}
                </span>
                <button type="button" className="text-button" onClick={saveNow}>立即保存</button>
              </div>

              <div className="writing-word-row">
                <div className="writing-word-main">
                  <strong>{chars}</strong>
                  <span>字 · 稿纸口径</span>
                </div>
                <div className="writing-word-side">
                  <span>汉字 {hanzi}</span>
                  {chars >= target ? (
                    <LevelBadge tone="green">已达标 {target} 字</LevelBadge>
                  ) : (
                    <span className="muted tiny">目标 {target} 字 · 还差 {target - chars}</span>
                  )}
                </div>
              </div>
              <ProgressBar
                value={clamp01(target > 0 ? chars / target : 1)}
                tone={chars >= target ? 'green' : ''}
                label="练笔字数进度"
              />

              <div className="writing-editor-actions">
                <button type="button" className="text-button" onClick={clearDraft}>
                  <Icon name="rotate" size={14} /> 清空重写
                </button>
              </div>
            </Card>

            <Card className="writing-done-card">
              <div className="writing-done-row">
                <div className="writing-done-copy">
                  <p className="writing-done-title">{doneInfo ? '这篇已完成' : '写完了吗？'}</p>
                  <button
                    type="button"
                    className="primary-button writing-done-button"
                    disabled={chars < DONE_MIN_CHARS}
                    onClick={markDone}
                  >
                    <Icon name="check" size={16} /> {doneInfo ? '更新完成字数' : '标记完成'}
                  </button>
                </div>
              </div>
              <p className="writing-done-note">
                {doneInfo
                  ? `完成于 ${formatDay(doneInfo.at)}；再次标记只更新字数，不重复计 XP。`
                  : `标记完成会计入今日作文清单，首次 +20 XP；写满 ${DONE_MIN_CHARS} 字即可标记。`}
              </p>
            </Card>

            <Card className="writing-ref-card">
              <SectionTitle action={<span className="muted tiny">对照着写，进步最快</span>}>对照参考</SectionTitle>
              <Segmented
                ariaLabel="切换对照内容"
                value={refTab}
                onChange={setRefTab}
                options={[
                  { value: 'outline', label: '提纲 · 立意' },
                  { value: 'essay', label: '范文' },
                ]}
              />
              {refTab === 'outline' ? (
                <PromptGuide prompt={activePrompt} />
              ) : (
                <div className="writing-ref-essay">
                  {refChoices.length > 1 && (
                    <div className="chip-row writing-ref-chips">
                      {refChoices.map((item, index) => (
                        <Chip
                          key={item.id}
                          active={Boolean(refEssay && refEssay.id === item.id)}
                          onClick={() => setRefEssayId(item.id)}
                        >
                          {index < refMatched.length ? `同题 · ${item.title}` : item.title}
                        </Chip>
                      ))}
                    </div>
                  )}
                  {refEssay ? (
                    <>
                      <div className="writing-ref-head">
                        <strong>{refEssay.title}</strong>
                        <LevelBadge tone={TEXT_GENRE_TONES[refEssay.genre] || 'blue'}>{refEssay.genre}</LevelBadge>
                        <span className="writing-meta-plain">{refEssay.essay.length} 段 · 约 {essayChars(refEssay)} 字</span>
                      </div>
                      <EssayBody essay={refEssay} />
                      <EssayHighlights essay={refEssay} />
                    </>
                  ) : (
                    <div className="writing-ref-empty">
                      {refChoices.length > 0
                        ? '本题暂无同题范文，先照提纲搭骨架；也可以点上面的标签，参考同学段范文。'
                        : '范文内容包待并入，先照提纲写，范文合并后可在这里对照。'}
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>
        ) : prompts.length === 0 ? (
          <EmptyState icon="edit" title="练笔题库还没有内容">
            题目内容包合并后在这里选题动笔；草稿自动保存，写满 300 字可标记完成。
          </EmptyState>
        ) : (
          <div className="writing-picker">
            <Card>
              <div className="writing-prac-stats">
                <div><strong>{doneCount}</strong><span>已完成</span></div>
                <div><strong>{draftRows.length}</strong><span>进行中草稿</span></div>
                <div><strong>{pickerPool.length}</strong><span>可选题目</span></div>
              </div>
              <p className="writing-prac-note muted tiny">
                选一题动笔，草稿自动保存；写满 {DONE_MIN_CHARS} 字可标记完成，计入今日清单。
              </p>
            </Card>

            {draftRows.length > 0 && (
              <Card>
                <SectionTitle action={<span className="muted tiny">自动保存</span>}>继续练笔</SectionTitle>
                <div className="writing-draft-list">
                  {draftRows.slice(0, 5).map((row) => (
                    <button
                      type="button"
                      className="writing-draft-row"
                      key={row.prompt.id}
                      onClick={() => openPractice(row.prompt.id)}
                    >
                      <span className="writing-draft-main">
                        <span className="writing-draft-title">{promptLabel(row.prompt)}</span>
                        <span className="writing-draft-meta">
                          {countChars(row.draft.text)} 字 · {formatClock(row.draft.updated)} 保存
                        </span>
                      </span>
                      <Icon name="edit" size={15} />
                    </button>
                  ))}
                </div>
              </Card>
            )}

            <StageChips value={stage} onChange={setStage} />

            <p className="writing-count">
              共 {pickerPool.length} 题{shownPicker < pickerPool.length ? `，已显示 ${shownPicker} 题` : ''}
            </p>
            <div className="writing-list">
              {pickerPool.slice(0, shownPicker).map((item) => {
                const hasDraft = Boolean(drafts[item.id] && drafts[item.id].text && drafts[item.id].text.trim());
                const done = writingDone[item.id];
                return (
                  <div className="writing-item" key={item.id}>
                    <button type="button" className="writing-item-row" onClick={() => openPractice(item.id)}>
                      <span className="writing-item-main">
                        <span className="writing-item-title">{item.title}</span>
                        <span className="writing-item-meta">
                          <LevelBadge tone={STAGE_TONES[item.stage] || 'blue'}>{item.stage}</LevelBadge>
                          <LevelBadge tone={PROMPT_GENRE_TONES[item.genre] || 'blue'}>{item.genre}</LevelBadge>
                          {done && <LevelBadge tone="green">已练 {done.words} 字</LevelBadge>}
                          {!done && hasDraft && <LevelBadge tone="amber">有草稿</LevelBadge>}
                        </span>
                      </span>
                      <Icon name="right" size={16} />
                    </button>
                  </div>
                );
              })}
            </div>
            {shownPicker < pickerPool.length && (
              <button
                type="button"
                className="secondary-button wide-button writing-more"
                onClick={() => setShownPicker((n) => n + LIST_PAGE)}
              >
                加载更多（还剩 {pickerPool.length - shownPicker} 题）
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
}
