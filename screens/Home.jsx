import { basics } from '../data/basics.js';
import { books } from '../data/books.js';
import { classics } from '../data/classics.js';
import { exams } from '../data/exams.js';
import { readings } from '../data/reading.js';
import { textbooks } from '../data/textbooks.js';
import { essays, prompts } from '../data/writing.js';
import { mistakeStats, weekRhythm } from '../useStudy.js';
import { clamp01, dayKey, formatDateCn, formatDay, greeting } from '../utils.js';
import { Icon, ProgressRing, SectionTitle, SpeakButton } from '../ui.jsx';

const WEEKDAY_CHARS = ['日', '一', '二', '三', '四', '五', '六'];

// 周几标签：'2026-11-28' → '六'。
const weekdayChar = (key) => WEEKDAY_CHARS[new Date(`${key}T12:00:00`).getDay()];

// 「每日一句」取原文第一句；找不到句读时截断到 42 字。
function firstSentence(paragraph) {
  const text = (paragraph || '').trim();
  if (!text) return '';
  for (let i = 0; i < text.length; i += 1) {
    if ('。！？'.includes(text[i])) return text.slice(0, i + 1);
  }
  return text.length > 42 ? `${text.slice(0, 42)}…` : text;
}

// 模块副标题：池子为空说明内容包还没并入，给出可读提示而不是「0 篇」。
const poolDesc = (count, text) => (count > 0 ? text : '内容包待并入');

