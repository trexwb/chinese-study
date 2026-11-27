import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { classics } from '../data/classics.js';
import { textbooks } from '../data/textbooks.js';
import { buildDictationQueue, classicCounts, MAX_BOX, REVIEW_INTERVALS } from '../useStudy.js';
import { dayKey, formatDay } from '../utils.js';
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
  SpeakButton,
} from '../ui.jsx';

const LIST_PAGE = 30;
const STAGES = ['全部', '初中', '高中'];
const JUNIOR_GRADES = ['七上', '七下', '八上', '八下', '九上', '九下'];
const SENIOR_GRADES = ['必修上', '必修下', '选必上', '选必中', '选必下'];
const GENRES = ['全部', '诗', '词', '曲', '文'];
const DICT_MODES = [
  { value: 'all', label: '全部题型' },
  { value: 'direct', label: '直接默写' },
  { value: 'comprehension', label: '理解性默写' },
];
const DICT_SCOPES = [
  { value: 'queue', label: '到期优先' },
  { value: 'due', label: '仅到期' },
  { value: 'all', label: '全部篇目' },
];
const DICT_COUNTS = [1, 2, 3, 5];
const COMPREHENSION_HINTS = [
  '的句子', '诗句', '词句', '名句', '文句', '诗中', '词中', '文中', '曲中',
  '表现', '描绘', '描写', '抒发', '表达', '蕴含', '寄寓', '揭示', '写出',
  '歌颂', '赞美', '思念', '忧国', '哲理', '志向', '情怀', '胸襟',
];

function gradeOptions(stage) {
  if (stage === '初中') return JUNIOR_GRADES;
  if (stage === '高中') return SENIOR_GRADES;
  return [...JUNIOR_GRADES, ...SENIOR_GRADES];
}

export function unitLabel(unit) {
  return unit === 0 ? '册末 · 古诗词诵读等' : `第 ${unit} 单元`;
}

