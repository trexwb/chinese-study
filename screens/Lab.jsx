import { useEffect, useMemo, useState } from 'react';
import { culture, devices, templates, wenyanWords } from '../data/knowledge.js';
import { filterMistakes, mistakeStats, MISTAKE_MODULES } from '../useStudy.js';
import { formatDay } from '../utils.js';
import {
  Chip,
  EmptyState,
  Icon,
  LevelBadge,
  ProgressBar,
  ScreenHeader,
  Segmented,
  SpeakButton,
} from '../ui.jsx';

/* ============================================================
   速查页（screens/Lab.jsx）
   - 知识速查：文化常识 / 修辞与手法 / 文言实词虚词，分类 + 搜索
   - 答题模板：按题型查公式、操作步骤、例题示范
   - 错题本：按模块 / 题型 / 时间回看，标记已掌握，可重做
   - 数据由本页自行 import 自 data/knowledge.js；错题本全部走
     useStudy 的 action（XP 已内置：重做答对 +3 / 答错 +1，掌握 +2）
   - 内容包未并入时四个常量为空数组，各分区给可读空态
   ============================================================ */

const KNOW_PAGE = 30;    // 速查列表分页
const TPL_PAGE = 12;     // 模板列表分页
const MIST_PAGE = 20;    // 错题列表分页

const KNOW_TABS = [
  { value: 'culture', label: '文化常识', count: culture.length },
  { value: 'devices', label: '修辞手法', count: devices.length },
  { value: 'wenyan', label: '文言字词', count: wenyanWords.length },
];
const KNOW_ALL_LABELS = { culture: '全部类别', devices: '全部类型', wenyan: '全部字词' };
const KNOW_PLACEHOLDERS = {
  culture: '搜词条名或解释，如「及笄」',
  devices: '搜手法名或示例，如「比喻」',
  wenyan: '搜字词、义项或例句，如「亡」',
};
const KNOW_HINTS = {
  culture: '词条按类别归档，点击展开完整解释，可朗读记忆。',
  devices: '展开看概念、课文示例与可直接套用的「答题句式」。',
  wenyan: '每个义项配教材例句与翻译，展开末尾有辨析小结。',
};

// 分类标签顺序：先按 schema 枚举固定顺序，枚举外的新值排在后面。
const CULTURE_CATEGORIES = ['称谓', '官职', '科举', '历法', '地理', '礼仪', '年龄', '音乐', '刑罚'];
const DEVICE_TYPES = ['修辞', '表现手法', '描写方法', '论证方法'];
const WY_KINDS = ['实词', '虚词'];
const TPL_MODULES = ['全部', '现代文', '古诗文'];
const TPL_STAGES = ['全部', '中考', '高考', '通用'];

const CULTURE_TONES = {
  称谓: 'violet', 官职: 'blue', 科举: 'teal', 历法: 'amber', 地理: 'green',
  礼仪: 'red', 年龄: 'amber', 音乐: 'violet', 刑罚: 'red',
};
const DEVICE_TONES = { 修辞: 'red', 表现手法: 'violet', 描写方法: 'teal', 论证方法: 'blue' };
const MODULE_TONES = {
  classics: 'teal', textbooks: 'green', basics: 'blue',
  reading: 'violet', books: 'amber', exam: 'red', other: 'amber',
};
const TPL_MODULE_TONES = { 现代文: 'blue', 古诗文: 'teal' };
const STAGE_TONES = { 中考: 'teal', 高考: 'blue', 通用: 'green' };

const MIST_STATUSES = [
  { value: 'open', label: '待攻克' },
  { value: 'mastered', label: '已掌握' },
  { value: 'all', label: '全部' },
];
const MIST_SORTS = [
  { value: 'recent', label: '最近添加' },
  { value: 'oldest', label: '添加最早' },
  { value: 'practice', label: '最近练习' },
];

// 按固定枚举顺序取池子里实际出现的取值（枚举外的排后面），用于渲染分类 chip。
function orderedValues(pool, pick, order) {
  const present = [...new Set(pool.map((item) => pick(item)).filter(Boolean))];
  return [...order.filter((value) => present.includes(value)), ...present.filter((value) => !order.includes(value))];
}

const contains = (haystack, needle) => String(haystack || '').toLowerCase().includes(needle);