export default function Home({ data, todayData, liveStreak, onNavigate, onOpenSettings }) {
  const stage = (data.settings && data.settings.stage) || '全部';
  const goal = (data.settings && data.settings.dailyGoal) || 30;
  const today = dayKey();
  const classicProgress = data.classicProgress || {};

  const xpToday = (todayData && todayData.xp) || 0;
  const dictToday = (todayData && todayData.dictation) || 0;
  const writingToday = (todayData && todayData.writing) || 0;
  const percent = clamp01(goal > 0 ? xpToday / goal : 1);

  // 学段映射：课文/古诗文/名著按 初中/高中；基础题/语篇/试卷按 中考/高考（写作另含「通用」）。
  const schoolStage = stage === '初中' || stage === '高中' ? stage : null;
  const examStage = stage === '初中' ? '中考' : stage === '高中' ? '高考' : null;
  const bySchool = (list) => (schoolStage ? list.filter((item) => item.stage === schoolStage) : list);
  const byExam = (list) => (examStage ? list.filter((item) => item.stage === examStage) : list);
  const byPrompt = (list) => (examStage ? list.filter((item) => item.stage === examStage || item.stage === '通用') : list);

  const classicPool = bySchool(classics);
  const textbookPool = bySchool(textbooks);
  const bookPool = bySchool(books);
  const basicsPool = byPrompt(basics);
  const readingPool = byExam(readings);
  const examPool = byExam(exams);
  const promptPool = byPrompt(prompts);
  const essayPool = byExam(essays);

  const classicDue = classicPool.filter((item) => {
    const progress = classicProgress[item.id];
    return progress && progress.due <= today;
  }).length;
  const classicLearned = classicPool.filter((item) => classicProgress[item.id]).length;
  const mistakes = mistakeStats(data);
  const writingTotal = Object.keys(data.writingDone || {}).length;

  // 今日清单：默写（到期清完 + 当日有动笔才算完成）、错题（全部掌握）、练笔（当日写过）。
  const checklist = [
    {
      id: 'dictation',
      icon: 'scroll',
      label: '古诗文默写复习',
      detail: classicPool.length === 0
        ? '默写题库待并入'
        : classicDue > 0
          ? `${classicDue} 篇到期待复习${dictToday ? ` · 今日已默 ${dictToday} 篇` : ''}`
          : dictToday > 0
            ? '今日到期已清完'
            : '今日无到期，预习一篇也算数',
      done: dictToday > 0 && classicDue === 0,
      progress: dictToday + classicDue > 0 ? dictToday / (dictToday + classicDue) : 0,
      onClick: () => onNavigate('learn', { dictation: true }),
    },
    {
      id: 'mistakes',
      icon: 'rotate',
      label: '错题回顾',
      detail: mistakes.total === 0
        ? '暂无错题，继续保持'
        : mistakes.open === 0
          ? `${mistakes.mastered} 道已全部掌握`
          : `${mistakes.open} 道待攻克 · 已掌握 ${mistakes.mastered} 道`,
      done: mistakes.total > 0 && mistakes.open === 0,
      progress: mistakes.total > 0 ? mistakes.mastered / mistakes.total : 0,
      onClick: () => onNavigate('lab', { view: 'mistakes' }),
    },
    {
      id: 'writing',
      icon: 'pen',
      label: '作文练笔',
      detail: writingToday > 0
        ? `今日已练 ${writingToday} 篇 · 累计 ${writingTotal} 篇`
        : promptPool.length > 0
          ? `题库 ${promptPool.length} 道题，今天写一段也好`
          : '练笔题库待并入',
      done: writingToday >= 1,
      progress: writingToday >= 1 ? 1 : 0,
      onClick: () => onNavigate('writing'),
    },
  ];

  // 六大模块快捷入口：计数已按学段筛选，点击带 intent 跳到对应页。
  const modules = [
    {
      id: 'dictation', title: '古诗文默写', icon: 'scroll', tint: 'red',
      desc: poolDesc(classicPool.length, `${classicDue} 篇到期 · 未学 ${classicPool.length - classicLearned} 篇`),
      onClick: () => onNavigate('learn', { dictation: true }),
    },
    {
      id: 'textbooks', title: '课文精讲', icon: 'book', tint: 'green',
      desc: poolDesc(textbookPool.length, `${textbookPool.length} 篇课文`),
      onClick: () => onNavigate('learn'),
    },
    {
      id: 'practice', title: '专项训练', icon: 'cards', tint: 'blue',
      desc: poolDesc(basicsPool.length + readingPool.length, `${basicsPool.length} 道基础题 · ${readingPool.length} 篇语篇`),
      onClick: () => onNavigate('practice'),
    },
    {
      id: 'books', title: '名著导读', icon: 'bookmark', tint: 'teal',
      desc: poolDesc(bookPool.length, `${bookPool.length} 部名著`),
      // 名著内容在训练页的「名著闯关」分区（segmentForIntent 支持 { qtype: '名著' }），
      // 不在学习页——那里只有课文与古诗文。
      onClick: () => onNavigate('practice', { qtype: '名著' }),
    },
    {
      id: 'exam', title: '模拟卷', icon: 'trophy', tint: 'amber',
      desc: poolDesc(examPool.length, `${examPool.length} 套试卷`),
      onClick: () => onNavigate('exam'),
    },
    {
      id: 'writing', title: '作文练笔', icon: 'pen', tint: 'violet',
      desc: poolDesc(promptPool.length, `${promptPool.length} 道作文题 · ${essayPool.length} 篇范文`),
      onClick: () => onNavigate('writing'),
    },
  ];

  // 近 7 天节奏：weekRhythm 返回旧 → 新含今天，柱高按当日 XP。
  const rhythm = weekRhythm(data.days);
  const maxXp = Math.max(...rhythm.map((day) => day.xp), 1);
  const weekXp = rhythm.reduce((sum, day) => sum + day.xp, 0);
  const weekTasks = rhythm.reduce((sum, day) => sum + day.count, 0);

  // 每日一句：按日期在学段内的古诗文里轮换，内容包为空时整块隐藏。
  const now = new Date();
  const dateIndex = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 86400000);
  const dailyClassic = classicPool.length > 0 ? classicPool[dateIndex % classicPool.length] : null;
  const dailyLine = dailyClassic ? firstSentence(dailyClassic.text && dailyClassic.text[0]) : '';

  const startToday = () => (classicDue > 0
    ? onNavigate('learn', { dictation: true })
    : onNavigate('practice'));

  return (
    <div className="screen home-screen">
      <header className="home-top">
        <div>
          <p className="eyebrow">{formatDateCn(now)}</p>
          <h1 className="home-title">
            {greeting(now)}，<br />
            <em>今天读一点语文。</em>
          </h1>
        </div>
        <div className="home-top-actions">
          <button type="button" className="home-stage-pill" onClick={onOpenSettings} aria-label="当前学段，点击打开设置">
            <Icon name="layers" size={13} />
            学段 · {stage}
          </button>
          <button type="button" className="icon-button soft" onClick={onOpenSettings} aria-label="打开设置">
            <Icon name="settings" size={21} />
          </button>
        </div>
      </header>

      <div className="home-streak-line">
        <span className="home-streak-pill"><Icon name="flame" size={14} filled /> {liveStreak} 天连续</span>
        <span className="home-dot-sep">·</span>
        <span>{data.xp || 0} XP</span>
        <span className="home-dot-sep">·</span>
        <span>学习 {Object.keys(data.days || {}).length} 天</span>
      </div>

      <section className="home-hero-card">
        <div className="home-hero-copy">
          <p className="home-hero-kicker">今日目标 · DAILY GOAL</p>
          <div className="home-hero-number">
            <strong>{xpToday}</strong>
            <span>/ {goal} XP</span>
          </div>
          <p className="home-hero-desc">
            {xpToday >= goal
              ? '今日目标已达成，锦上添花再来一篇。'
              : `再得 ${goal - xpToday} XP 就达标，默写一篇约 +3 XP。`}
          </p>
          <button type="button" className="home-hero-cta" onClick={startToday}>
            <Icon name="play" size={15} filled />
            {xpToday >= goal ? '继续学习' : '开始今日学习'}
          </button>
        </div>
        <ProgressRing value={percent} size={106} stroke={9}>
          <strong>{Math.round(percent * 100)}<small>%</small></strong>
          <span>今日</span>
        </ProgressRing>
      </section>

      <section className="card home-check-card">
        <SectionTitle action={<span className="muted tiny">{checklist.filter((item) => item.done).length} / {checklist.length} 完成</span>}>
          今日清单
        </SectionTitle>
        <div className="home-checklist">
          {checklist.map((item) => (
            <button type="button" key={item.id} className={`home-check-row ${item.done ? 'done' : ''}`} onClick={item.onClick}>
              <span className="home-check-icon">
                {item.done ? <Icon name="check" size={16} /> : <Icon name={item.icon} size={18} />}
              </span>
              <span className="home-check-copy">
                <span className="home-check-label">{item.label}</span>
                <span className="home-check-detail">{item.detail}</span>
              </span>
              <span className="home-check-track" aria-hidden="true">
                <span style={{ width: `${Math.round(clamp01(item.progress) * 100)}%` }} />
              </span>
              <Icon name="right" size={16} />
            </button>
          ))}
        </div>
      </section>

      {dailyClassic && (
        <section className="home-quote-card">
          <p className="home-quote-kicker">每日一句 · {dailyClassic.genre === '文' ? '古文' : '诗词'}</p>
          <div className="home-quote-line-row">
            <p className="home-quote-line">{dailyLine}</p>
            <SpeakButton text={dailyLine} small />
          </div>
          <p className="home-quote-meta">—— {dailyClassic.author}《{dailyClassic.title}》</p>
        </section>
      )}

      <section>
        <SectionTitle action={<span className="muted tiny">按「{stage}」筛选</span>}>六大模块</SectionTitle>
        <div className="home-module-grid">
          {modules.map((module) => (
            <button type="button" key={module.id} className="home-tile" onClick={module.onClick}>
              <span className={`home-tile-icon ${module.tint}`}><Icon name={module.icon} size={20} /></span>
              <span className="home-tile-title">{module.title}</span>
              <span className="home-tile-desc">{module.desc}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card home-week-card">
        <SectionTitle action={<span className="muted tiny">{weekTasks} 项 · {weekXp} XP</span>}>
          近 7 天学习节奏
        </SectionTitle>
        <div className="home-week-bars">
          {rhythm.map((day) => (
            <div
              key={day.day}
              className={`home-week-day ${day.day === today ? 'today' : ''}`}
              title={`${formatDay(day.day)} · ${day.count} 项 · ${day.xp} XP`}
            >
              <div className="home-week-bar-wrap">
                <span className="home-week-bar" style={{ height: `${Math.max(4, Math.round((day.xp / maxXp) * 44))}px` }} />
              </div>
              <span className="home-week-label">{weekdayChar(day.day)}</span>
            </div>
          ))}
        </div>
      </section>

      <p className="home-foot">一日不读口生，一日不写手生。</p>
    </div>
  );
}
