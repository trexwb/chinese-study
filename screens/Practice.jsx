import { useEffect, useMemo, useState } from 'react';
import { basics } from '../data/basics.js';
import { readings } from '../data/reading.js';
import { books } from '../data/books.js';
import { shuffle } from '../utils.js';
import { Chip, EmptyState, Icon, LevelBadge, ScreenHeader, SectionTitle, Segmented } from '../ui.jsx';

/* ============================================================
   训练页 · 专项训练
   - 四个分组：基础知识（8 种题型）/ 现代文阅读（6 种文体，整篇逐题）/
     文言文阅读 / 名著闯关（选择题关卡 + 简答自测）
   - 逐题作答即时判定、解析展开收起、答错自动写入错题本
   - 按学段与题型筛选；作答进度记忆见下方 progressStore 说明
   - XP 口径（docs/schema.md A8）：基础题答对 +3 / 答错 +1（practice），
     语篇逐题自测 +3（reading），名著答对 +2 / 答错 +1（reading）
   ============================================================ */

const BASIC_TYPES = ['字音', '字形', '词语成语', '病句', '标点', '修辞', '语言运用', '文化常识'];
const MODERN_KINDS = ['记叙文', '散文', '小说', '议论文', '说明文', '非连续性文本'];
const BASIC_STAGES = ['全部', '中考', '高考', '通用'];
const READING_STAGES = ['全部', '中考', '高考'];
const BOOK_STAGES = ['全部', '初中', '高中'];
const SESSION_LENGTHS = [5, 10, 20, 0]; // 0 = 全部题目
const LIST_PAGE = 15;                   // 基础题浏览分页
const CARD_PAGE = 8;                    // 语篇 / 书单分页
const LETTERS = 'ABCDEFGH';

const TYPE_TONES = {
  字音: 'blue', 字形: 'amber', 词语成语: 'violet', 病句: 'red',
  标点: 'teal', 修辞: 'green', 语言运用: 'blue', 文化常识: 'amber',
};
const KIND_TONES = {
  记叙文: 'red', 散文: 'violet', 小说: 'blue',
  议论文: 'amber', 说明文: 'teal', 非连续性文本: 'green', 文言文: 'red',
};
const STAGE_TONES = { 中考: 'teal', 高考: 'blue', 通用: 'green', 初中: 'teal', 高中: 'blue' };

// 全局学段（初中/高中）到基础题学段（中考/高考）的映射；「全部」保持原样。
const STAGE_ALIAS = { 初中: '中考', 高中: '高考' };

const letterOf = (index) => LETTERS[index] || String(index + 1);

// 把「字母答案 + 选项」渲染成可读的答案文本，如「B．处心积虑地整理错题」。
function optionAnswerText(answer, options) {
  const index = typeof answer === 'string' ? answer.charCodeAt(0) - 65 : -1;
  if (Array.isArray(options) && index >= 0 && index < options.length) {
    return `${answer}．${options[index]}`;
  }
  return typeof answer === 'string' ? answer : '';
}

const hasOptions = (item) => Array.isArray(item.options) && item.options.length >= 2;

// —— 作答进度记忆（会话级）——
// 应用层契约（docs/schema.md A1/A7）规定页面不得直接读写 localStorage，
// useStudy 也没有训练进度槽位；这里用模块级 Map 记住进行中的一轮训练、
// 一篇自测与一次闯关：App 内切走再切回、tab 来回切换都不丢；
// 需要跨刷新长期保留的错题由 addMistake 写入错题本（随 useStudy 持久化）。
const progressStore = new Map();
const loadProgress = (key) => progressStore.get(key) || null;
const saveProgress = (key, value) => { progressStore.set(key, value); };
const clearProgress = (key) => { progressStore.delete(key); };

// intent.qtype → 分组定位（docs/schema.md A7：Practice 接 { qtype? }）。
function segmentForIntent(qtype) {
  if (!qtype) return null;
  if (BASIC_TYPES.includes(qtype) || qtype === '基础知识') return 'basics';
  if (qtype === '文言文' || qtype === '文言文阅读') return 'wenyan';
  if (qtype === '名著' || qtype === '名著闯关') return 'books';
  if (MODERN_KINDS.includes(qtype) || qtype === '现代文' || qtype === '现代文阅读') return 'modern';
  return null;
}

/* ---------- 通用小部件 ---------- */

// 解析展开 / 收起（判分后默认展开，点标题切换）。
function ExplainToggle({ text, open, onToggle }) {
  if (!text) return null;
  return (
    <div className="practice-explain">
      <button type="button" className="practice-explain-toggle" onClick={onToggle} aria-expanded={open}>
        <Icon name={open ? 'up' : 'down'} size={14} />
        {open ? '收起解析' : '展开解析'}
      </button>
      {open && <p className="practice-explain-text">{text}</p>}
    </div>
  );
}

/* ---------- 基础知识 ---------- */

