import { useEffect, useMemo, useState } from 'react';
import { exams } from '../data/exams.js';
import { examStats } from '../useStudy.js';
import { countChars, dayKey, formatDay } from '../utils.js';
import {
  EmptyState,
  Icon,
  LevelBadge,
  ProgressBar,
  ProgressRing,
  ScreenHeader,
  SectionTitle,
  Segmented,
  Sheet,
} from '../ui.jsx';

const DRAFT_KEY = 'chinese-study-exam-attempt';
const HIST_PAGE = 8;
const OPTION_LETTERS = 'ABCDEFGH';
const STAGE_TABS = ['全部', '中考', '高考'];
const PASSAGE_CLAMP = 320; // 超过此长度的语篇默认折叠
const ESSAY_MIN_WORDS = { 中考: 600, 高考: 800 };
const TEXTAREA_ROWS = { 作文题: 9, 简答题: 4, 翻译题: 3, 默写题: 3, 填空题: 2, 断句题: 2 };

// —— 纯函数 ——

// 带 options 的题客观可判（answer 是指向选项的大写字母），其余为主观自评题。
const isObjective = (question) => Array.isArray(question.options) && question.options.length >= 2;

const optionLetter = (index) => OPTION_LETTERS[index] || '?';

// 错题本 qtype 自由文案，参照 docs/schema.md A4 的举例口径。
const mistakeQtype = (type) => (type === '选择题' ? '选择题' : String(type).replace(/题$/, ''));

const textareaRows = (type) => TEXTAREA_ROWS[type] || 3;

const hasAnswer = (value) => typeof value === 'string' && value.trim().length > 0;

// 全卷题目摊平：key = s<板块下标>q<题下标>，与 docs/schema.md A4 的错题 id 约定一致。
function flattenExam(exam) {
  const rows = [];
  let no = 0;
  (exam.sections || []).forEach((section, si) => {
    (section.questions || []).forEach((question, qi) => {
      no += 1;
      rows.push({ key: `s${si}q${qi}`, si, qi, no, section, question });
    });
  });
  return rows;
}

const answeredCount = (rows, answers) => (
  rows.reduce((sum, row) => sum + (hasAnswer(answers[row.key]) ? 1 : 0), 0)
);

// 主观题自评档位：0 / 1/4 / 一半 / 3/4 / 满分，取整去重后升序（2 分题得到 0/1/2）。
function gradeOptions(score) {
  const values = new Set([
    0,
    Math.round(score * 0.25),
    Math.round(score * 0.5),
    Math.round(score * 0.75),
    score,
  ]);
  return [...values].filter((value) => value >= 0 && value <= score).sort((a, b) => a - b);
}

function gradeLevel(percent) {
  if (percent >= 0.85) return { text: '优秀', tone: 'green' };
  if (percent >= 0.7) return { text: '良好', tone: 'blue' };
  if (percent >= 0.6) return { text: '及格', tone: 'amber' };
  return { text: '仍需努力', tone: 'red' };
}

// 答卷草稿自动保存：docs/schema.md A1 禁止页面读写 localStorage，useStudy 也没有
// 答卷草稿的 action，故用 sessionStorage 做会话级暂存（切页、刷新可续答，不入学习档案）。
function persistDraft(attempt) {
  try {
    if (!attempt) window.sessionStorage.removeItem(DRAFT_KEY);
    else window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(attempt));
  } catch {
    // 无痕模式等场景 sessionStorage 不可用，只影响断点续答，作答本身不受影响。
  }
}