/* ---------- 知识速查 · 三种词条卡（具名导出，仅供自查测试复用；页面契约仍以默认导出为准） ---------- */

export function CultureCard({ item, open, onToggle }) {
  return (
    <div className={`lab-know-card ${open ? 'open' : ''}`}>
      <button type="button" className="lab-know-row" onClick={onToggle} aria-expanded={open}>
        <span className="lab-know-top">
          <strong className="lab-know-title">{item.title}</strong>
          <LevelBadge tone={CULTURE_TONES[item.category] || 'amber'}>{item.category}</LevelBadge>
        </span>
        {!open && <p className="lab-know-preview">{item.content}</p>}
        <span className="lab-know-toggle">
          <Icon name={open ? 'up' : 'down'} size={14} />
          {open ? '收起' : '展开全文'}
        </span>
      </button>
      {open && (
        <div className="lab-know-body">
          <p className="lab-know-text">{item.content}</p>
          <div className="lab-know-foot">
            <SpeakButton text={`${item.title}。${item.content}`} small />
            <span className="muted tiny">单击朗读，双击停止</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function DeviceCard({ item, open, onToggle }) {
  return (
    <div className={`lab-know-card ${open ? 'open' : ''}`}>
      <button type="button" className="lab-know-row" onClick={onToggle} aria-expanded={open}>
        <span className="lab-know-top">
          <strong className="lab-know-title">{item.name}</strong>
          <LevelBadge tone={DEVICE_TONES[item.type] || 'blue'}>{item.type}</LevelBadge>
        </span>
        {!open && <p className="lab-know-preview">{item.explain}</p>}
        <span className="lab-know-toggle">
          <Icon name={open ? 'up' : 'down'} size={14} />
          {open ? '收起' : '展开示例与句式'}
        </span>
      </button>
      {open && (
        <div className="lab-know-body">
          <p className="lab-know-text">{item.explain}</p>
          <div className="lab-know-sample">
            <span className="lab-sub-label">课文示例</span>
            <p>{item.example}</p>
          </div>
          <div className="lab-know-effect">
            <span className="lab-sub-label">答题句式</span>
            <p>{item.effect}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export function WenyanCard({ item, open, onToggle }) {
  const meanings = Array.isArray(item.meanings) ? item.meanings : [];
  const first = meanings[0];
  return (
    <div className={`lab-know-card ${open ? 'open' : ''}`}>
      <button type="button" className="lab-know-row" onClick={onToggle} aria-expanded={open}>
        <span className="lab-know-top">
          <strong className="lab-wy-word">{item.word}</strong>
          <LevelBadge tone={item.kind === '实词' ? 'green' : 'violet'}>{item.kind}</LevelBadge>
          <span className="lab-wy-count">{meanings.length} 个义项</span>
        </span>
        {!open && first && <p className="lab-know-preview">{first.sense}</p>}
        <span className="lab-know-toggle">
          <Icon name={open ? 'up' : 'down'} size={14} />
          {open ? '收起' : '展开义项与辨析'}
        </span>
      </button>
      {open && (
        <div className="lab-know-body">
          <div className="lab-wy-meanings">
            {meanings.map((meaning, index) => (
              <div className="lab-wy-meaning" key={index}>
                <p className="lab-wy-sense">{meaning.sense}</p>
                <p className="lab-wy-example">{meaning.example}</p>
                {meaning.trans && <p className="lab-wy-trans">{meaning.trans}</p>}
              </div>
            ))}
          </div>
          <div className="lab-wy-usage">
            <span className="lab-sub-label">辨析小结</span>
            <p>{item.usage}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- 答题模板卡 ---------- */

export function TemplateCard({ item, open, onToggle }) {
  return (
    <div className={`lab-know-card ${open ? 'open' : ''}`}>
      <button type="button" className="lab-know-row" onClick={onToggle} aria-expanded={open}>
        <span className="lab-know-top">
          <strong className="lab-know-title">{item.qtype}</strong>
          <LevelBadge tone={TPL_MODULE_TONES[item.module] || 'blue'}>{item.module}</LevelBadge>
          <LevelBadge tone={STAGE_TONES[item.stage] || 'green'}>{item.stage}</LevelBadge>
        </span>
        <p className="lab-tpl-formula"><Icon name="target" size={14} />{item.formula}</p>
        <span className="lab-know-toggle">
          <Icon name={open ? 'up' : 'down'} size={14} />
          {open ? '收起' : '展开步骤与例题'}
        </span>
      </button>
      {open && (
        <div className="lab-know-body">
          <span className="lab-sub-label">操作步骤</span>
          <ol className="lab-tpl-steps">
            {item.steps.map((step, index) => <li key={index}>{step}</li>)}
          </ol>
          <div className="lab-tpl-example">
            <span className="lab-sub-label">例题示范</span>
            <p className="lab-tpl-stem">{item.example.stem}</p>
            <p className="lab-tpl-answer">{item.example.answer}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- 错题卡 ---------- */

export function MistakeCard({ item, open, onToggle, onMaster, onRedo, onRemove }) {
  const mastered = item.mastered === true;
  return (
    <div className={`lab-mist-card ${mastered ? 'done' : ''} ${open ? 'open' : ''}`}>
      <div className="lab-mist-row">
        <button type="button" className="lab-mist-main" onClick={onToggle} aria-expanded={open}>
          <span className="lab-mist-top">
            <LevelBadge tone={MODULE_TONES[item.module] || 'amber'}>
              {MISTAKE_MODULES[item.module] || '其他'}
            </LevelBadge>
            <span className="lab-mist-qtype">{item.qtype}</span>
            <span className="muted tiny">{formatDay(item.added)}</span>
          </span>
          <span className="lab-mist-stem">{item.stem}</span>
          {item.redoCount > 0 && (
            <span className={`lab-mist-last ${item.lastResult === 'right' ? 'ok' : 'bad'}`}>
              重做 {item.redoCount} 次 · {item.lastResult === 'right' ? '上次答对' : '上次答错'}
            </span>
          )}
          <span className="lab-know-toggle">
            <Icon name={open ? 'up' : 'down'} size={14} />
            {open ? '收起' : '答案与重做'}
          </span>
        </button>
        <button
          type="button"
          className={`lab-mist-master ${mastered ? 'on' : ''}`}
          onClick={onMaster}
          aria-pressed={mastered}
          aria-label={mastered ? '取消掌握标记' : '标记已掌握'}
          title={mastered ? '取消掌握' : '标记已掌握'}
        >
          <Icon name="check" size={16} />
        </button>
      </div>
      {open && (
        <div className="lab-mist-open">
          <div className="lab-mist-block">
            <span className="lab-sub-label">参考答案</span>
            <p>{item.answer || '（这条错题没有答案记录）'}</p>
          </div>
          {item.explain && (
            <div className="lab-mist-block soft">
              <span className="lab-sub-label">解析</span>
              <p>{item.explain}</p>
            </div>
          )}
          <p className="lab-mist-meta muted tiny">
            {mastered
              ? `已掌握${item.masteredAt ? ` · ${formatDay(item.masteredAt)}` : ''}`
              : '待攻克'}
            {item.lastAt ? ` · 最近练习 ${formatDay(item.lastAt)}` : ''}
          </p>
          <div className="lab-mist-actions">
            <button type="button" className="lab-mist-redo ok" onClick={() => onRedo(true)}>这次答对了</button>
            <button type="button" className="lab-mist-redo bad" onClick={() => onRedo(false)}>还是没记住</button>
            <button type="button" className="text-button" onClick={onRemove}>
              <Icon name="trash" size={14} /> 删除
            </button>
          </div>
          <p className="form-note">答对 +3 XP，答错 +1 XP 并取消掌握标记；标记掌握 +2 XP。</p>
        </div>
      )}
    </div>
  );
}

/* ---------- 页面 ---------- */

export default function Lab({ data, actions, intent }) {
  const [view, setView] = useState('knowledge');

  // 知识速查
  const [knowTab, setKnowTab] = useState('culture');
  const [knowCategory, setKnowCategory] = useState('全部');
  const [knowSearch, setKnowSearch] = useState('');
  const [knowShown, setKnowShown] = useState(KNOW_PAGE);
  const [knowExpanded, setKnowExpanded] = useState(null);

  // 答题模板
  const [tplModule, setTplModule] = useState('全部');
  const [tplStage, setTplStage] = useState('全部');
  const [tplSearch, setTplSearch] = useState('');
  const [tplShown, setTplShown] = useState(TPL_PAGE);
  const [tplExpanded, setTplExpanded] = useState(null);

  // 错题本
  const [mistModule, setMistModule] = useState('全部');
  const [mistQtype, setMistQtype] = useState('全部');
  const [mistStatus, setMistStatus] = useState('open');
  const [mistSort, setMistSort] = useState('recent');
  const [mistShown, setMistShown] = useState(MIST_PAGE);
  const [mistExpanded, setMistExpanded] = useState(null);

  const mistakes = Array.isArray(data.mistakes) ? data.mistakes : [];
  const stats = mistakeStats(data);
  const knowTotal = culture.length + devices.length + wenyanWords.length;

  // 跨页 intent：定位分区或某条错题（docs/schema.md A7）。
  useEffect(() => {
    if (!intent) return;
    if (intent.view === 'knowledge' || intent.view === 'templates' || intent.view === 'mistakes') {
      setView(intent.view);
    }
    if (intent.mistakeId) {
      setView('mistakes');
      setMistStatus('all'); // 已掌握的错题也能被定位到
      setMistExpanded(intent.mistakeId);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [intent?.nonce]);

  // 筛选动作统一走 handler：重置分页与展开项，避免 effect 时序问题。
  function pickKnowTab(value) {
    setKnowTab(value);
    setKnowCategory('全部');
    setKnowSearch('');
    setKnowShown(KNOW_PAGE);
    setKnowExpanded(null);
  }
  function pickKnowCategory(value) {
    setKnowCategory(value);
    setKnowShown(KNOW_PAGE);
    setKnowExpanded(null);
  }
  function changeKnowSearch(value) {
    setKnowSearch(value);
    setKnowShown(KNOW_PAGE);
    setKnowExpanded(null);
  }
  function pickTplModule(value) {
    setTplModule(value);
    setTplShown(TPL_PAGE);
    setTplExpanded(null);
  }
  function pickTplStage(value) {
    setTplStage(value);
    setTplShown(TPL_PAGE);
    setTplExpanded(null);
  }
  function changeTplSearch(value) {
    setTplSearch(value);
    setTplShown(TPL_PAGE);
    setTplExpanded(null);
  }
  function pickMistModule(value) {
    setMistModule(value);
    setMistQtype('全部'); // 题型池随模块变化，一并归位
    setMistShown(MIST_PAGE);
    setMistExpanded(null);
  }
  function pickMistQtype(value) {
    setMistQtype(value);
    setMistShown(MIST_PAGE);
    setMistExpanded(null);
  }
  function pickMistStatus(value) {
    setMistStatus(value);
    setMistShown(MIST_PAGE);
    setMistExpanded(null);
  }
  function pickMistSort(value) {
    setMistSort(value);
    setMistShown(MIST_PAGE);
    setMistExpanded(null);
  }
  function clearMistFilters() {
    pickMistModule('全部');
    pickMistStatus('all');
    setMistSort('recent');
  }

  // —— 知识速查派生：分类 + 搜索 ——
  const knowPool = knowTab === 'culture' ? culture : knowTab === 'devices' ? devices : wenyanWords;
  const knowCategories = useMemo(() => orderedValues(
    knowPool,
    (item) => (knowTab === 'culture' ? item.category : knowTab === 'devices' ? item.type : item.kind),
    knowTab === 'culture' ? CULTURE_CATEGORIES : knowTab === 'devices' ? DEVICE_TYPES : WY_KINDS,
  ), [knowPool, knowTab]);
  const knowQuery = knowSearch.trim().toLowerCase();
  const knowFiltered = useMemo(() => knowPool.filter((item) => {
    const category = knowTab === 'culture' ? item.category : knowTab === 'devices' ? item.type : item.kind;
    if (knowCategory !== '全部' && category !== knowCategory) return false;
    if (!knowQuery) return true;
    if (knowTab === 'culture') return contains(item.title, knowQuery) || contains(item.content, knowQuery);
    if (knowTab === 'devices') {
      return contains(item.name, knowQuery) || contains(item.explain, knowQuery)
        || contains(item.example, knowQuery) || contains(item.effect, knowQuery);
    }
    return contains(item.word, knowQuery) || contains(item.usage, knowQuery)
      || (item.meanings || []).some((meaning) => contains(meaning.sense, knowQuery)
        || contains(meaning.example, knowQuery) || contains(meaning.trans, knowQuery));
  }), [knowPool, knowTab, knowCategory, knowQuery]);
  const knowVisible = knowFiltered.slice(0, knowShown);
  const toggleKnow = (id) => setKnowExpanded((prev) => (prev === id ? null : id));

  // —— 答题模板派生 ——
  const tplQuery = tplSearch.trim().toLowerCase();
  const tplFiltered = useMemo(() => templates.filter((item) => {
    if (tplModule !== '全部' && item.module !== tplModule) return false;
    if (tplStage !== '全部' && item.stage !== tplStage) return false;
    if (!tplQuery) return true;
    return contains(item.qtype, tplQuery) || contains(item.formula, tplQuery)
      || contains(item.example && item.example.stem, tplQuery);
  }), [tplModule, tplStage, tplQuery]);
  const tplVisible = tplFiltered.slice(0, tplShown);
  const toggleTpl = (id) => setTplExpanded((prev) => (prev === id ? null : id));

  // —— 错题本派生：模块 → 题型 → 状态 → 时间排序 ——
  const mistModules = useMemo(
    () => orderedValues(mistakes, (item) => item.module, Object.keys(MISTAKE_MODULES)),
    [mistakes],
  );
  const mistPool = useMemo(
    () => filterMistakes(mistakes, { module: mistModule === '全部' ? undefined : mistModule, includeMastered: true }),
    [mistakes, mistModule],
  );
  const mistQtypes = useMemo(() => {
    const counts = new Map();
    for (const item of mistPool) counts.set(item.qtype, (counts.get(item.qtype) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [mistPool]);
  const mistFiltered = useMemo(() => {
    let list = filterMistakes(mistPool, {
      qtype: mistQtype === '全部' ? undefined : mistQtype,
      includeMastered: mistStatus !== 'open',
    });
    if (mistStatus === 'mastered') list = list.filter((item) => item.mastered);
    // added / lastAt 均为 YYYY-MM-DD 字符串，字典序即时间序。
    const byTime = {
      recent: (a, b) => b.added.localeCompare(a.added) || b.id.localeCompare(a.id),
      oldest: (a, b) => a.added.localeCompare(b.added) || a.id.localeCompare(b.id),
      practice: (a, b) => String(b.lastAt || '').localeCompare(String(a.lastAt || '')) || b.added.localeCompare(a.added),
    };
    return [...list].sort(byTime[mistSort] || byTime.recent);
  }, [mistPool, mistQtype, mistStatus, mistSort]);
  const mistVisible = mistFiltered.slice(0, mistShown);
  const toggleMist = (id) => setMistExpanded((prev) => (prev === id ? null : id));

  function masterMistake(id) {
    actions.masterMistake(id);
  }
  function redoMistake(id, ok) {
    actions.redoMistake(id, ok);
  }
  function removeMistake(id) {
    if (window.confirm('从错题本删除这条错题？删除后不再出现在回看列表里。')) {
      actions.removeMistake(id);
      setMistExpanded((prev) => (prev === id ? null : prev));
    }
  }

  return (
    <div className="screen lab-screen">
      <ScreenHeader
        eyebrow="REFERENCE"
        title="速查"
        sub="知识速查 · 答题模板 · 错题回看"
        right={<span className="lab-head-count">{knowTotal + templates.length}<small> 条</small></span>}
      />

      <Segmented
        ariaLabel="切换速查分区"
        value={view}
        onChange={setView}
        options={[
          { value: 'knowledge', label: '速查', count: knowTotal },
          { value: 'templates', label: '模板', count: templates.length },
          { value: 'mistakes', label: '错题', count: mistakes.length },
        ]}
      />

      {view === 'knowledge' && (
        knowTotal === 0 ? (
          <EmptyState icon="search" title="知识库还没有内容">
            文化常识、修辞手法与文言字词内容合并后，可在这里分类速查。
          </EmptyState>
        ) : (
          <div className="lab-know-view">
            <Segmented
              ariaLabel="切换速查类别"
              value={knowTab}
              onChange={pickKnowTab}
              options={KNOW_TABS}
            />
            <div className="lab-search">
              <Icon name="search" size={18} />
              <input
                value={knowSearch}
                onChange={(event) => changeKnowSearch(event.target.value)}
                placeholder={KNOW_PLACEHOLDERS[knowTab]}
                aria-label={`搜索${KNOW_TABS.find((tab) => tab.value === knowTab)?.label || '词条'}`}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
              />
              {knowSearch && (
                <button type="button" className="icon-button tiny-button" onClick={() => changeKnowSearch('')} aria-label="清空搜索">
                  <Icon name="close" size={15} />
                </button>
              )}
            </div>

            {knowCategories.length > 1 && (
              <div className="chip-row">
                <Chip active={knowCategory === '全部'} onClick={() => pickKnowCategory('全部')}>
                  {KNOW_ALL_LABELS[knowTab]}
                </Chip>
                {knowCategories.map((category) => (
                  <Chip key={category} active={knowCategory === category} onClick={() => pickKnowCategory(category)}>
                    {category}
                  </Chip>
                ))}
              </div>
            )}

            <p className="lab-count">
              共 {knowFiltered.length} 条
              {knowVisible.length < knowFiltered.length ? `，已显示 ${knowVisible.length} 条` : ''}
            </p>

            {knowVisible.length === 0 ? (
              <EmptyState icon="search" title="没有匹配的词条">
                换个关键词，或清空分类筛选再试。
              </EmptyState>
            ) : (
              <div className="lab-know-list">
                {knowVisible.map((item) => {
                  const open = knowExpanded === item.id;
                  const onToggle = () => toggleKnow(item.id);
                  if (knowTab === 'culture') return <CultureCard key={item.id} item={item} open={open} onToggle={onToggle} />;
                  if (knowTab === 'devices') return <DeviceCard key={item.id} item={item} open={open} onToggle={onToggle} />;
                  return <WenyanCard key={item.id} item={item} open={open} onToggle={onToggle} />;
                })}
              </div>
            )}

            {knowFiltered.length > knowVisible.length && (
              <button
                type="button"
                className="secondary-button wide-button lab-more"
                onClick={() => setKnowShown((n) => n + KNOW_PAGE)}
              >
                加载更多（还剩 {knowFiltered.length - knowVisible.length} 条）
              </button>
            )}
            <p className="lab-hint"><Icon name="sparkle" size={13} />{KNOW_HINTS[knowTab]}</p>
          </div>
        )
      )}

      {view === 'templates' && (
        templates.length === 0 ? (
          <EmptyState icon="list" title="答题模板还没有内容">
            模板内容合并后，可按题型查公式、操作步骤与例题示范。
          </EmptyState>
        ) : (
          <div className="lab-tpl-view">
            <div className="lab-search">
              <Icon name="search" size={18} />
              <input
                value={tplSearch}
                onChange={(event) => changeTplSearch(event.target.value)}
                placeholder="搜题型、公式或例题，如「赏析」"
                aria-label="搜索答题模板"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
              />
              {tplSearch && (
                <button type="button" className="icon-button tiny-button" onClick={() => changeTplSearch('')} aria-label="清空搜索">
                  <Icon name="close" size={15} />
                </button>
              )}
            </div>

            <p className="lab-filter-label">模块</p>
            <div className="chip-row">
              {TPL_MODULES.filter(
                (module) => module === '全部' || templates.some((item) => item.module === module),
              ).map((module) => (
                <Chip key={module} active={tplModule === module} onClick={() => pickTplModule(module)}>
                  {module === '全部' ? '全部模块' : module}
                </Chip>
              ))}
            </div>

            <p className="lab-filter-label">学段</p>
            <div className="chip-row">
              {TPL_STAGES.filter(
                (stage) => stage === '全部' || templates.some((item) => item.stage === stage),
              ).map((stage) => (
                <Chip key={stage} active={tplStage === stage} onClick={() => pickTplStage(stage)}>
                  {stage === '全部' ? '全部学段' : stage}
                </Chip>
              ))}
            </div>

            <p className="lab-count">
              共 {tplFiltered.length} 套
              {tplVisible.length < tplFiltered.length ? `，已显示 ${tplVisible.length} 套` : ''}
            </p>

            {tplVisible.length === 0 ? (
              <EmptyState icon="search" title="没有匹配的模板">
                换个题型关键词，或清空模块与学段筛选。
              </EmptyState>
            ) : (
              <div className="lab-know-list">
                {tplVisible.map((item) => (
                  <TemplateCard
                    key={item.id}
                    item={item}
                    open={tplExpanded === item.id}
                    onToggle={() => toggleTpl(item.id)}
                  />
                ))}
              </div>
            )}

            {tplFiltered.length > tplVisible.length && (
              <button
                type="button"
                className="secondary-button wide-button lab-more"
                onClick={() => setTplShown((n) => n + TPL_PAGE)}
              >
                加载更多（还剩 {tplFiltered.length - tplVisible.length} 套）
              </button>
            )}
            <p className="lab-hint"><Icon name="sparkle" size={13} /> 先背公式，再对着步骤走一遍例题；示例答案就是采分点示范。</p>
          </div>
        )
      )}

      {view === 'mistakes' && (
        mistakes.length === 0 ? (
          <EmptyState icon="rotate" title="错题本还是空的">
            在默写训练、专项训练、名著闯关和模拟卷里答错的题，都会自动收进这里。
          </EmptyState>
        ) : (
          <div className="lab-mist-view">
            <div className="lab-mist-stats">
              <div><strong>{stats.open}</strong><span>待攻克</span></div>
              <div><strong>{stats.mastered}</strong><span>已掌握</span></div>
              <div><strong>{mistakes.length}</strong><span>累计</span></div>
            </div>
            <ProgressBar
              value={stats.total > 0 ? stats.mastered / stats.total : 0}
              tone="green"
              label="错题掌握进度"
            />

            {mistModules.length > 1 && (
              <>
                <p className="lab-filter-label">模块</p>
                <div className="chip-row">
                  <Chip active={mistModule === '全部'} onClick={() => pickMistModule('全部')}>全部模块</Chip>
                  {mistModules.map((module) => (
                    <Chip key={module} active={mistModule === module} onClick={() => pickMistModule(module)}>
                      {MISTAKE_MODULES[module] || module}
                    </Chip>
                  ))}
                </div>
              </>
            )}

            {mistQtypes.length > 1 && (
              <>
                <p className="lab-filter-label">题型</p>
                <div className="chip-row">
                  <Chip active={mistQtype === '全部'} onClick={() => pickMistQtype('全部')}>全部题型</Chip>
                  {mistQtypes.map((qtype) => (
                    <Chip key={qtype} active={mistQtype === qtype} onClick={() => pickMistQtype(qtype)}>
                      {qtype}
                    </Chip>
                  ))}
                </div>
              </>
            )}

            <p className="lab-filter-label">状态</p>
            <div className="chip-row">
              {MIST_STATUSES.map((status) => (
                <Chip key={status.value} active={mistStatus === status.value} onClick={() => pickMistStatus(status.value)}>
                  {status.label}
                </Chip>
              ))}
            </div>

            <p className="lab-filter-label">排序</p>
            <div className="chip-row">
              {MIST_SORTS.map((sort) => (
                <Chip key={sort.value} active={mistSort === sort.value} onClick={() => pickMistSort(sort.value)}>
                  {sort.label}
                </Chip>
              ))}
            </div>

            <p className="lab-count">
              共 {mistFiltered.length} 条
              {mistVisible.length < mistFiltered.length ? `，已显示 ${mistVisible.length} 条` : ''}
            </p>

            {mistVisible.length === 0 ? (
              <EmptyState
                icon="search"
                title="没有符合条件的错题"
                action={(
                  <button type="button" className="text-button" onClick={clearMistFilters}>清空筛选</button>
                )}
              >
                当前筛选下没有错题，可切到「全部」看已掌握的条目。
              </EmptyState>
            ) : (
              <div className="lab-mist-list">
                {mistVisible.map((item) => (
                  <MistakeCard
                    key={item.id}
                    item={item}
                    open={mistExpanded === item.id}
                    onToggle={() => toggleMist(item.id)}
                    onMaster={() => masterMistake(item.id)}
                    onRedo={(ok) => redoMistake(item.id, ok)}
                    onRemove={() => removeMistake(item.id)}
                  />
                ))}
              </div>
            )}

            {mistFiltered.length > mistVisible.length && (
              <button
                type="button"
                className="secondary-button wide-button lab-more"
                onClick={() => setMistShown((n) => n + MIST_PAGE)}
              >
                加载更多（还剩 {mistFiltered.length - mistVisible.length} 条）
              </button>
            )}
            <p className="lab-hint"><Icon name="sparkle" size={13} /> 先自己想一遍再展开答案；连续答对的题点右侧 ✓ 标记掌握。</p>
          </div>
        )
      )}
    </div>
  );
}