function BasicSessionCard({ item, index, total, current, onPick, onReveal, onInput, onJudge, onToggleExplain, onNext, onExit }) {
  const options = hasOptions(item);
  return (
    <div className="practice-session">
      <div className="practice-session-top">
        <button type="button" className="text-button" onClick={onExit}>
          <Icon name="left" size={16} /> 退出本轮
        </button>
        <span className="muted tiny">{index + 1} / {total}</span>
      </div>
      <div className="practice-session-track"><span style={{ width: `${(index / total) * 100}%` }} /></div>

      <div className="practice-question-card">
        <div className="practice-question-tags">
          <LevelBadge tone={TYPE_TONES[item.type] || 'blue'}>{item.type}</LevelBadge>
          {item.stage && <LevelBadge tone={STAGE_TONES[item.stage] || 'green'}>{item.stage}</LevelBadge>}
        </div>
        <p className="practice-question-stem">{item.question}</p>

        {options && (
          <div className="practice-options">
            {item.options.map((option, optionIndex) => {
              const letter = letterOf(optionIndex);
              let state = '';
              if (current.judged) {
                if (letter === item.answer) state = 'correct';
                else if (letter === current.picked) state = 'wrong';
                else state = 'dim';
              }
              return (
                <button
                  key={letter}
                  type="button"
                  className={`practice-option ${state}`}
                  disabled={current.judged}
                  onClick={() => onPick(letter)}
                >
                  <span className="practice-option-letter">{letter}</span>
                  <span>{option}</span>
                </button>
              );
            })}
          </div>
        )}

        {!options && !current.judged && !current.revealed && (
          <div className="practice-subjective">
            <textarea
              className="practice-selftest-input"
              value={current.input}
              onChange={(event) => onInput(event.target.value)}
              placeholder="先写下你的答案（也可以直接对照参考答案）"
              rows={3}
              aria-label="作答区"
            />
            <button type="button" className="secondary-button wide-button" onClick={onReveal}>
              <Icon name="eye" size={17} /> 对照参考答案
            </button>
          </div>
        )}

        {!options && current.revealed && !current.judged && (
          <div className="practice-selfjudge">
            <div className="practice-answer-line">
              <strong>参考答案</strong>
              <p>{typeof item.answer === 'string' ? item.answer : String(item.answer)}</p>
            </div>
            <p>对照参考答案，给自己判个分。</p>
            <div className="practice-selfjudge-row">
              <button type="button" className="practice-judge-btn ok" onClick={() => onJudge(true)}>我答对了</button>
              <button type="button" className="practice-judge-btn bad" onClick={() => onJudge(false)}>我答错了</button>
            </div>
          </div>
        )}

        {current.judged && (
          <div className="practice-feedback">
            <div className="practice-verdict-row">
              <span className={`practice-verdict ${current.correct ? 'ok' : 'bad'}`}>
                <Icon name={current.correct ? 'check' : 'close'} size={15} />
                {current.correct ? '答对了' : '答错了'}
                <em>{current.correct ? '+3 XP' : '+1 XP'}</em>
              </span>
            </div>
            {!options && (
              <div className="practice-answer-line">
                <strong>参考答案</strong>
                <p>{typeof item.answer === 'string' ? item.answer : String(item.answer)}</p>
              </div>
            )}
            <ExplainToggle text={item.explain} open={current.showExplain} onToggle={onToggleExplain} />
            <button type="button" className="primary-button wide-button" onClick={onNext}>
              {index + 1 >= total ? '查看结果' : '下一题'} <Icon name="arrow" size={17} />
            </button>
          </div>
        )}
      </div>

      <p className="practice-progress-note">
        <Icon name="bookmark" size={13} /> 答错的题会自动进入错题本，本轮进度会自动记住，切走再回来不丢。
      </p>
    </div>
  );
}