// 默写判定：去空白与标点后逐字比较，只容忍标点差异，不容忍错字。
export function normalizeAnswer(text) {
  return String(text || '')
    .replace(/[\s，、；。：？！“”‘’「」《》〈〉（）【】…—·・:,;.?!"'`()\[\]{}<>_＿~-]/g, '')
    .toLowerCase();
}

// 直接默写 vs 理解性默写：题干去掉空线与括注后，剩正文长或带提示词的视为理解性。
export function dictationKind(item) {
  const core = String(item && item.q ? item.q : '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[_＿]+/g, '')
    .replace(/\s+/g, '')
    .replace(/[。：:，,！？、；]$/, '');
  const hinted = COMPREHENSION_HINTS.some((word) => core.includes(word));
  return core.length > 12 || hinted ? 'comprehension' : 'direct';
}

export function classicStatus(progress, today) {
  if (!progress) return { label: '未背', tone: 'violet' };
  if (progress.box >= MAX_BOX) return { label: '已掌握', tone: 'green' };
  if (progress.due <= today) return { label: '待复习', tone: 'red' };
  return { label: `学习中 ${progress.box}/${MAX_BOX}`, tone: 'amber' };
}

// 题干里的空线高亮成朱砂下划线。
function BlankText({ text }) {
  const parts = String(text || '').split(/[_＿]+/);
  return (
    <>
      {parts.map((part, index) => (
        <span key={index}>
          {part}
          {index < parts.length - 1 && <span className="learn-blank" aria-label="待填空">＿＿＿＿</span>}
        </span>
      ))}
    </>
  );
}

function BoxDots({ box }) {
  return (
    <span className="learn-boxes" aria-label={`复习盒 ${box || 0} / ${MAX_BOX}`}>
      {[1, 2, 3, 4].map((step) => <i key={step} className={(box || 0) >= step ? 'on' : ''} />)}
    </span>
  );
}

// speechSynthesis 逐段朗读：一段读完自动接下一段；gen 计数保证
// 停止 / 重开 / 换篇时旧朗读链立即失效（cancel 会触发旧的 onend）。
function useSequentialReader() {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [reading, setReading] = useState(null); // { index } | null
  const genRef = useRef(0);

  const stop = useCallback(() => {
    genRef.current += 1;
    if (supported) window.speechSynthesis.cancel();
    setReading(null);
  }, [supported]);

  const start = useCallback((segments, from = 0) => {
    if (!supported || !Array.isArray(segments) || segments.length === 0) return;
    genRef.current += 1;
    const gen = genRef.current;
    window.speechSynthesis.cancel();
    const speakAt = (index) => {
      if (gen !== genRef.current) return;
      if (index >= segments.length) {
        setReading(null);
        return;
      }
      setReading({ index });
      let utterance;
      try {
        utterance = new SpeechSynthesisUtterance(String(segments[index]));
      } catch {
        setReading(null);
        return;
      }
      utterance.lang = 'zh-CN';
      utterance.rate = 0.9;
      utterance.pitch = 1;
      const voices = window.speechSynthesis.getVoices();
      const chinese = voices.find((voice) => /^zh[-_]CN/i.test(voice.lang))
        || voices.find((voice) => /^zh/i.test(voice.lang));
      if (chinese) utterance.voice = chinese;
      utterance.onend = () => {
        if (gen !== genRef.current) return;
        speakAt(index + 1);
      };
      utterance.onerror = () => {
        if (gen !== genRef.current) return;
        setReading(null);
      };
      window.speechSynthesis.speak(utterance);
    };
    speakAt(from);
  }, [supported]);

  // 卸载时终止朗读并作废朗读链。
  useEffect(() => () => {
    genRef.current += 1;
    if (supported) window.speechSynthesis.cancel();
  }, [supported]);

  return { supported, reading, start, stop };
}

// 以下两个详情视图与纯函数具名导出，仅供自查测试复用；页面契约仍以默认导出为准。
export function ClassicDetail({ classic, progress, onBack, onDictate }) {
  const reader = useSequentialReader();
  const [showMode, setShowMode] = useState('pair'); // 原文 / 译文 / 对照
  const today = dayKey();
  const status = classicStatus(progress, today);
  const readingIndex = reader.reading ? reader.reading.index : null;

  // 朗读到某段时把该段滚到视口中间。
  useEffect(() => {
    if (readingIndex == null) return;
    const el = document.getElementById(`learn-para-${readingIndex}`);
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [readingIndex]);

  function toggleRead() {
    if (reader.reading) reader.stop();
    else reader.start(classic.text, 0);
  }

  return (
    <div className="screen learn-screen">
      <button type="button" className="back-button" onClick={() => { reader.stop(); onBack(); }}>
        <Icon name="left" size={18} /> 返回篇目列表
      </button>

      <header className="learn-detail-head">
        <div className="learn-meta-row">
          <LevelBadge tone="violet">{classic.genre}</LevelBadge>
          <LevelBadge tone="teal">{classic.grade}</LevelBadge>
          <LevelBadge tone={status.tone}>{status.label}</LevelBadge>
          <span className="learn-meta-plain">{classic.author} · {classic.dynasty}</span>
        </div>
        <h1>{classic.title}</h1>
        <p className="learn-detail-author">
          {classic.stage} · {classic.text.length} 段原文 · 注释 {classic.notes.length} 条
        </p>
      </header>

      <Segmented
        ariaLabel="切换原文译文视图"
        value={showMode}
        onChange={setShowMode}
        options={[
          { value: 'text', label: '原文' },
          { value: 'trans', label: '译文' },
          { value: 'pair', label: '对照' },
        ]}
      />

      <div className="learn-reader-bar">
        <button
          type="button"
          className={`learn-read-button ${reader.reading ? 'active' : ''}`}
          onClick={toggleRead}
          disabled={!reader.supported}
        >
          <Icon name={reader.reading ? 'mute' : 'volume'} size={16} />
          {reader.reading ? '停止朗读' : '逐段朗读'}
        </button>
        <span className="learn-reader-hint muted tiny">
          {reader.supported
            ? reader.reading
              ? `正在读第 ${readingIndex + 1} / ${classic.text.length} 段`
              : '从头逐段读，读完自动停'
            : '当前浏览器不支持语音朗读'}
        </span>
      </div>

      <div className="learn-paras">
        {classic.text.map((seg, index) => {
          const trans = classic.translation[index] || '';
          const active = readingIndex === index;
          return (
            <div className={`learn-para-wrap ${active ? 'reading' : ''}`} key={index} id={`learn-para-${index}`}>
              <span className="learn-para-no">{String(index + 1).padStart(2, '0')}</span>
              <div className="learn-para-main">
                {showMode !== 'trans' && <p className="learn-para-text">{seg}</p>}
                {(showMode === 'pair' || showMode === 'trans') && trans && (
                  <p className="learn-para-trans">{trans}</p>
                )}
              </div>
              <SpeakButton text={seg} small />
            </div>
          );
        })}
      </div>
      {reader.reading && (
        <p className="learn-reading-note muted tiny">
          <Icon name="headphones" size={13} /> 朗读中：当前段读完自动接下一段，点「停止朗读」随时结束。
        </p>
      )}

      <Card>
        <SectionTitle>注释</SectionTitle>
        <ul className="learn-notes">
          {classic.notes.map((note, index) => (
            <li key={`${note.word}-${index}`}>
              <strong>{note.word}</strong>
              <span>{note.explain}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <SectionTitle>赏析</SectionTitle>
        <p className="learn-info-text">{classic.appreciation}</p>
      </Card>

      <Card>
        <SectionTitle>考点</SectionTitle>
        <ul className="learn-points">
          {classic.examPoints.map((point) => (
            <li key={point}><Icon name="target" size={14} /><span>{point}</span></li>
          ))}
        </ul>
      </Card>

      <button type="button" className="primary-button wide-button" onClick={onDictate}>
        <Icon name="headphones" size={17} /> 默写训练《{classic.title}》
      </button>
    </div>
  );
}

export function TextDetail({ text, revealed, judged, onBack, onToggle, onJudge }) {
  const judgedCount = text.questions.filter((_, index) => judged[`${text.id}:${index}`]).length;
  return (
    <div className="screen learn-screen">
      <button type="button" className="back-button" onClick={onBack}>
        <Icon name="left" size={18} /> 返回课文列表
      </button>

      <header className="learn-detail-head">
        <div className="learn-meta-row">
          <LevelBadge tone="blue">{text.genre}</LevelBadge>
          <LevelBadge tone="teal">{text.grade}</LevelBadge>
          <span className="learn-meta-plain">{text.stage} · {unitLabel(text.unit)}</span>
        </div>
        <h1>{text.title}</h1>
        <p className="learn-detail-author">{text.author}</p>
      </header>

      <Card>
        <SectionTitle>作者常识</SectionTitle>
        <p className="learn-info-text">{text.authorInfo}</p>
      </Card>

      <Card>
        <SectionTitle>内容精讲</SectionTitle>
        <p className="learn-info-text">{text.summary}</p>
        {text.keyPoints.length > 0 && (
          <ul className="learn-points">
            {text.keyPoints.map((point) => (
              <li key={point}><Icon name="sparkle" size={14} /><span>{point}</span></li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <SectionTitle action={<span className="muted tiny">已自测 {judgedCount} / {text.questions.length}</span>}>
          问答自测
        </SectionTitle>
        <div className="learn-qa-list">
          {text.questions.map((item, index) => {
            const key = `${text.id}:${index}`;
            const open = Boolean(revealed[key]);
            const state = judged[key];
            return (
              <div className={`learn-qa ${state === 'right' ? 'right' : state === 'wrong' ? 'wrong' : ''}`} key={key}>
                <button type="button" className="learn-qa-q" onClick={() => onToggle(key)} aria-expanded={open}>
                  <span className="learn-qa-no">{index + 1}</span>
                  <span className="learn-qa-text">{item.q}</span>
                  <Icon name={open ? 'up' : 'down'} size={15} />
                </button>
                {open && (
                  <div className="learn-qa-answer">
                    <p>{item.a}</p>
                    {state ? (
                      <div className="learn-qa-done">
                        {state === 'right' ? (
                          <span className="learn-qa-flag ok"><Icon name="check" size={13} /> 已记对 +3 XP</span>
                        ) : (
                          <span className="learn-qa-flag bad"><Icon name="close" size={13} /> 已入错题本</span>
                        )}
                        <button type="button" className="text-button" onClick={() => onJudge(index, null)}>重测</button>
                      </div>
                    ) : (
                      <div className="learn-qa-judge">
                        <button type="button" className="learn-judge ok" onClick={() => onJudge(index, true)}>我答对了</button>
                        <button type="button" className="learn-judge bad" onClick={() => onJudge(index, false)}>没答上来</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {text.examPoints.length > 0 && (
        <Card>
          <SectionTitle>常考考点</SectionTitle>
          <ul className="learn-points">
            {text.examPoints.map((point) => (
              <li key={point}><Icon name="target" size={14} /><span>{point}</span></li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function Learn({ data, actions, intent }) {
  const [tab, setTab] = useState('texts'); // texts 课文 / classics 古诗文 / dictation 默写训练
  const [stage, setStage] = useState(STAGES.includes(data.settings.stage) ? data.settings.stage : '全部');

  // 课文：册别 → 单元 → 课文列表 → 详情
  const [grade, setGrade] = useState('全部');
  const [textShown, setTextShown] = useState(LIST_PAGE);
  const [textId, setTextId] = useState(null);
  const [revealedQ, setRevealedQ] = useState({});
  const [judgedQ, setJudgedQ] = useState({});

  // 古诗文：学段/体裁 → 篇目列表 → 详情
  const [genre, setGenre] = useState('全部');
  const [classicShown, setClassicShown] = useState(LIST_PAGE);
  const [classicId, setClassicId] = useState(null);

  // 默写训练：范围 → 篇数 → 逐句作答
  const [dictScope, setDictScope] = useState('queue');
  const [dictCount, setDictCount] = useState(2);
  const [dictMode, setDictMode] = useState('all');
  const [session, setSession] = useState(null);
  const [answer, setAnswer] = useState('');
  const [judged, setJudged] = useState(null); // { correct, given }
  const [emptyNotice, setEmptyNotice] = useState('');

  const today = dayKey();
  const dictCounts = useMemo(() => classicCounts(data), [data]);
  const queuePreview = useMemo(() => buildDictationQueue(data, 5), [data]);

  // 跨页 intent：定位古诗文详情，或直接进入默写训练。
  useEffect(() => {
    if (!intent) return;
    if (intent.dictation) {
      setTab('dictation');
      setSession(null);
      if (typeof intent.dictation === 'string') setDictScope(`classic:${intent.dictation}`);
    } else if (intent.classicId) {
      setTab('classics');
      setClassicId(intent.classicId);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [intent?.nonce]);

  // 筛选变化时分页从头开始。
  useEffect(() => { setTextShown(LIST_PAGE); }, [stage, grade]);
  useEffect(() => { setClassicShown(LIST_PAGE); }, [stage, genre]);

  // 详情打开时回到页首。
  useEffect(() => {
    if (textId || classicId) window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [textId, classicId]);

  // —— 课文列表派生 ——
  const gradeTexts = useMemo(
    () => textbooks.filter((item) => (stage === '全部' || item.stage === stage) && (grade === '全部' || item.grade === grade)),
    [textbooks, stage, grade],
  );
  const units = useMemo(() => {
    const map = new Map();
    for (const item of gradeTexts) {
      const list = map.get(item.unit) || [];
      list.push(item);
      map.set(item.unit, list);
    }
    return [...map.entries()]
      .map(([unit, items]) => ({ unit, items }))
      .sort((a, b) => (a.unit === 0 ? 1 : b.unit === 0 ? -1 : a.unit - b.unit));
  }, [gradeTexts]);
  let textBudget = textShown;
  const visibleUnits = [];
  for (const group of units) {
    if (textBudget <= 0) break;
    const items = group.items.slice(0, textBudget);
    textBudget -= items.length;
    visibleUnits.push({ unit: group.unit, items });
  }
  const renderedTexts = visibleUnits.reduce((sum, group) => sum + group.items.length, 0);

  // —— 古诗文列表派生 ——
  const filteredClassics = useMemo(
    () => classics.filter((item) => (stage === '全部' || item.stage === stage) && (genre === '全部' || item.genre === genre)),
    [classics, stage, genre],
  );
  const visibleClassics = filteredClassics.slice(0, classicShown);

  const text = textId ? textbooks.find((item) => item.id === textId) : null;
  const classic = classicId ? classics.find((item) => item.id === classicId) : null;

  // —— 问答自测 ——
  function toggleReveal(key) {
    setRevealedQ((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function judgeTextQuestion(index, ok) {
    if (!text) return;
    const key = `${text.id}:${index}`;
    if (ok === null) {
      setJudgedQ((prev) => ({ ...prev, [key]: null }));
      return;
    }
    setJudgedQ((prev) => ({ ...prev, [key]: ok ? 'right' : 'wrong' }));
    const item = text.questions[index];
    if (ok) {
      actions.record('practice', 1, 3);
    } else {
      actions.record('practice', 1, 1);
      actions.addMistake({
        id: `textbooks:${text.id}:q${index}`,
        module: 'textbooks',
        qtype: '问答',
        sourceId: text.id,
        stem: item.q,
        answer: item.a,
        explain: `出自课文《${text.title}》（${text.author}）`,
      });
    }
  }

  // —— 默写训练 ——
  function startDictation(overrideScope) {
    const scope = overrideScope || dictScope;
    let pool;
    if (scope.startsWith('classic:')) {
      const id = scope.slice(8);
      pool = classics.filter((item) => item.id === id);
    } else if (scope === 'due') {
      pool = classics.filter((item) => data.classicProgress[item.id] && data.classicProgress[item.id].due <= today);
    } else if (scope === 'all') {
      pool = classics;
    } else {
      pool = buildDictationQueue(data, 8);
    }
    const tasks = [];
    let pieces = 0;
    for (const item of pool) {
      const items = (item.dictation || [])
        .map((line, index) => ({ q: line.q, a: line.a, index, kind: dictationKind(line) }))
        .filter((line) => dictMode === 'all' || line.kind === dictMode);
      if (!items.length) continue;
      pieces += 1;
      for (const line of items) {
        tasks.push({
          classicId: item.id,
          title: item.title,
          author: item.author,
          index: line.index,
          kind: line.kind,
          q: line.q,
          a: line.a,
        });
      }
      if (pieces >= dictCount) break;
    }
    if (!tasks.length) {
      setEmptyNotice('这个范围内没有可默写的句子，换一个范围或题型试试。');
      return;
    }
    setEmptyNotice('');
    setSession({ tasks, pos: 0, results: [] });
    setAnswer('');
    setJudged(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function checkDictation() {
    if (!session || judged) return;
    const task = session.tasks[session.pos];
    if (!task) return;
    const given = answer.trim();
    if (!given) return;
    const correct = normalizeAnswer(given) === normalizeAnswer(task.a);
    setJudged({ correct, given });
    setSession((prev) => ({ ...prev, results: [...prev.results, { ...task, correct, given }] }));
    if (!correct) {
      actions.addMistake({
        id: `classics:${task.classicId}:d${task.index}`,
        module: 'classics',
        qtype: '默写',
        sourceId: task.classicId,
        stem: task.q,
        answer: task.a,
        explain: `出自《${task.title}》（${task.author}）`,
      });
    }
  }

  function nextTask() {
    if (!session) return;
    const current = session.tasks[session.pos];
    const next = session.tasks[session.pos + 1];
    // 本篇最后一句结算：全对进盒（隔 1/3/7/21 天），有错回盒 1 当天再复习。
    if (!next || next.classicId !== current.classicId) {
      const piece = session.results.filter((item) => item.classicId === current.classicId);
      const allRight = piece.length > 0 && piece.every((item) => item.correct);
      actions.gradeClassic(current.classicId, allRight ? 'good' : 'again');
    }
    setSession((prev) => ({ ...prev, pos: prev.pos + 1 }));
    setAnswer('');
    setJudged(null);
  }

  function exitSession() {
    setSession(null);
    setAnswer('');
    setJudged(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openClassic(id) {
    setClassicId(id);
  }

  function dictateClassic(id) {
    setTextId(null);
    setClassicId(null);
    setTab('dictation');
    setSession(null);
    startDictation(`classic:${id}`);
  }

  function switchTab(next) {
    setTab(next);
    setEmptyNotice('');
  }

  // —— 古诗文详情 ——
  if (classic) {
    return (
      <ClassicDetail
        classic={classic}
        progress={data.classicProgress[classic.id]}
        onBack={() => setClassicId(null)}
        onDictate={() => dictateClassic(classic.id)}
      />
    );
  }

  // —— 课文详情 ——
  if (text) {
    return (
      <TextDetail
        text={text}
        revealed={revealedQ}
        judged={judgedQ}
        onBack={() => { setTextId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
        onToggle={toggleReveal}
        onJudge={judgeTextQuestion}
      />
    );
  }

  // —— 默写进行中 / 结果 ——
  if (session) {
    const finished = session.pos >= session.tasks.length;
    const rightCount = session.results.filter((item) => item.correct).length;
    const wrongRows = session.results.filter((item) => !item.correct);
    const pieceStarts = [];
    session.tasks.forEach((task, index) => {
      if (index === 0 || task.classicId !== session.tasks[index - 1].classicId) pieceStarts.push(index);
    });
    const totalPieces = pieceStarts.length;

    if (!finished) {
      const task = session.tasks[session.pos];
      const pieceNo = pieceStarts.filter((start) => start <= session.pos).length;
      return (
        <div className="screen learn-screen">
          <div className="learn-session-top">
            <button type="button" className="text-button" onClick={exitSession}>
              <Icon name="left" size={16} /> 退出默写
            </button>
            <span className="muted tiny">{session.pos + 1} / {session.tasks.length} 句</span>
          </div>
          <ProgressBar value={session.pos / session.tasks.length} label="默写进度" />

          <div className="learn-dict-card">
            <div className="learn-dict-piece">
              <div>
                <p className="eyebrow">第 {pieceNo} / {totalPieces} 篇</p>
                <h2>《{task.title}》</h2>
                <p className="learn-dict-author">{task.author}</p>
              </div>
              <LevelBadge tone={task.kind === 'comprehension' ? 'violet' : 'blue'}>
                {task.kind === 'comprehension' ? '理解性默写' : '直接默写'}
              </LevelBadge>
            </div>
            <p className="learn-dict-q"><BlankText text={task.q} /></p>
            <textarea
              className={`learn-dict-input ${judged ? (judged.correct ? 'correct' : 'wrong') : ''}`}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  if (judged) nextTask();
                  else checkDictation();
                }
              }}
              placeholder="按原句默写，标点可不拘"
              aria-label={`默写《${task.title}》${task.kind === 'comprehension' ? '理解性' : ''}句子`}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
              disabled={Boolean(judged)}
              rows={2}
            />

            {!judged ? (
              <button
                type="button"
                className="primary-button wide-button learn-check-button"
                onClick={checkDictation}
                disabled={!answer.trim()}
              >
                检查答案
              </button>
            ) : (
              <div className={`learn-dict-feedback ${judged.correct ? 'ok' : 'bad'}`}>
                <div className="learn-feedback-head">
                  <span>{judged.correct ? '答对了' : '再记一遍'}</span>
                  <Icon name={judged.correct ? 'check' : 'close'} size={16} />
                </div>
                {!judged.correct && (
                  <>
                    <p className="learn-feedback-given">你写的：{judged.given}</p>
                    <p className="learn-feedback-answer">{task.a}</p>
                    <p className="learn-feedback-note">错句已入错题本；本篇按表现重排 1/3/7/21 天复习。</p>
                  </>
                )}
                {judged.correct && <p className="learn-feedback-note">本篇全部答完后统一结算复习盒。</p>}
                <button type="button" className="primary-button wide-button" onClick={nextTask}>
                  {session.pos + 1 >= session.tasks.length ? '查看结果' : '下一句'} <Icon name="arrow" size={16} />
                </button>
              </div>
            )}
          </div>
        </div>
      );
    }

    // 完成页：结算 + 复习安排 + 错句回顾
    const plan = [...new Set(session.tasks.map((task) => task.classicId))].map((id) => {
      const item = classics.find((entry) => entry.id === id);
      const progress = data.classicProgress[id];
      const box = progress ? progress.box : 0;
      const due = progress ? progress.due : today;
      return {
        id,
        title: item ? item.title : id,
        box,
        due,
        interval: REVIEW_INTERVALS[box] || 0,
      };
    });

    return (
      <div className="screen learn-screen">
        <div className="learn-summary">
          <div className="learn-summary-badge"><Icon name="trophy" size={32} /></div>
          <p className="eyebrow">DICTATION DONE</p>
          <h2 className="learn-summary-title">默写完成</h2>
          <p className="learn-summary-sub">
            {rightCount} / {session.results.length} 句答对
            {wrongRows.length ? '，错句已入错题本。' : '，全对，复习盒稳步前进。'}
          </p>
          <div className="learn-summary-stats">
            <div><strong>{rightCount}</strong><span>答对</span></div>
            <div><strong>{wrongRows.length}</strong><span>答错</span></div>
            <div><strong>{totalPieces}</strong><span>篇目</span></div>
          </div>
        </div>

        <Card>
          <SectionTitle action={<span className="muted tiny">1 / 3 / 7 / 21 天</span>}>复习安排</SectionTitle>
          <div className="learn-plan-list">
            {plan.map((row) => (
              <div className="learn-plan-row" key={row.id}>
                <span className="learn-plan-title">《{row.title}》</span>
                <span className="learn-plan-meta">
                  {row.box > 0 ? (
                    <>
                      <LevelBadge tone={row.box >= MAX_BOX ? 'green' : 'amber'}>盒 {row.box} / {MAX_BOX}</LevelBadge>
                      <span>
                        {row.due === today ? '今天再复习' : `${formatDay(row.due)}复习`}
                        {row.interval ? ` · 隔 ${row.interval} 天` : ''}
                      </span>
                    </>
                  ) : (
                    <span className="muted tiny">本篇未结算（中途退出）</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </Card>

        {wrongRows.length > 0 && (
          <div className="learn-results">
            <SectionTitle>错句回顾</SectionTitle>
            <div className="learn-result-list">
              {wrongRows.map((row, index) => (
                <div className="learn-result-row" key={`${row.classicId}-${row.index}-${index}`}>
                  <span className="learn-result-icon bad"><Icon name="close" size={13} /></span>
                  <div>
                    <p className="learn-result-q">{row.q}</p>
                    <p className="learn-result-a">{row.a}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="learn-summary-actions">
          <button type="button" className="primary-button" onClick={() => startDictation()}>
            再练一组 <Icon name="arrow" size={16} />
          </button>
          <button type="button" className="secondary-button" onClick={exitSession}>返回设置</button>
          <button
            type="button"
            className="ghost-button"
            onClick={() => { setSession(null); setTab('classics'); }}
          >
            去读古诗文
          </button>
        </div>
      </div>
    );
  }

  // —— 主视图：三分区 ——
  return (
    <div className="screen learn-screen">
      <ScreenHeader
        eyebrow="STUDY"
        title="学习"
        sub="课文精讲 · 古诗文对照诵读 · 默写间隔复习"
        right={<span className="learn-head-count">{textbooks.length + classics.length}<small> 篇</small></span>}
      />

      <Segmented
        ariaLabel="切换学习分区"
        value={tab}
        onChange={switchTab}
        options={[
          { value: 'texts', label: '课文', count: textbooks.length },
          { value: 'classics', label: '古诗文', count: classics.length },
          { value: 'dictation', label: '默写', count: dictCounts.due },
        ]}
      />

      {tab === 'texts' && (
        textbooks.length === 0 ? (
          <EmptyState icon="book" title="课文库还没有内容">
            课文精讲内容合并后，会按学段册别出现在这里。
          </EmptyState>
        ) : (
          <div className="learn-texts-view">
            <div className="learn-filter">
              <div className="chip-row">
                {STAGES.map((item) => (
                  <Chip key={item} active={stage === item} onClick={() => { setStage(item); setGrade('全部'); }}>
                    {item}
                  </Chip>
                ))}
              </div>
              <div className="chip-row">
                <Chip active={grade === '全部'} onClick={() => setGrade('全部')}>全部册别</Chip>
                {gradeOptions(stage).map((item) => (
                  <Chip key={item} active={grade === item} onClick={() => setGrade(item)}>{item}</Chip>
                ))}
              </div>
            </div>

            {gradeTexts.length === 0 ? (
              <EmptyState icon="search" title="这个范围暂无课文">换一个学段或册别看看。</EmptyState>
            ) : (
              <>
                <p className="learn-count">
                  共 {gradeTexts.length} 课
                  {renderedTexts < gradeTexts.length ? `，已显示 ${renderedTexts} 课` : ''}
                </p>
                {visibleUnits.map((group) => (
                  <section className="learn-unit" key={group.unit}>
                    <div className="learn-unit-head">
                      <Icon name="layers" size={15} />
                      <h3>{unitLabel(group.unit)}</h3>
                      <span className="learn-unit-count">{group.items.length} 课</span>
                    </div>
                    <div className="learn-text-list">
                      {group.items.map((item) => (
                        <button type="button" className="list-item" key={item.id} onClick={() => setTextId(item.id)}>
                          <span className="list-main">
                            <span className="list-title">{item.title}</span>
                            <span className="list-sub">{item.author} · {item.genre}</span>
                          </span>
                          <span className="list-side"><Icon name="right" size={16} /></span>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
                {renderedTexts < gradeTexts.length && (
                  <button
                    type="button"
                    className="secondary-button wide-button learn-more"
                    onClick={() => setTextShown((n) => n + LIST_PAGE)}
                  >
                    加载更多（还剩 {gradeTexts.length - renderedTexts} 课）
                  </button>
                )}
              </>
            )}
          </div>
        )
      )}

      {tab === 'classics' && (
        classics.length === 0 ? (
          <EmptyState icon="scroll" title="古诗文库还没有内容">
            篇目合并后，可在这里对照诵读并进入默写训练。
          </EmptyState>
        ) : (
          <div className="learn-classics-view">
            <div className="learn-filter">
              <div className="chip-row">
                {STAGES.map((item) => (
                  <Chip key={item} active={stage === item} onClick={() => setStage(item)}>{item}</Chip>
                ))}
              </div>
              <div className="chip-row">
                {GENRES.map((item) => (
                  <Chip key={item} active={genre === item} onClick={() => setGenre(item)}>
                    {item === '全部' ? '全部体裁' : item}
                  </Chip>
                ))}
              </div>
            </div>

            {filteredClassics.length === 0 ? (
              <EmptyState icon="search" title="这个范围暂无篇目">换一个学段或体裁看看。</EmptyState>
            ) : (
              <>
                <p className="learn-count">
                  共 {filteredClassics.length} 篇
                  {visibleClassics.length < filteredClassics.length ? `，已显示 ${visibleClassics.length} 篇` : ''}
                </p>
                <div className="learn-classic-list">
                  {visibleClassics.map((item) => {
                    const progress = data.classicProgress[item.id];
                    const status = classicStatus(progress, today);
                    const dictTotal = (item.dictation || []).length;
                    return (
                      <button type="button" className="list-item" key={item.id} onClick={() => openClassic(item.id)}>
                        <span className="list-main">
                          <span className="learn-classic-top">
                            <strong className="list-title">{item.title}</strong>
                            <span className="learn-genre-tag">{item.genre}</span>
                          </span>
                          <span className="list-sub">{item.author} · {item.dynasty} · {item.grade} · 默写 {dictTotal} 句</span>
                          <span className="learn-classic-foot">
                            <LevelBadge tone={status.tone}>{status.label}</LevelBadge>
                            {progress ? <BoxDots box={progress.box} /> : <span className="learn-classic-hint">未进复习计划</span>}
                          </span>
                        </span>
                        <span className="list-side"><Icon name="right" size={16} /></span>
                      </button>
                    );
                  })}
                </div>
                {visibleClassics.length < filteredClassics.length && (
                  <button
                    type="button"
                    className="secondary-button wide-button learn-more"
                    onClick={() => setClassicShown((n) => n + LIST_PAGE)}
                  >
                    加载更多（还剩 {filteredClassics.length - visibleClassics.length} 篇）
                  </button>
                )}
              </>
            )}
          </div>
        )
      )}

      {tab === 'dictation' && (
        classics.length === 0 ? (
          <EmptyState icon="headphones" title="还没有可默写的篇目">
            古诗文内容合并后即可开始逐句默写训练。
          </EmptyState>
        ) : (
          <div className="learn-dict-setup">
            <Card className="learn-dict-block">
              <div className="learn-dict-hero">
                <span className="learn-dict-hero-icon"><Icon name="headphones" size={24} /></span>
                <div className="learn-dict-hero-copy">
                  <h2>默写训练</h2>
                  <p>逐句作答、即时判定；错句自动入错题本，按 1 / 3 / 7 / 21 天间隔复习。</p>
                </div>
              </div>

              <div className="learn-dict-stats">
                <div><strong>{dictCounts.due}</strong><span>今日到期</span></div>
                <div><strong>{dictCounts.fresh}</strong><span>未背</span></div>
                <div><strong>{dictCounts.learning}</strong><span>学习中</span></div>
                <div><strong>{dictCounts.mastered}</strong><span>已掌握</span></div>
              </div>

              <p className="learn-dict-label">题型</p>
              <div className="chip-row">
                {DICT_MODES.map((item) => (
                  <Chip key={item.value} active={dictMode === item.value} onClick={() => { setDictMode(item.value); setEmptyNotice(''); }}>
                    {item.label}
                  </Chip>
                ))}
              </div>

              <p className="learn-dict-label">篇目范围</p>
              <div className="chip-row">
                {dictScope.startsWith('classic:') && (
                  <Chip active onClick={() => {}}>
                    {(() => {
                      const one = classics.find((item) => item.id === dictScope.slice(8));
                      return one ? `单篇 · 《${one.title}》` : '单篇';
                    })()}
                  </Chip>
                )}
                {DICT_SCOPES.map((item) => (
                  <Chip key={item.value} active={dictScope === item.value} onClick={() => { setDictScope(item.value); setEmptyNotice(''); }}>
                    {item.label}
                  </Chip>
                ))}
              </div>

              <p className="learn-dict-label">本次篇数</p>
              <div className="chip-row">
                {DICT_COUNTS.map((count) => (
                  <Chip key={count} active={dictCount === count} onClick={() => setDictCount(count)}>{count} 篇</Chip>
                ))}
              </div>

              {emptyNotice && <p className="learn-dict-error">{emptyNotice}</p>}

              <button type="button" className="primary-button wide-button learn-start-button" onClick={() => startDictation()}>
                开始默写 <Icon name="arrow" size={17} />
              </button>
              <p className="form-note">答对进盒：隔 1 → 3 → 7 → 21 天再复习；答错回盒 1，句子进错题本。</p>
            </Card>

            {queuePreview.length > 0 && (
              <Card>
                <SectionTitle action={<span className="muted tiny">推荐顺序</span>}>接下来背什么</SectionTitle>
                <div className="learn-queue-list">
                  {queuePreview.map((item) => {
                    const progress = data.classicProgress[item.id];
                    const status = classicStatus(progress, today);
                    return (
                      <button type="button" className="learn-queue-row" key={item.id} onClick={() => openClassic(item.id)}>
                        <span className="learn-queue-title">《{item.title}》</span>
                        <span className="learn-queue-meta">
                          <LevelBadge tone={status.tone}>{status.label}</LevelBadge>
                          <span className="muted tiny">{progress ? formatDay(progress.due) : '未背，从这里开始'}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Card>
            )}
          </div>
        )
      )}
    </div>
  );
}