function readDraft() {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.examId !== 'string') return null;
    if (typeof parsed.startedAt !== 'number' || typeof parsed.section !== 'number') return null;
    if (!parsed.answers || typeof parsed.answers !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

// 长语篇默认折叠：超过 PASSAGE_CLAMP 时收起，点「展开全文」再看整段。
function PassageBlock({ text }) {
  const long = text.length > PASSAGE_CLAMP;
  const [open, setOpen] = useState(!long);
  return (
    <div className={`exam-passage ${long && !open ? 'clamped' : ''}`}>
      <div className="exam-passage-text">{text}</div>
      {long && (
        <button type="button" className="text-button exam-passage-toggle" onClick={() => setOpen((prev) => !prev)}>
          {open ? '收起语篇' : '展开全文'} <Icon name={open ? 'up' : 'down'} size={14} />
        </button>
      )}
    </div>
  );
}

export default function Exam({ data, actions, intent }) {
  const settingStage = (data.settings && data.settings.stage) || '全部';
  const defaultStageTab = settingStage === '初中' ? '中考' : settingStage === '高中' ? '高考' : '全部';

  const [mode, setMode] = useState('picker'); // picker 选卷 / taking 作答 / scoring 评分 / report 成绩单 / review 解析
  const [stageTab, setStageTab] = useState(defaultStageTab);
  const [attempt, setAttempt] = useState(null); // 进行中的答卷：{ examId, startedAt, section, answers }
  const [session, setSession] = useState(null); // 交卷后的完整作答、判分与成绩
  const [draft, setDraft] = useState(readDraft); // sessionStorage 里的答卷草稿
  const [expanded, setExpanded] = useState({}); // 解析展开状态：题目 key -> bool
  const [reviewFilter, setReviewFilter] = useState('all');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [histShown, setHistShown] = useState(HIST_PAGE);
  const [, setTick] = useState(0); // 作答页计时节拍，每 30 秒强制刷新一次

  const examById = useMemo(() => {
    const map = {};
    for (const exam of exams) map[exam.id] = exam;
    return map;
  }, []);

  const takingExam = attempt ? examById[attempt.examId] || null : null;
  const takingRows = useMemo(() => (takingExam ? flattenExam(takingExam) : []), [takingExam]);
  const sessionRows = useMemo(() => (session ? flattenExam(session.exam) : []), [session]);

  const history = Array.isArray(data.examHistory) ? data.examHistory : [];
  const historyDesc = useMemo(() => [...history].reverse(), [history]);
  const visibleHistory = historyDesc.slice(0, histShown);

  const takingAnswered = attempt ? answeredCount(takingRows, attempt.answers) : 0;
  const subjectiveRows = useMemo(
    () => sessionRows.filter((row) => !isObjective(row.question)),
    [sessionRows],
  );
  const gradedCount = session
    ? subjectiveRows.filter((row) => Number.isFinite(session.selfScores[row.key])).length
    : 0;

  // 跨页跳转：intent.examId 直接开卷（同一份卷有草稿则续答）。
  useEffect(() => {
    if (!intent || !intent.nonce || !intent.examId) return;
    const paper = examById[intent.examId];
    if (paper) startExam(paper);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent?.nonce]);

  // 页内视图切换回到顶部。
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [mode]);

  // 自动保存：作答变化即落盘草稿（答卷 JSON 只有几 KB，同步写无压力；
  // 不做防抖是为了退出 / 切页时不丢最后一次输入，切页与刷新都能续答）。
  useEffect(() => {
    if (mode !== 'taking' || !attempt) return;
    const snapshot = { ...attempt, savedAt: Date.now() };
    persistDraft(snapshot);
    setDraft(snapshot);
  }, [mode, attempt]);

  // 作答页计时：每 30 秒刷新一次剩余时间。
  useEffect(() => {
    if (mode !== 'taking') return undefined;
    const timer = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, [mode]);

  function startExam(paper) {
    if (!paper) return;
    // 同一份卷有未交草稿就续答，否则开新卷。
    const existing = draft && draft.examId === paper.id ? draft : null;
    setAttempt(existing
      ? { ...existing, answers: { ...(existing.answers || {}) } }
      : { examId: paper.id, startedAt: Date.now(), section: 0, answers: {} });
    setSession(null);
    setExpanded({});
    setReviewFilter('all');
    setSheetOpen(false);
    setMode('taking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resumeExam() {
    const paper = draft ? examById[draft.examId] : null;
    if (!paper) return;
    startExam(paper);
  }

  function discardDraft() {
    persistDraft(null);
    setDraft(null);
  }

  function goToSection(si) {
    setAttempt((prev) => (prev ? { ...prev, section: si } : prev));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setAnswer(key, value) {
    setAttempt((prev) => (prev ? { ...prev, answers: { ...prev.answers, [key]: value } } : prev));
  }

  function jumpTo(row) {
    setAttempt((prev) => (prev ? { ...prev, section: row.si } : prev));
    setSheetOpen(false);
    setTimeout(() => {
      const el = document.getElementById(`exam-q-${row.key}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 160);
  }

  function toggleExpand(key) {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  // 客观题判分：答案为字母，直接比对。
  function buildObjective(exam, answers) {
    const results = {};
    let score = 0;
    let total = 0;
    for (const row of flattenExam(exam)) {
      if (!isObjective(row.question)) continue;
      total += row.question.score;
      const user = answers[row.key] || '';
      const correct = user === row.question.answer;
      results[row.key] = { user, correct };
      if (correct) score += row.question.score;
    }
    return { objectiveResults: results, objectiveScore: score, objectiveTotal: total };
  }

  function confirmSubmit() {
    if (!takingExam || !attempt) return;
    const unanswered = takingRows.length - takingAnswered;
    const message = unanswered > 0
      ? `还有 ${unanswered} 题未作答，未答题目将按 0 分计。确定交卷吗？`
      : '全部题目已作答，确定交卷吗？';
    if (!window.confirm(message)) return;
    submitExam();
  }

  function submitExam() {
    if (!takingExam || !attempt) return;
    const objective = buildObjective(takingExam, attempt.answers);
    const hasSubjective = takingRows.some((row) => !isObjective(row.question));
    const base = {
      exam: takingExam,
      startedAt: attempt.startedAt,
      answers: { ...attempt.answers },
      ...objective,
      selfScores: {},
    };
    persistDraft(null);
    setDraft(null);
    setSheetOpen(false);
    if (hasSubjective) {
      setSession(base);
      setMode('scoring');
    } else {
      finalize(base);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // 错题入本：客观答错、主观未得满分的题，按 A4 约定 exam:<examId>:s<板块>q<题> 生成 id。
  function pushMistake(exam, row) {
    actions.addMistake({
      id: `exam:${exam.id}:${row.key}`,
      module: 'exam',
      qtype: mistakeQtype(row.question.type),
      sourceId: exam.id,
      stem: row.question.stem,
      answer: row.question.answer,
      explain: row.question.explain || '',
    });
    return 1;
  }

  const rowKey = (si, qi) => `s${si}q${qi}`;

  // 汇总成绩：板块得分、错题入本、recordExam 落档（+30 XP 由 action 内置）。
  function finalize(sess) {
    let subjectiveScore = 0;
    let subjectiveTotal = 0;
    let mistakeCount = 0;
    const sectionScores = sess.exam.sections.map((section, si) => {
      let score = 0;
      (section.questions || []).forEach((question, qi) => {
        const key = rowKey(si, qi);
        if (isObjective(question)) {
          const result = sess.objectiveResults[key];
          if (result && result.correct) score += question.score;
          else mistakeCount += pushMistake(sess.exam, { key, question });
        } else {
          const got = sess.selfScores[key] || 0;
          subjectiveScore += got;
          subjectiveTotal += question.score;
          score += got;
          if (got < question.score) mistakeCount += pushMistake(sess.exam, { key, question });
        }
      });
      return { name: section.name, score, total: section.score };
    });
    const total = sess.objectiveScore + subjectiveScore;
    const durationUsed = Math.max(1, Math.round((Date.now() - sess.startedAt) / 60000));
    actions.recordExam({
      examId: sess.exam.id,
      name: sess.exam.name,
      stage: sess.exam.stage,
      total: sess.exam.totalScore,
      score: total,
      sections: sectionScores,
      durationUsed,
    });
    setSession({
      ...sess,
      subjectiveScore,
      subjectiveTotal,
      total,
      sectionScores,
      durationUsed,
      mistakeCount,
      at: dayKey(),
    });
    setMode('report');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setSelfScore(key, value) {
    setSession((prev) => (prev ? { ...prev, selfScores: { ...prev.selfScores, [key]: value } } : prev));
  }

  function finishScoring() {
    if (!session) return;
    finalize(session);
  }

  function abandonScoring() {
    if (window.confirm('退出将不记录本次成绩，确定放弃吗？')) {
      setSession(null);
      setMode('picker');
    }
  }

  function backToPicker() {
    setSession(null);
    setMode('picker');
  }

  // 解析回看里每道题的判分结果。
  function rowStatus(row) {
    if (!session) return { text: '', tone: 'ok', wrong: false };
    const question = row.question;
    if (isObjective(question)) {
      const result = session.objectiveResults[row.key];
      const correct = Boolean(result && result.correct);
      return correct
        ? { text: '答对', tone: 'ok', wrong: false }
        : { text: '答错', tone: 'bad', wrong: true };
    }
    const got = session.selfScores[row.key] || 0;
    if (got >= question.score) return { text: '满分', tone: 'ok', wrong: false };
    if (got > 0) return { text: `${got} / ${question.score} 分`, tone: 'partial', wrong: true };
    return { text: '0 分', tone: 'bad', wrong: true };
  }

  // —— 选卷视图 ——
  const stageOptions = STAGE_TABS.map((stage) => ({
    value: stage,
    label: stage,
    count: stage === '全部' ? exams.length : exams.filter((exam) => exam.stage === stage).length,
  }));
  const visibleStages = stageTab === '全部' ? ['中考', '高考'] : [stageTab];

  const resumePaper = mode === 'picker' && draft ? examById[draft.examId] || null : null;
  const resumeRows = resumePaper ? flattenExam(resumePaper) : [];
  const resumeAnswered = resumePaper ? answeredCount(resumeRows, draft.answers) : 0;

  return (
    <div className="screen exam-screen">
      <ScreenHeader
        eyebrow="MOCK EXAM"
        title="模拟"
        sub="整卷限时作答，交卷后客观题自动判分，主观题对照参考答案自评。"
        right={<span className="exam-head-count">{exams.length}<small> 套</small></span>}
      />

      {mode === 'picker' && (
        <>
          {resumePaper && (
            <div className="exam-resume-card">
              <div className="exam-resume-head">
                <span className="exam-resume-icon"><Icon name="clock" size={17} /></span>
                <div className="exam-resume-main">
                  <strong>有一份没交的答卷</strong>
                  <p>{resumePaper.name} · 已答 {resumeAnswered} / {resumeRows.length} 题 · 草稿自动保存</p>
                </div>
              </div>
              <div className="exam-resume-actions">
                <button type="button" className="exam-resume-button" onClick={resumeExam}>继续作答</button>
                <button type="button" className="text-button" onClick={discardDraft}>放弃草稿</button>
              </div>
            </div>
          )}

          {exams.length === 0 ? (
            <EmptyState
              icon="trophy"
              title="模拟卷待并入"
            >
              内容包合并后，这里会提供中考 / 高考整卷模拟，先去「训练」练单项吧。
            </EmptyState>
          ) : (
            <>
              <Segmented ariaLabel="切换试卷学段" options={stageOptions} value={stageTab} onChange={setStageTab} />
              {visibleStages.map((stage) => {
                const list = exams.filter((exam) => exam.stage === stage);
                if (list.length === 0) return null;
                return (
                  <section key={stage}>
                    <SectionTitle action={<span className="muted tiny">{list.length} 套</span>}>
                      {stage}模拟卷
                    </SectionTitle>
                    <div className="exam-paper-list">
                      {list.map((paper) => {
                        const stats = examStats(data, paper.id);
                        const questionCount = paper.sections.reduce((sum, sec) => sum + sec.questions.length, 0);
                        const hasDraft = Boolean(draft && draft.examId === paper.id);
                        return (
                          <button type="button" key={paper.id} className="exam-paper" onClick={() => startExam(paper)}>
                            <span className="exam-paper-main">
                              <span className="exam-paper-name">{paper.name}</span>
                              <span className="exam-paper-meta">
                                <Icon name="clock" size={13} />
                                {paper.duration} 分钟 · {paper.totalScore} 分 · {questionCount} 题
                              </span>
                              {stats.attempts > 0 && (
                                <span className="exam-paper-record">
                                  已考 {stats.attempts} 次 · 最高 {stats.best.score} 分
                                </span>
                              )}
                            </span>
                            <span className="exam-paper-side">
                              {hasDraft && <span className="exam-paper-resume">未交卷</span>}
                              <Icon name="right" size={16} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </>
          )}

          <section>
            <SectionTitle action={<span className="muted tiny">共 {history.length} 次</span>}>历史成绩</SectionTitle>
            {history.length === 0 ? (
              <EmptyState icon="chart" title="还没有成绩">
                完成一次整卷作答并交卷，成绩单会按板块记录在这里。
              </EmptyState>
            ) : (
              <>
                <div className="exam-hist-list">
                  {visibleHistory.map((record, index) => {
                    const paper = examById[record.examId];
                    const percent = record.total > 0 ? Math.round((record.score / record.total) * 100) : 0;
                    return (
                      <button
                        type="button"
                        key={`${record.examId}-${record.at}-${index}`}
                        className="exam-hist-row"
                        onClick={() => startExam(paper)}
                        disabled={!paper}
                      >
                        <span className="exam-hist-main">
                          <span className="exam-hist-name">{record.name}</span>
                          <span className="exam-hist-meta">
                            {formatDay(record.at)}
                            {record.durationUsed ? ` · 用时 ${record.durationUsed} 分钟` : ''}
                          </span>
                        </span>
                        <span className="exam-hist-side">
                          <LevelBadge tone={percent >= 70 ? 'green' : percent >= 60 ? 'amber' : 'red'}>
                            {percent}%
                          </LevelBadge>
                          <span className="exam-hist-score">
                            <strong>{record.score}</strong><span> / {record.total}</span>
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {historyDesc.length > visibleHistory.length && (
                  <button
                    type="button"
                    className="secondary-button wide-button exam-load-more"
                    onClick={() => setHistShown((n) => n + HIST_PAGE)}
                  >
                    加载更多（还剩 {historyDesc.length - visibleHistory.length} 条）
                  </button>
                )}
                <p className="form-note">点任意一条历史成绩可以再考一次这套卷；最多保留最近 30 条。</p>
              </>
            )}
          </section>
        </>
      )}

      {mode === 'taking' && takingExam && attempt && (() => {
        const sectionIndex = Math.min(Math.max(0, attempt.section), takingExam.sections.length - 1);
        const section = takingExam.sections[sectionIndex];
        const sectionRows = takingRows.filter((row) => row.si === sectionIndex);
        const sectionAnswered = answeredCount(sectionRows, attempt.answers);
        const elapsedMin = Math.max(0, Math.floor((Date.now() - attempt.startedAt) / 60000));
        const remaining = takingExam.duration - elapsedMin;
        const isLast = sectionIndex === takingExam.sections.length - 1;
        return (
          <div className="exam-taking">
            <div className="exam-taking-top">
              <button type="button" className="text-button" onClick={() => setMode('picker')}>
                <Icon name="left" size={15} /> 退出
              </button>
              <span className={`exam-timer ${remaining < 0 ? 'overdue' : ''}`}>
                <Icon name="clock" size={13} />
                {remaining >= 0 ? `剩余 ${remaining} 分钟` : `已超时 ${-remaining} 分钟`}
              </span>
              <button type="button" className="text-button" onClick={() => setSheetOpen(true)}>
                <Icon name="list" size={15} /> 答题卡
              </button>
            </div>

            <ProgressBar
              value={takingRows.length ? takingAnswered / takingRows.length : 0}
              tone="blue"
              label={`全卷已答 ${takingAnswered} / ${takingRows.length} 题`}
            />
            <p className="exam-progress-note">
              第 {sectionIndex + 1} / {takingExam.sections.length} 板块 · 全卷已答 {takingAnswered} / {takingRows.length} 题 · 作答自动保存
            </p>

            <section className="card exam-section-card">
              <div className="exam-section-head">
                <h2>{section.name}</h2>
                <span className="exam-section-score">
                  {sectionAnswered} / {sectionRows.length} 题 · {section.score} 分
                </span>
              </div>
              {section.passage && <PassageBlock key={`p-${sectionIndex}`} text={section.passage} />}
              <div className="exam-questions">
                {sectionRows.map((row) => {
                  const question = row.question;
                  const objective = isObjective(question);
                  const value = attempt.answers[row.key] || '';
                  const minWords = question.type === '作文题' ? ESSAY_MIN_WORDS[takingExam.stage] || 0 : 0;
                  return (
                    <div key={row.key} className={`exam-q ${hasAnswer(value) ? 'answered' : ''}`} id={`exam-q-${row.key}`}>
                      <div className="exam-q-head">
                        <span className="exam-q-no">第 {row.no} 题</span>
                        <span className="exam-q-type">{question.type}</span>
                        <span className="exam-q-score">{question.score} 分</span>
                      </div>
                      <p className="exam-q-stem">{question.stem}</p>
                      {question.passage && <div className="exam-q-material">{question.passage}</div>}
                      {objective ? (
                        <div className="exam-options">
                          {question.options.map((option, oi) => {
                            const letter = optionLetter(oi);
                            const selected = value === letter;
                            return (
                              <button
                                type="button"
                                key={letter}
                                className={`exam-option ${selected ? 'selected' : ''}`}
                                aria-pressed={selected}
                                onClick={() => setAnswer(row.key, selected ? '' : letter)}
                              >
                                <span className="exam-option-letter">{letter}</span>
                                <span className="exam-option-text">{option}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <>
                          <textarea
                            className="exam-textarea"
                            value={value}
                            rows={textareaRows(question.type)}
                            onChange={(event) => setAnswer(row.key, event.target.value)}
                            placeholder="在此作答…"
                            aria-label={`第 ${row.no} 题${question.type}作答`}
                          />
                          {minWords > 0 && (
                            <p className={`exam-essay-count ${countChars(value) >= minWords ? 'ok' : ''}`}>
                              已写 {countChars(value)} 字 · 不少于 {minWords} 字
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <div className="exam-nav">
              {sectionIndex > 0 ? (
                <button type="button" className="secondary-button" onClick={() => goToSection(sectionIndex - 1)}>
                  <Icon name="left" size={16} /> 上一板块
                </button>
              ) : (
                <button type="button" className="ghost-button" onClick={() => setSheetOpen(true)}>
                  <Icon name="list" size={15} /> 答题卡
                </button>
              )}
              {isLast ? (
                <button type="button" className="primary-button" onClick={confirmSubmit}>
                  <Icon name="check" size={17} /> 交卷
                </button>
              ) : (
                <button type="button" className="primary-button" onClick={() => goToSection(sectionIndex + 1)}>
                  下一板块 <Icon name="right" size={16} />
                </button>
              )}
            </div>
            <p className="form-note">
              共 {takingExam.sections.length} 个板块 · 全卷 {takingRows.length} 题 ·
              交卷后客观题自动判分，交卷记 +30 XP。
            </p>

            <Sheet
              open={sheetOpen}
              onClose={() => setSheetOpen(false)}
              title={`答题卡 · 已答 ${takingAnswered} / ${takingRows.length}`}
            >
              <div className="exam-sheet-body">
                {takingExam.sections.map((sec, si) => {
                  const groupRows = takingRows.filter((row) => row.si === si);
                  const groupAnswered = answeredCount(groupRows, attempt.answers);
                  return (
                    <div key={sec.name} className="exam-sheet-group">
                      <p className="exam-sheet-name">
                        {sec.name}
                        <span className="exam-sheet-count">{groupAnswered} / {groupRows.length}</span>
                      </p>
                      <div className="exam-sheet-grid">
                        {groupRows.map((row) => (
                          <button
                            type="button"
                            key={row.key}
                            className={`exam-sheet-cell ${hasAnswer(attempt.answers[row.key]) ? 'filled' : ''}`}
                            onClick={() => jumpTo(row)}
                            aria-label={`第 ${row.no} 题${hasAnswer(attempt.answers[row.key]) ? '，已作答' : '，未作答'}`}
                          >
                            {row.no}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Sheet>
          </div>
        );
      })()}

      {mode === 'scoring' && session && (() => {
        const objectiveWrong = sessionRows.filter((row) => {
          const result = session.objectiveResults[row.key];
          return isObjective(row.question) && !(result && result.correct);
        });
        const allGraded = subjectiveRows.every((row) => Number.isFinite(session.selfScores[row.key]));
        const left = subjectiveRows.length - gradedCount;
        return (
          <div className="exam-scoring">
            <div className="exam-scoring-top">
              <button type="button" className="text-button" onClick={abandonScoring}>
                <Icon name="left" size={15} /> 放弃本次
              </button>
            </div>

            <section className="card exam-objective-card">
              <SectionTitle action={<span className="muted tiny">客观 {session.objectiveScore} / {session.objectiveTotal} 分</span>}>
                客观题已自动判分
              </SectionTitle>
              {objectiveWrong.length === 0 ? (
                <p className="exam-objective-ok"><Icon name="check" size={15} /> 客观题全部答对，很稳。</p>
              ) : (
                <>
                  <p className="exam-objective-line">答错 {objectiveWrong.length} 题，已记入错题本：</p>
                  <div className="exam-wrong-chips">
                    {objectiveWrong.map((row) => (
                      <span key={row.key} className="exam-wrong-chip">第 {row.no} 题</span>
                    ))}
                  </div>
                </>
              )}
            </section>

            <SectionTitle action={<span className="muted tiny">已评 {gradedCount} / {subjectiveRows.length}</span>}>
              主观题对照自评
            </SectionTitle>
            <ProgressBar
              value={subjectiveRows.length ? gradedCount / subjectiveRows.length : 0}
              tone="amber"
              label={`主观题已评 ${gradedCount} / ${subjectiveRows.length}`}
            />
            <p className="form-note">
              对照参考答案与解析，给自己估一个分数；错题与未得满分的题会自动进错题本。
            </p>

            {subjectiveRows.map((row) => {
              const question = row.question;
              const userAnswer = session.answers[row.key] || '';
              const open = Boolean(expanded[row.key]);
              return (
                <div key={row.key} className="card exam-grade-card">
                  <div className="exam-q-head">
                    <span className="exam-q-no">第 {row.no} 题</span>
                    <span className="exam-q-type">{question.type}</span>
                    <span className="exam-q-score">{question.score} 分</span>
                  </div>
                  <p className="exam-q-stem">{question.stem}</p>
                  {question.passage && <div className="exam-q-material">{question.passage}</div>}
                  <div className="exam-answer-block">
                    <p className="exam-answer-label">你的作答</p>
                    <p className={`exam-your-answer ${hasAnswer(userAnswer) ? '' : 'blank'}`}>
                      {hasAnswer(userAnswer) ? userAnswer : '未作答'}
                    </p>
                  </div>
                  <div className="exam-answer-block">
                    <p className="exam-answer-label">参考答案</p>
                    <p className="exam-ref-answer">{question.answer}</p>
                  </div>
                  <div className="exam-explain-zone">
                    <button type="button" className="text-button on" onClick={() => toggleExpand(row.key)}>
                      <Icon name={open ? 'hide' : 'eye'} size={14} />
                      {open ? '收起解析' : '看解析'}
                    </button>
                    {open && <p className="exam-explain">{question.explain}</p>}
                  </div>
                  <div className="exam-grade-chips" role="group" aria-label={`第 ${row.no} 题自评分数`}>
                    {gradeOptions(question.score).map((value) => (
                      <button
                        type="button"
                        key={value}
                        className={`exam-grade-chip ${session.selfScores[row.key] === value ? 'active' : ''}`}
                        aria-pressed={session.selfScores[row.key] === value}
                        onClick={() => setSelfScore(row.key, value)}
                      >
                        {value} 分
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              className="primary-button wide-button"
              disabled={!allGraded}
              onClick={finishScoring}
            >
              {allGraded ? <><Icon name="check" size={17} /> 生成成绩单</> : `还剩 ${left} 题未评，评完生成成绩单`}
            </button>
          </div>
        );
      })()}

      {mode === 'report' && session && (() => {
        const percent = session.exam.totalScore > 0 ? session.total / session.exam.totalScore : 0;
        const level = gradeLevel(percent);
        return (
          <div className="exam-report">
            <div className="exam-report-hero">
              <p className="exam-report-name">{session.exam.name}</p>
              <ProgressRing value={percent} size={124} stroke={10}>
                <strong>{session.total}<small> / {session.exam.totalScore}</small></strong>
                <span>{Math.round(percent * 100)}%</span>
              </ProgressRing>
              <div className="exam-report-level"><LevelBadge tone={level.tone}>{level.text}</LevelBadge></div>
              <p className="exam-report-meta">
                {formatDay(session.at)} · 用时 {session.durationUsed} 分钟 · 交卷 +30 XP
              </p>
              <div className="exam-report-split">
                <div>
                  <strong>{session.objectiveScore}</strong>
                  <span>客观 / {session.objectiveTotal} 分</span>
                </div>
                <div>
                  <strong>{session.subjectiveScore}</strong>
                  <span>主观 / {session.subjectiveTotal} 分</span>
                </div>
              </div>
            </div>

            <section className="card exam-section-report">
              <SectionTitle>板块得分</SectionTitle>
              <div className="exam-sec-rows">
                {session.sectionScores.map((sec) => {
                  const ratio = sec.total > 0 ? sec.score / sec.total : 0;
                  return (
                    <div key={sec.name} className="exam-sec-row">
                      <div className="exam-sec-line">
                        <span className="exam-sec-name">{sec.name}</span>
                        <span className="exam-sec-value"><strong>{sec.score}</strong> / {sec.total}</span>
                      </div>
                      <ProgressBar value={ratio} tone={ratio >= 0.6 ? 'green' : 'amber'} label={`${sec.name} 得分率 ${Math.round(ratio * 100)}%`} />
                    </div>
                  );
                })}
              </div>
            </section>

            <p className="exam-report-note">
              {session.mistakeCount > 0
                ? `${session.mistakeCount} 道错题已加入错题本，可在「速查」页回顾重做。`
                : '全部题目满分，没有新增错题，继续保持！'}
            </p>

            <div className="exam-report-actions">
              <button type="button" className="primary-button" onClick={() => setMode('review')}>
                逐题解析 <Icon name="arrow" size={16} />
              </button>
              <button type="button" className="secondary-button" onClick={() => startExam(session.exam)}>再考一次</button>
              <button type="button" className="ghost-button" onClick={backToPicker}>返回选卷</button>
            </div>
          </div>
        );
      })()}

      {mode === 'review' && session && (() => {
        const showRows = reviewFilter === 'wrong'
          ? sessionRows.filter((row) => rowStatus(row).wrong)
          : sessionRows;
        return (
          <div className="exam-review">
            <button type="button" className="back-button" onClick={() => setMode('report')}>
              <Icon name="left" size={16} /> 返回成绩单
            </button>
            <Segmented
              ariaLabel="筛选解析题目"
              value={reviewFilter}
              onChange={setReviewFilter}
              options={[
                { value: 'all', label: '全部', count: sessionRows.length },
                { value: 'wrong', label: '错题', count: sessionRows.filter((row) => rowStatus(row).wrong).length },
              ]}
            />
            {showRows.length === 0 ? (
              <EmptyState icon="check" title="没有错题">这一卷全部拿下，直接再考一套吧。</EmptyState>
            ) : (
              session.exam.sections.map((section, si) => {
                const groupRows = showRows.filter((row) => row.si === si);
                if (groupRows.length === 0) return null;
                const secRecord = session.sectionScores[si];
                return (
                  <section key={section.name}>
                    <SectionTitle
                      action={<span className="muted tiny">{secRecord ? `${secRecord.score} / ${secRecord.total} 分` : ''}</span>}
                    >
                      {section.name}
                    </SectionTitle>
                    <div className="exam-review-list">
                      {groupRows.map((row) => {
                        const question = row.question;
                        const status = rowStatus(row);
                        const open = Boolean(expanded[row.key]);
                        const userAnswer = session.answers[row.key] || '';
                        return (
                          <div key={row.key} className={`card exam-review-card ${status.tone === 'bad' ? 'bad' : status.tone === 'partial' ? 'partial' : ''}`}>
                            <div className="exam-review-head">
                              <span className="exam-q-no">第 {row.no} 题</span>
                              <span className="exam-q-type">{question.type}</span>
                              <span className={`exam-status-pill ${status.tone}`}>{status.text}</span>
                              <span className="exam-q-score">{question.score} 分</span>
                            </div>
                            <p className="exam-q-stem">{question.stem}</p>
                            {question.passage && <div className="exam-q-material">{question.passage}</div>}
                            {isObjective(question) ? (
                              <div className="exam-options static">
                                {question.options.map((option, oi) => {
                                  const letter = optionLetter(oi);
                                  const isAnswer = letter === question.answer;
                                  const isPick = letter === userAnswer;
                                  return (
                                    <div
                                      key={letter}
                                      className={`exam-option locked ${isAnswer ? 'answer' : ''} ${isPick && !isAnswer ? 'wrong' : ''}`}
                                    >
                                      <span className="exam-option-letter">{letter}</span>
                                      <span className="exam-option-text">{option}</span>
                                      {isAnswer && <Icon name="check" size={15} />}
                                      {isPick && !isAnswer && <Icon name="close" size={15} />}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <>
                                <div className="exam-answer-block">
                                  <p className="exam-answer-label">你的作答</p>
                                  <p className={`exam-your-answer ${hasAnswer(userAnswer) ? '' : 'blank'}`}>
                                    {hasAnswer(userAnswer) ? userAnswer : '未作答'}
                                  </p>
                                </div>
                                <div className="exam-answer-block">
                                  <p className="exam-answer-label">参考答案</p>
                                  <p className="exam-ref-answer">{question.answer}</p>
                                </div>
                              </>
                            )}
                            <div className="exam-explain-zone">
                              <button type="button" className="text-button on" onClick={() => toggleExpand(row.key)}>
                                <Icon name={open ? 'hide' : 'eye'} size={14} />
                                {open ? '收起解析' : '看解析'}
                              </button>
                              {open && <p className="exam-explain">{question.explain}</p>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })
            )}
          </div>
        );
      })()}
    </div>
  );
}