function BasicSummary({ results, onRestart, onExit }) {
  const right = results.filter((entry) => entry.correct).length;
  const wrongs = results.filter((entry) => !entry.correct);
  const xp = results.reduce((sum, entry) => sum + (entry.correct ? 3 : 1), 0);
  return (
    <div className="practice-summary">
      <div className="practice-summary-badge"><Icon name="trophy" size={34} /></div>
      <p className="eyebrow">SESSION COMPLETE</p>
      <h2>这一轮练完了</h2>
      <p className="practice-summary-sub">
        答对 {right} / {results.length} 题{wrongs.length ? '，做错的都进了错题本。' : '，全对，非常稳。'}
      </p>
      <div className="practice-summary-stats">
        <div><strong>{right}</strong><span>答对</span></div>
        <div><strong>{wrongs.length}</strong><span>答错</span></div>
        <div><strong>+{xp}</strong><span>XP</span></div>
      </div>
      {wrongs.length > 0 && (
        <div className="practice-review-list">
          {wrongs.map((entry) => (
            <div className="practice-review-row" key={entry.item.id}>
              <span className="practice-review-icon"><Icon name="close" size={13} /></span>
              <div>
                <strong>{entry.item.question}</strong>
                <small>{entry.item.type} · 正确答案：{hasOptions(entry.item)
                  ? optionAnswerText(entry.item.answer, entry.item.options)
                  : entry.item.answer}</small>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="practice-summary-actions">
        <button type="button" className="primary-button" onClick={onRestart}>再练一组 <Icon name="arrow" size={17} /></button>
        <button type="button" className="secondary-button" onClick={onExit}>返回设置</button>
      </div>
    </div>
  );
}

// 题目浏览行：点开看选项 / 参考答案与解析；「错过」标记来自错题本（持久记忆）。
function BasicBrowseRow({ item, missed }) {
  const [open, setOpen] = useState(false);
  const options = hasOptions(item);
  return (
    <div className={`practice-browse-item ${open ? 'open' : ''}`}>
      <button type="button" className="practice-browse-row" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="practice-browse-main">
          <span className="practice-browse-tags">
            <LevelBadge tone={TYPE_TONES[item.type] || 'blue'}>{item.type}</LevelBadge>
            {item.stage && <LevelBadge tone={STAGE_TONES[item.stage] || 'green'}>{item.stage}</LevelBadge>}
            {missed && <span className="practice-missed">错过</span>}
          </span>
          <span className="practice-browse-q">{item.question}</span>
        </span>
        <Icon name={open ? 'up' : 'down'} size={16} />
      </button>
      {open && (
        <div className="practice-browse-expand">
          {options && (
            <div className="practice-options static">
              {item.options.map((option, optionIndex) => (
                <div
                  key={letterOf(optionIndex)}
                  className={`practice-option ${letterOf(optionIndex) === item.answer ? 'is-answer' : ''}`}
                >
                  <span className="practice-option-letter">{letterOf(optionIndex)}</span>
                  <span>{option}</span>
                </div>
              ))}
            </div>
          )}
          {!options && (
            <div className="practice-answer-line">
              <strong>参考答案</strong>
              <p>{typeof item.answer === 'string' ? item.answer : String(item.answer)}</p>
            </div>
          )}
          {item.explain && (
            <div className="practice-explain-block">
              <strong>解析</strong>
              <p>{item.explain}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- 语篇自测（现代文 / 文言文共用） ---------- */

function PassageCard({ item, done, onOpen }) {
  return (
    <button type="button" className="practice-passage-card" onClick={onOpen}>
      <span className="practice-passage-main">
        <span className="practice-passage-tags">
          <LevelBadge tone={KIND_TONES[item.kind] || 'blue'}>{item.kind}</LevelBadge>
          <LevelBadge tone={STAGE_TONES[item.stage] || 'teal'}>{item.stage}</LevelBadge>
        </span>
        <span className="practice-passage-title">{item.title}</span>
        <span className="practice-passage-sub">{item.questions.length} 题 · {item.source}</span>
      </span>
      <span className="practice-passage-side">
        {done > 0 && <span className="practice-done-pill">{done}/{item.questions.length}</span>}
        <Icon name="right" size={16} />
      </span>
    </button>
  );
}

// 逐题自测卡：主观题先写答案 → 对照参考答案 → 自评判分；judged 后可重做。
function SelfTestCard({ no, skill, question, answer, explain, state, xpRight, xpWrong, onJudge, onRedo }) {
  const judged = Boolean(state && state.judged);
  const [text, setText] = useState('');
  const [revealed, setRevealed] = useState(judged);
  const [showExplain, setShowExplain] = useState(judged);
  return (
    <div className={`practice-selftest ${judged ? (state.ok ? 'done-ok' : 'done-bad') : ''}`}>
      <div className="practice-selftest-head">
        <span className="practice-selftest-no">{no}</span>
        {skill && <LevelBadge tone="blue">{skill}</LevelBadge>}
        {judged && (
          <span className={`practice-selftest-status ${state.ok ? 'ok' : 'bad'}`}>
            <Icon name={state.ok ? 'check' : 'close'} size={13} />
            {state.ok ? '自测通过' : '自测未过'}
          </span>
        )}
      </div>
      <p className="practice-selftest-q">{question}</p>

      {!judged && (
        <textarea
          className="practice-selftest-input"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="先写下你的答案（可选）"
          rows={2}
          aria-label="作答区"
        />
      )}

      {!judged && !revealed && (
        <button type="button" className="secondary-button wide-button" onClick={() => setRevealed(true)}>
          <Icon name="eye" size={16} /> 对照参考答案
        </button>
      )}

      {revealed && (
        <div className="practice-answer-line">
          <strong>参考答案</strong>
          <p>{answer}</p>
        </div>
      )}

      {!judged && revealed && (
        <div className="practice-selfjudge">
          <p>对照参考答案，给自己判个分。</p>
          <div className="practice-selfjudge-row">
            <button type="button" className="practice-judge-btn ok" onClick={() => onJudge(true)}>我答对了</button>
            <button type="button" className="practice-judge-btn bad" onClick={() => onJudge(false)}>我答错了</button>
          </div>
        </div>
      )}

      {judged && (
        <div className="practice-verdict-row">
          <span className={`practice-verdict ${state.ok ? 'ok' : 'bad'}`}>
            <Icon name={state.ok ? 'check' : 'close'} size={15} />
            {state.ok ? '答对了' : '答错了'}
            <em>{`+${state.ok ? xpRight : xpWrong} XP`}</em>
          </span>
          {onRedo && (
            <button type="button" className="text-button" onClick={onRedo}>
              <Icon name="rotate" size={14} /> 重做本题
            </button>
          )}
        </div>
      )}

      {explain && revealed && (
        <ExplainToggle text={explain} open={showExplain} onToggle={() => setShowExplain(!showExplain)} />
      )}
    </div>
  );
}

/* ---------- 名著闯关 ---------- */

function BookCard({ item, passed, total, faqDone, onOpen }) {
  return (
    <button type="button" className="practice-book-card" onClick={onOpen}>
      <span className="practice-book-main">
        <span className="practice-book-title-row">
          <span className="practice-book-title">{item.title}</span>
          <LevelBadge tone={STAGE_TONES[item.stage] || 'teal'}>{item.stage}</LevelBadge>
        </span>
        <span className="practice-book-author">{item.author}</span>
        <span className="practice-book-tagline">{item.tagline}</span>
        {total > 0 && (
          <span className="practice-book-bar" aria-hidden="true">
            <span style={{ width: `${total ? Math.round((passed / total) * 100) : 0}%` }} />
          </span>
        )}
        <span className="practice-book-meta">
          {total > 0 ? `闯关 ${passed}/${total} · 简答自测 ${faqDone}` : '暂无闯关题'}
        </span>
      </span>
      <Icon name="right" size={16} />
    </button>
  );
}

function BookAbout({ book }) {
  const [open, setOpen] = useState(false);
  const quotes = Array.isArray(book.quotes) ? book.quotes : [];
  const examPoints = Array.isArray(book.examPoints) ? book.examPoints : [];
  if (quotes.length === 0 && examPoints.length === 0) return null;
  return (
    <div className="practice-about">
      <button type="button" className="practice-explain-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icon name={open ? 'up' : 'down'} size={14} />
        {open ? '收起名句与考点' : '名句与考点'}
      </button>
      {open && (
        <div className="practice-about-body">
          {quotes.length > 0 && (
            <div className="practice-about-block">
              <strong>精选名句</strong>
              {quotes.map((quote) => <p key={quote}>{quote}</p>)}
            </div>
          )}
          {examPoints.length > 0 && (
            <div className="practice-about-block">
              <strong>常考考点</strong>
              {examPoints.map((point) => <p key={point}>{point}</p>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LevelPassedRow({ index, quiz, state }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="practice-level-row">
      <button type="button" className="practice-level-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={`practice-level-badge ${state === 'passed' ? 'ok' : 'skip'}`}>
          <Icon name={state === 'passed' ? 'check' : 'arrow'} size={13} />
          {state === 'passed' ? '已过关' : '已跳过'}
        </span>
        <span className="practice-level-no">第 {index + 1} 关</span>
        <span className="practice-level-q">{quiz.q}</span>
        <Icon name={open ? 'up' : 'down'} size={15} />
      </button>
      {open && (
        <div className="practice-level-expand">
          <div className="practice-options static">
            {quiz.options.map((option, optionIndex) => (
              <div
                key={letterOf(optionIndex)}
                className={`practice-option ${letterOf(optionIndex) === quiz.answer ? 'is-answer' : ''}`}
              >
                <span className="practice-option-letter">{letterOf(optionIndex)}</span>
                <span>{option}</span>
              </div>
            ))}
          </div>
          {quiz.explain && <p className="practice-explain-text">{quiz.explain}</p>}
        </div>
      )}
    </div>
  );
}

function LevelLockedRow({ index }) {
  return (
    <div className="practice-level-row locked">
      <span className="practice-level-badge lock"><Icon name="hide" size={13} /> 未解锁</span>
      <span className="practice-level-no">第 {index + 1} 关</span>
      <span className="practice-level-q">通过上一关后解锁</span>
    </div>
  );
}

function LevelCurrentCard({ index, total, quiz, onJudge, onPass, onSkip }) {
  const [picked, setPicked] = useState(null);
  const [judged, setJudged] = useState(false);
  const [correct, setCorrect] = useState(false);
  const [showExplain, setShowExplain] = useState(false);

  function pick(letter) {
    if (judged) return;
    const right = letter === quiz.answer;
    setPicked(letter);
    setJudged(true);
    setCorrect(right);
    setShowExplain(true);
    onJudge(right);
  }

  function retry() {
    setPicked(null);
    setJudged(false);
    setCorrect(false);
    setShowExplain(false);
  }

  return (
    <div className="practice-level-current">
      <div className="practice-session-top">
        <span className="practice-level-kicker">当前关卡</span>
        <span className="muted tiny">{index + 1} / {total}</span>
      </div>
      <div className="practice-session-track"><span style={{ width: `${(index / total) * 100}%` }} /></div>

      <div className="practice-question-card">
        <p className="practice-question-stem">{quiz.q}</p>
        <div className="practice-options">
          {quiz.options.map((option, optionIndex) => {
            const letter = letterOf(optionIndex);
            let state = '';
            if (judged) {
              if (letter === quiz.answer) state = 'correct';
              else if (letter === picked) state = 'wrong';
              else state = 'dim';
            }
            return (
              <button
                key={letter}
                type="button"
                className={`practice-option ${state}`}
                disabled={judged}
                onClick={() => pick(letter)}
              >
                <span className="practice-option-letter">{letter}</span>
                <span>{option}</span>
              </button>
            );
          })}
        </div>

        {judged && (
          <div className="practice-feedback">
            <div className="practice-verdict-row">
              <span className={`practice-verdict ${correct ? 'ok' : 'bad'}`}>
                <Icon name={correct ? 'check' : 'close'} size={15} />
                {correct ? '过关！' : '差一点'}
                <em>{correct ? '+2 XP' : '+1 XP'}</em>
              </span>
            </div>
            <ExplainToggle text={quiz.explain} open={showExplain} onToggle={() => setShowExplain(!showExplain)} />
            {correct ? (
              <button type="button" className="primary-button wide-button" onClick={onPass}>
                {index + 1 >= total ? '完成闯关' : '进入下一关'} <Icon name="arrow" size={17} />
              </button>
            ) : (
              <div className="practice-level-actions">
                <button type="button" className="secondary-button" onClick={retry}>再试一次</button>
                <button type="button" className="ghost-button" onClick={onSkip}>跳过本关</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- 页面主体 ---------- */

export default function Practice({ data, actions, intent }) {
  const [segment, setSegment] = useState(() => segmentForIntent(intent?.qtype) || 'basics');

  // —— 基础知识 ——
  const [basicType, setBasicType] = useState(() => (BASIC_TYPES.includes(intent?.qtype) ? intent.qtype : '全部'));
  const [basicStage, setBasicStage] = useState(() => STAGE_ALIAS[data.settings.stage] || '全部');
  const [basicLen, setBasicLen] = useState(10);
  const [basicShown, setBasicShown] = useState(LIST_PAGE);
  const [basicSession, setBasicSession] = useState(() => loadProgress('basics'));

  // —— 语篇（现代文 / 文言文）——
  const [modernKind, setModernKind] = useState(() => (MODERN_KINDS.includes(intent?.qtype) ? intent.qtype : '全部'));
  const [readingStage, setReadingStage] = useState(() => STAGE_ALIAS[data.settings.stage] || '全部');
  const [readingShown, setReadingShown] = useState(CARD_PAGE);
  const [openReadingId, setOpenReadingId] = useState(null);
  const [readingProgress, setReadingProgress] = useState({});

  // —— 名著闯关 ——
  const [bookStage, setBookStage] = useState(() => (data.settings.stage === '初中' || data.settings.stage === '高中' ? data.settings.stage : '全部'));
  const [bookShown, setBookShown] = useState(CARD_PAGE);
  const [openBookId, setOpenBookId] = useState(null);
  const [bookProgress, setBookProgress] = useState({ levels: {}, faqs: {} });

  const missedIds = useMemo(
    () => new Set((Array.isArray(data.mistakes) ? data.mistakes : []).map((mistake) => mistake.id)),
    [data.mistakes],
  );

  // intent 消费一次：定位分组（与题型筛选），nonce 保证重复触发也能感知。
  useEffect(() => {
    if (!intent) return undefined;
    const qtype = intent.qtype;
    if (qtype) {
      if (BASIC_TYPES.includes(qtype)) { setSegment('basics'); setBasicType(qtype); }
      else if (qtype === '文言文' || qtype === '文言文阅读') setSegment('wenyan');
      else if (qtype === '名著' || qtype === '名著闯关') setSegment('books');
      else if (MODERN_KINDS.includes(qtype)) { setSegment('modern'); setModernKind(qtype); }
      else if (qtype === '现代文' || qtype === '现代文阅读') setSegment('modern');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return undefined;
  }, [intent?.nonce]);

  // 基础题会话进度记忆：写回 / 清除模块级 store。
  useEffect(() => {
    if (basicSession) saveProgress('basics', basicSession);
    else clearProgress('basics');
  }, [basicSession]);

  // 打开语篇 / 书目时从进度记忆恢复。
  useEffect(() => {
    setReadingProgress(openReadingId ? (loadProgress(`reading:${openReadingId}`) || {}) : {});
  }, [openReadingId]);

  useEffect(() => {
    setBookProgress(openBookId ? (loadProgress(`books:${openBookId}`) || { levels: {}, faqs: {} }) : { levels: {}, faqs: {} });
  }, [openBookId]);

  // 筛选变化时分页归零。
  useEffect(() => { setBasicShown(LIST_PAGE); }, [basicType, basicStage]);
  useEffect(() => { setReadingShown(CARD_PAGE); }, [modernKind, readingStage, segment]);
  useEffect(() => { setBookShown(CARD_PAGE); }, [bookStage]);

  /* ----- 派生数据 ----- */

  const basicTypeCounts = useMemo(() => {
    const counts = { 全部: basics.length };
    for (const type of BASIC_TYPES) counts[type] = basics.filter((item) => item.type === type).length;
    return counts;
  }, []);

  const basicPool = useMemo(
    () => basics.filter((item) => (
      (basicType === '全部' || item.type === basicType)
      && (basicStage === '全部' || item.stage === basicStage)
    )),
    [basicType, basicStage],
  );
  const visibleBasics = basicPool.slice(0, basicShown);

  const modernPool = useMemo(() => readings.filter((item) => MODERN_KINDS.includes(item.kind)), [readings]);
  const wenyanPool = useMemo(() => readings.filter((item) => item.kind === '文言文'), [readings]);
  const modernKindCounts = useMemo(() => {
    const counts = { 全部: modernPool.length };
    for (const kind of MODERN_KINDS) counts[kind] = modernPool.filter((item) => item.kind === kind).length;
    return counts;
  }, [modernPool]);
  const readingList = (segment === 'wenyan' ? wenyanPool : modernPool)
    .filter((item) => readingStage === '全部' || item.stage === readingStage);
  const visibleReadings = readingList.slice(0, readingShown);
  const openReading = openReadingId ? readings.find((item) => item.id === openReadingId) || null : null;

  const bookList = books.filter((item) => bookStage === '全部' || item.stage === bookStage);
  const visibleBooks = bookList.slice(0, bookShown);
  const openBook = openBookId ? books.find((item) => item.id === openBookId) || null : null;
  const bookQuiz = openBook && Array.isArray(openBook.quizzes) ? openBook.quizzes : [];
  const bookFaqs = openBook && Array.isArray(openBook.faqs) ? openBook.faqs : [];
  const bookLevels = bookProgress.levels || {};
  const bookFaqState = bookProgress.faqs || {};
  const currentLevel = bookQuiz.findIndex((_, index) => !bookLevels[index]);
  const passedCount = bookQuiz.filter((_, index) => bookLevels[index] === 'passed').length;
  const faqDone = Object.keys(bookFaqState).length;

  const basicFinished = basicSession && basicSession.index >= basicSession.queue.length;
  const currentBasic = basicSession && !basicFinished ? basicSession.queue[basicSession.index] : null;
  const todayPracticed = (actions.todayData?.practice || 0) + (actions.todayData?.reading || 0);

  /* ----- 进度记忆读写（模块级 store，React 状态镜像） ----- */

  function updateReadingProgress(questionIndex, value) {
    if (!openReadingId) return;
    const key = `reading:${openReadingId}`;
    const next = { ...(loadProgress(key) || {}), [questionIndex]: value };
    saveProgress(key, next);
    setReadingProgress(next);
  }

  function clearReadingProgress(questionIndex) {
    if (!openReadingId) return;
    const key = `reading:${openReadingId}`;
    const next = { ...(loadProgress(key) || {}) };
    delete next[questionIndex];
    saveProgress(key, next);
    setReadingProgress(next);
  }

  function updateBookLevels(levelIndex, value) {
    if (!openBookId) return;
    const key = `books:${openBookId}`;
    const previous = loadProgress(key) || { levels: {}, faqs: {} };
    const next = { ...previous, levels: { ...previous.levels, [levelIndex]: value } };
    saveProgress(key, next);
    setBookProgress(next);
  }

  function updateBookFaq(faqIndex, value) {
    if (!openBookId) return;
    const key = `books:${openBookId}`;
    const previous = loadProgress(key) || { levels: {}, faqs: {} };
    const next = { ...previous, faqs: { ...previous.faqs, [faqIndex]: value } };
    saveProgress(key, next);
    setBookProgress(next);
  }

  function clearBookFaq(faqIndex) {
    if (!openBookId) return;
    const key = `books:${openBookId}`;
    const previous = loadProgress(key) || { levels: {}, faqs: {} };
    const next = { ...previous, faqs: { ...previous.faqs } };
    delete next.faqs[faqIndex];
    saveProgress(key, next);
    setBookProgress(next);
  }

  /* ----- 基础知识：训练会话 ----- */

  function startBasicSession() {
    if (basicPool.length === 0) return;
    const queue = basicLen === 0 ? [...basicPool] : shuffle(basicPool).slice(0, Math.min(basicLen, basicPool.length));
    setBasicSession({
      queue,
      index: 0,
      results: [],
      current: { picked: null, input: '', revealed: false, judged: false, correct: false, showExplain: false },
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function addBasicMistake(item) {
    actions.addMistake({
      id: `basics:${item.id}`,
      module: 'basics',
      qtype: item.type,
      sourceId: item.id,
      stem: item.question,
      answer: hasOptions(item) ? optionAnswerText(item.answer, item.options) : String(item.answer),
      explain: item.explain || '',
    });
  }

  function settleBasic(correct, extra) {
    const item = basicSession.queue[basicSession.index];
    actions.record('practice', 1, correct ? 3 : 1);
    if (!correct) addBasicMistake(item);
    setBasicSession((prev) => ({
      ...prev,
      results: [...prev.results, { item, correct, picked: extra?.picked ?? null }],
      current: { ...prev.current, judged: true, correct, showExplain: true, picked: extra?.picked ?? prev.current.picked },
    }));
  }

  function pickBasic(letter) {
    if (!currentBasic || basicSession.current.judged) return;
    settleBasic(letter === currentBasic.answer, { picked: letter });
  }

  function judgeBasic(ok) {
    if (!currentBasic || basicSession.current.judged) return;
    settleBasic(Boolean(ok));
  }

  function nextBasic() {
    setBasicSession((prev) => ({
      ...prev,
      index: prev.index + 1,
      current: { picked: null, input: '', revealed: false, judged: false, correct: false, showExplain: false },
    }));
  }

  function exitBasic() {
    setBasicSession(null);
  }

  /* ----- 语篇：逐题自测 ----- */

  function judgeReading(questionIndex, ok) {
    const reading = openReading;
    if (!reading) return;
    const question = reading.questions[questionIndex];
    actions.record('reading', 1, 3);
    updateReadingProgress(questionIndex, { ok: Boolean(ok), judged: true });
    if (!ok && question) {
      actions.addMistake({
        id: `reading:${reading.id}:q${questionIndex}`,
        module: 'reading',
        qtype: question.skill || '简答',
        sourceId: reading.id,
        stem: question.q,
        answer: question.answer,
        explain: question.explain || '',
      });
    }
  }

  function redoReading(questionIndex) {
    clearReadingProgress(questionIndex);
  }

  /* ----- 名著：闯关与简答 ----- */

  function judgeQuiz(levelIndex, ok) {
    const book = openBook;
    if (!book) return;
    const quiz = bookQuiz[levelIndex];
    actions.record('reading', 1, ok ? 2 : 1);
    if (!ok && quiz) {
      actions.addMistake({
        id: `books:${book.id}:q${levelIndex}`,
        module: 'books',
        qtype: '选择题',
        sourceId: book.id,
        stem: quiz.q,
        answer: optionAnswerText(quiz.answer, quiz.options),
        explain: quiz.explain || '',
      });
    }
  }

  function passQuiz(levelIndex) {
    updateBookLevels(levelIndex, 'passed');
  }

  function skipQuiz(levelIndex) {
    updateBookLevels(levelIndex, 'skipped');
  }

  function judgeFaq(faqIndex, ok) {
    const book = openBook;
    if (!book) return;
    const faq = bookFaqs[faqIndex];
    actions.record('reading', 1, ok ? 2 : 1);
    updateBookFaq(faqIndex, { ok: Boolean(ok), judged: true });
    if (!ok && faq) {
      actions.addMistake({
        id: `books:${book.id}:f${faqIndex}`,
        module: 'books',
        qtype: '简答',
        sourceId: book.id,
        stem: faq.q,
        answer: faq.a,
        explain: '',
      });
    }
  }

  function redoFaq(faqIndex) {
    clearBookFaq(faqIndex);
  }

  function restartBookChallenge() {
    if (!openBookId) return;
    const key = `books:${openBookId}`;
    const previous = loadProgress(key) || { levels: {}, faqs: {} };
    const next = { ...previous, levels: {} };
    saveProgress(key, next);
    setBookProgress(next);
  }

  /* ----- 渲染 ----- */

  return (
    <div className="screen practice-screen">
      <ScreenHeader
        eyebrow="PRACTICE"
        title="训练"
        sub="按题型分组专项训练 · 逐题判定 · 错题自动入本"
        right={(
          <div className="practice-header-count">
            <strong>{todayPracticed}</strong>
            <span>今日已练</span>
          </div>
        )}
      />

      <Segmented
        value={segment}
        onChange={setSegment}
        ariaLabel="切换训练分组"
        options={[
          { value: 'basics', label: '基础知识' },
          { value: 'modern', label: '现代文阅读' },
          { value: 'wenyan', label: '文言文阅读' },
          { value: 'books', label: '名著闯关' },
        ]}
      />

      {/* —— 基础知识 —— */}
      {segment === 'basics' && (
        <>
          {!basicSession && (
            <div className="practice-setup">
              <div className="practice-overview">
                <div>
                  <p className="practice-overview-eyebrow">BASIC DRILLS</p>
                  <h2>{basicPool.length > 0 ? `${basicPool.length} 道可练` : '题库待合并'}</h2>
                  <p>{basicType === '全部' ? '全部题型' : basicType} · {basicStage === '全部' ? '不限学段' : basicStage}</p>
                </div>
                <div className="practice-overview-side">
                  <strong>{basicTypeCounts[basicType] ?? 0}</strong>
                  <span>题库总量</span>
                </div>
              </div>

              <p className="practice-filter-label">题型</p>
              <div className="chip-row">
                <Chip active={basicType === '全部'} onClick={() => setBasicType('全部')}>
                  全部 {basicTypeCounts.全部 ?? 0}
                </Chip>
                {BASIC_TYPES.map((type) => (
                  <Chip key={type} active={basicType === type} onClick={() => setBasicType(type)}>
                    {type} {basicTypeCounts[type] ?? 0}
                  </Chip>
                ))}
              </div>

              <p className="practice-filter-label">学段</p>
              <div className="chip-row">
                {BASIC_STAGES.map((stage) => (
                  <Chip key={stage} active={basicStage === stage} onClick={() => setBasicStage(stage)}>{stage}</Chip>
                ))}
              </div>

              {basicPool.length === 0 ? (
                <EmptyState icon="cards" title="这个范围下还没有题">
                  换一个题型或学段试试；内容包合并后题目会自动出现。
                </EmptyState>
              ) : (
                <>
                  <p className="practice-filter-label">每次题量</p>
                  <div className="chip-row">
                    {SESSION_LENGTHS.map((length) => (
                      <Chip key={length} active={basicLen === length} onClick={() => setBasicLen(length)}>
                        {length === 0 ? '全部' : `${length} 题`}
                      </Chip>
                    ))}
                  </div>
                  <button type="button" className="primary-button wide-button" onClick={startBasicSession}>
                    开始训练 <Icon name="arrow" size={18} />
                  </button>
                </>
              )}
            </div>
          )}

          {basicSession && currentBasic && (
            <BasicSessionCard
              item={currentBasic}
              index={basicSession.index}
              total={basicSession.queue.length}
              current={basicSession.current}
              onPick={pickBasic}
              onReveal={() => setBasicSession((prev) => ({ ...prev, current: { ...prev.current, revealed: true } }))}
              onInput={(text) => setBasicSession((prev) => ({ ...prev, current: { ...prev.current, input: text } }))}
              onJudge={judgeBasic}
              onToggleExplain={() => setBasicSession((prev) => ({ ...prev, current: { ...prev.current, showExplain: !prev.current.showExplain } }))}
              onNext={nextBasic}
              onExit={exitBasic}
            />
          )}

          {basicSession && basicFinished && (
            <BasicSummary
              results={basicSession.results}
              onRestart={startBasicSession}
              onExit={exitBasic}
            />
          )}

          {basicPool.length > 0 && (
            <div className="practice-browse">
              <SectionTitle action={<span className="muted tiny">共 {basicPool.length} 题</span>}>题目浏览</SectionTitle>
              <p className="practice-browse-hint">点开任意一题先看答案与解析；标着「错过」的题在你的错题本里。</p>
              <div className="practice-browse-list">
                {visibleBasics.map((item) => (
                  <BasicBrowseRow key={item.id} item={item} missed={missedIds.has(`basics:${item.id}`)} />
                ))}
              </div>
              {basicPool.length > visibleBasics.length && (
                <button
                  type="button"
                  className="secondary-button wide-button practice-load-more"
                  onClick={() => setBasicShown((count) => count + LIST_PAGE)}
                >
                  加载更多（还剩 {basicPool.length - visibleBasics.length} 题）
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* —— 现代文阅读 / 文言文阅读 —— */}
      {(segment === 'modern' || segment === 'wenyan') && !openReading && (
        <div className="practice-reading">
          {segment === 'modern' && (
            <>
              <p className="practice-filter-label">文体</p>
              <div className="chip-row">
                <Chip active={modernKind === '全部'} onClick={() => setModernKind('全部')}>
                  全部 {modernKindCounts.全部 ?? 0}
                </Chip>
                {MODERN_KINDS.map((kind) => (
                  <Chip key={kind} active={modernKind === kind} onClick={() => setModernKind(kind)}>
                    {kind} {modernKindCounts[kind] ?? 0}
                  </Chip>
                ))}
              </div>
            </>
          )}
          {segment === 'wenyan' && (
            <p className="practice-reading-note">
              文言文语篇共 {wenyanPool.length} 篇，原文、注释、逐题自测与断句翻译一个不少。
            </p>
          )}

          <p className="practice-filter-label">学段</p>
          <div className="chip-row">
            {READING_STAGES.map((stage) => (
              <Chip key={stage} active={readingStage === stage} onClick={() => setReadingStage(stage)}>{stage}</Chip>
            ))}
          </div>

          {readingList.length === 0 ? (
            <EmptyState icon="book" title="这个范围下还没有语篇">
              换一个文体或学段试试；内容包合并后语篇会自动出现。
            </EmptyState>
          ) : (
            <>
              <div className="practice-passage-list">
                {visibleReadings.map((item) => (
                  <PassageCard
                    key={item.id}
                    item={item}
                    done={Object.keys(loadProgress(`reading:${item.id}`) || {}).length}
                    onOpen={() => setOpenReadingId(item.id)}
                  />
                ))}
              </div>
              {readingList.length > visibleReadings.length && (
                <button
                  type="button"
                  className="secondary-button wide-button practice-load-more"
                  onClick={() => setReadingShown((count) => count + CARD_PAGE)}
                >
                  加载更多（还剩 {readingList.length - visibleReadings.length} 篇）
                </button>
              )}
            </>
          )}
        </div>
      )}

      {(segment === 'modern' || segment === 'wenyan') && openReading && (
        <div className="practice-reading-view">
          <button type="button" className="back-button" onClick={() => setOpenReadingId(null)}>
            <Icon name="left" size={16} /> 返回{segment === 'wenyan' ? '文言文' : '现代文'}列表
          </button>

          <div className="practice-passage-view">
            <div className="practice-passage-head">
              <div className="practice-passage-tags">
                <LevelBadge tone={KIND_TONES[openReading.kind] || 'blue'}>{openReading.kind}</LevelBadge>
                <LevelBadge tone={STAGE_TONES[openReading.stage] || 'teal'}>{openReading.stage}</LevelBadge>
              </div>
              <h2>{openReading.title}</h2>
              <p className="practice-passage-source">{openReading.source}</p>
            </div>
            <div className="practice-passage-body">
              {openReading.passages.map((paragraph, index) => (
                <p key={index} className="practice-passage-p">{paragraph}</p>
              ))}
            </div>
            {Array.isArray(openReading.notes) && openReading.notes.length > 0 && (
              <div className="practice-notes">
                <strong>注释</strong>
                {openReading.notes.map((note) => (
                  <p key={note.word}><b>{note.word}</b><span>{note.explain}</span></p>
                ))}
              </div>
            )}
          </div>

          <SectionTitle action={(
            <span className="muted tiny">已自测 {Object.keys(readingProgress).length} / {openReading.questions.length}</span>
          )}>
            整篇逐题自测
          </SectionTitle>
          <div className="practice-selftest-list">
            {openReading.questions.map((question, index) => (
              <SelfTestCard
                key={`${index}-${readingProgress[index]?.judged ? 'done' : 'todo'}`}
                no={`第 ${index + 1} 题`}
                skill={question.skill}
                question={question.q}
                answer={question.answer}
                explain={question.explain}
                state={readingProgress[index]}
                xpRight={3}
                xpWrong={3}
                onJudge={(ok) => judgeReading(index, ok)}
                onRedo={() => redoReading(index)}
              />
            ))}
          </div>

          {openReading.method && (
            <div className="practice-method">
              <strong><Icon name="sparkle" size={14} /> 方法小结</strong>
              <p>{openReading.method}</p>
            </div>
          )}
        </div>
      )}

      {/* —— 名著闯关 —— */}
      {segment === 'books' && !openBook && (
        <div className="practice-books">
          <p className="practice-filter-label">学段</p>
          <div className="chip-row">
            {BOOK_STAGES.map((stage) => (
              <Chip key={stage} active={bookStage === stage} onClick={() => setBookStage(stage)}>{stage}</Chip>
            ))}
          </div>

          {bookList.length === 0 ? (
            <EmptyState icon="layers" title="这个学段下还没有名著">
              换一个学段试试；内容包合并后书目会自动出现。
            </EmptyState>
          ) : (
            <>
              <div className="practice-book-list">
                {visibleBooks.map((item) => {
                  const progress = loadProgress(`books:${item.id}`) || { levels: {}, faqs: {} };
                  const quizTotal = Array.isArray(item.quizzes) ? item.quizzes.length : 0;
                  const passed = quizTotal > 0
                    ? item.quizzes.filter((_, index) => progress.levels?.[index] === 'passed').length
                    : 0;
                  return (
                    <BookCard
                      key={item.id}
                      item={item}
                      passed={passed}
                      total={quizTotal}
                      faqDone={Object.keys(progress.faqs || {}).length}
                      onOpen={() => setOpenBookId(item.id)}
                    />
                  );
                })}
              </div>
              {bookList.length > visibleBooks.length && (
                <button
                  type="button"
                  className="secondary-button wide-button practice-load-more"
                  onClick={() => setBookShown((count) => count + CARD_PAGE)}
                >
                  加载更多（还剩 {bookList.length - visibleBooks.length} 部）
                </button>
              )}
            </>
          )}
        </div>
      )}

      {segment === 'books' && openBook && (
        <div className="practice-book-view">
          <button type="button" className="back-button" onClick={() => setOpenBookId(null)}>
            <Icon name="left" size={16} /> 返回书单
          </button>

          <div className="practice-book-head">
            <div className="practice-book-title-row">
              <h2>{openBook.title}</h2>
              <LevelBadge tone={STAGE_TONES[openBook.stage] || 'teal'}>{openBook.stage}</LevelBadge>
            </div>
            <p className="practice-book-author">{openBook.author}</p>
            <p className="practice-book-tagline">{openBook.tagline}</p>
            <BookAbout book={openBook} />
          </div>

          {bookQuiz.length > 0 && (
            <>
              <SectionTitle action={<span className="muted tiny">已过 {passedCount} / {bookQuiz.length} 关</span>}>
                选择题闯关
              </SectionTitle>
              {currentLevel === -1 ? (
                <div className="practice-summary">
                  <div className="practice-summary-badge done"><Icon name="trophy" size={34} /></div>
                  <p className="eyebrow">CHALLENGE COMPLETE</p>
                  <h2>闯关完成</h2>
                  <p className="practice-summary-sub">
                    「{openBook.title}」{passedCount === bookQuiz.length
                      ? '全部过关，名著细节记得很牢。'
                      : `过关 ${passedCount} 关、跳过 ${bookQuiz.length - passedCount} 关，跳过的关卡可在错题本里重做。`}
                  </p>
                  <div className="practice-summary-actions">
                    <button type="button" className="primary-button" onClick={restartBookChallenge}>
                      <Icon name="rotate" size={17} /> 重闯一遍
                    </button>
                    <button type="button" className="secondary-button" onClick={() => setOpenBookId(null)}>返回书单</button>
                  </div>
                </div>
              ) : (
                <div className="practice-levels">
                  {bookQuiz.map((quiz, index) => {
                    const state = bookLevels[index];
                    if (state) return <LevelPassedRow key={index} index={index} quiz={quiz} state={state} />;
                    if (index === currentLevel) {
                      return (
                        <LevelCurrentCard
                          key={index}
                          index={index}
                          total={bookQuiz.length}
                          quiz={quiz}
                          onJudge={(ok) => judgeQuiz(index, ok)}
                          onPass={() => passQuiz(index)}
                          onSkip={() => skipQuiz(index)}
                        />
                      );
                    }
                    return <LevelLockedRow key={index} index={index} />;
                  })}
                </div>
              )}
              <p className="practice-progress-note">
                <Icon name="bookmark" size={13} /> 每答对一关 +2 XP，答错的题自动进入错题本，闯关进度会自动记住。
              </p>
            </>
          )}

          {bookFaqs.length > 0 && (
            <>
              <SectionTitle action={<span className="muted tiny">已自测 {faqDone} / {bookFaqs.length}</span>}>
                简答自测
              </SectionTitle>
              <div className="practice-selftest-list">
                {bookFaqs.map((faq, index) => (
                  <SelfTestCard
                    key={`${index}-${bookFaqState[index]?.judged ? 'done' : 'todo'}`}
                    no={`简答 ${index + 1}`}
                    skill="简答"
                    question={faq.q}
                    answer={faq.a}
                    explain=""
                    state={bookFaqState[index]}
                    xpRight={2}
                    xpWrong={1}
                    onJudge={(ok) => judgeFaq(index, ok)}
                    onRedo={() => redoFaq(index)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
