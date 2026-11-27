import { useEffect, useMemo, useState } from 'react';
import { classics } from './data/classics.js';
import { addDays, dayKey, EMPTY_DAY } from './utils.js';

const STORAGE_KEY = 'chinese-study-v1';

// 古诗文默写间隔复习：答对进盒、答错回盒 1，第 1–4 盒分别隔 1/3/7/21 天。
export const REVIEW_INTERVALS = { 1: 1, 2: 3, 3: 7, 4: 21 };
export const MAX_BOX = 4;

// 错题本模块枚举（module 字段取值），页面展示名与这里一一对应。
export const MISTAKE_MODULES = {
  classics: '古诗文',
  textbooks: '课文',
  basics: '基础题',
  reading: '语篇阅读',
  books: '名著',
  exam: '模拟卷',
  other: '其他',
};

const MAX_EXAM_HISTORY = 30;

const initialData = {
  version: 1,
  settings: {
    stage: '全部', // 学段筛选：全部 / 初中 / 高中
    dailyGoal: 30, // 每日 XP 目标，决定首页进度环
  },
  xp: 0,
  streak: 0,
  lastStudy: null,
  days: {},           // dayKey -> { dictation, practice, reading, writing, exam, xp }
  classicProgress: {}, // classics id -> { box, due, seen, right, wrong, last }
  mistakes: [],        // 错题本，见 sanitizeMistakes 的字段契约
  drafts: {},          // prompts id -> { text, updated }
  writingDone: {},     // prompts id -> { at, words }
  examHistory: [],     // 模拟卷成绩，最新在后，最多保留 MAX_EXAM_HISTORY 条
};

// 错题条目清洗：字段兜底 + 按 id 去重（保留首条）。id 由页面按
// 「module:sourceId[:定位]」约定生成，见 docs/schema.md「应用层契约」。
function sanitizeMistakes(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const item of list) {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push({
      id: item.id,
      module: typeof item.module === 'string' && item.module ? item.module : 'other',
      qtype: typeof item.qtype === 'string' && item.qtype ? item.qtype : '未分类',
      sourceId: typeof item.sourceId === 'string' ? item.sourceId : '',
      stem: typeof item.stem === 'string' ? item.stem : '',
      answer: typeof item.answer === 'string' ? item.answer : '',
      explain: typeof item.explain === 'string' ? item.explain : '',
      added: typeof item.added === 'string' && item.added ? item.added : dayKey(),
      mastered: item.mastered === true,
      masteredAt: typeof item.masteredAt === 'string' ? item.masteredAt : null,
      redoCount: Number.isFinite(item.redoCount) ? item.redoCount : 0,
      lastResult: item.lastResult === 'right' ? 'right' : item.lastResult === 'wrong' ? 'wrong' : null,
      lastAt: typeof item.lastAt === 'string' ? item.lastAt : null,
    });
  }
  return result;
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialData;
    const parsed = JSON.parse(raw);
    return {
      ...initialData,
      ...parsed,
      settings: { ...initialData.settings, ...(parsed.settings || {}) },
      days: parsed.days && typeof parsed.days === 'object' ? parsed.days : {},
      classicProgress: parsed.classicProgress && typeof parsed.classicProgress === 'object' ? parsed.classicProgress : {},
      mistakes: sanitizeMistakes(parsed.mistakes),
      drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
      writingDone: parsed.writingDone && typeof parsed.writingDone === 'object' ? parsed.writingDone : {},
      examHistory: Array.isArray(parsed.examHistory) ? parsed.examHistory : [],
    };
  } catch {
    return initialData;
  }
}

// 记一笔当日活动：days[今天] 累计数量与 XP，并维护连续学习天数。
function addActivity(state, activity, amount, xp) {
  const today = dayKey();
  const day = { ...EMPTY_DAY, ...(state.days[today] || {}) };
  day[activity] = (day[activity] || 0) + amount;
  day.xp = (day.xp || 0) + xp;
  let streak = state.streak;
  if (state.lastStudy !== today) {
    streak = state.lastStudy === addDays(today, -1) ? state.streak + 1 : 1;
  }
  return {
    ...state,
    days: { ...state.days, [today]: day },
    xp: (state.xp || 0) + xp,
    streak,
    lastStudy: today,
  };
}

export function useStudy() {
  const [data, setData] = useState(loadData);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // 无痕窗口等场景 localStorage 可能不可用；会话内仍可正常使用。
    }
  }, [data]);

  // 通用记账：页面自由累计（如训练答对答错、阅读自测）。
  function record(activity, amount = 1, xp = 0) {
    if (!activity || amount <= 0) return;
    setData((prev) => addActivity(prev, activity, amount, xp));
  }

  // 古诗文默写间隔复习。grade: 'again' 答错回盒 1（隔 0 天）、
  // 'hard' 模糊留在原盒（隔 1 天）、'good' 掌握进盒（1/3/7/21 天）。
  function gradeClassic(classicId, grade) {
    if (!classicId) return;
    setData((prev) => {
      const today = dayKey();
      const previous = prev.classicProgress[classicId] || { box: 0, seen: 0, right: 0, wrong: 0 };
      let box = previous.box || 0;
      let due = today;
      let xp = 3;
      if (grade === 'again') {
        box = 1;
        due = today;
        xp = 1;
      } else if (grade === 'hard') {
        box = Math.max(1, Math.min(MAX_BOX, box));
        due = addDays(today, 1);
        xp = 2;
      } else {
        box = Math.min(MAX_BOX, (previous.box || 0) + 1);
        due = addDays(today, REVIEW_INTERVALS[box] || 1);
        xp = 3;
      }
      const progress = {
        box,
        due,
        seen: (previous.seen || 0) + 1,
        right: (previous.right || 0) + (grade === 'again' ? 0 : 1),
        wrong: (previous.wrong || 0) + (grade === 'again' ? 1 : 0),
        last: today,
      };
      const next = addActivity(prev, 'dictation', 1, xp);
      return { ...next, classicProgress: { ...prev.classicProgress, [classicId]: progress } };
    });
  }

  // 错题本：新增或把重复答错的题打回待攻克。id 重复即视为同一题再次做错。
  function addMistake(entry) {
    setData((prev) => {
      const id = entry && typeof entry.id === 'string' ? entry.id.trim() : '';
      const stem = entry && typeof entry.stem === 'string' ? entry.stem.trim() : '';
      if (!id || !stem) return prev;
      const today = dayKey();
      const patch = {
        module: typeof entry.module === 'string' && entry.module ? entry.module : 'other',
        qtype: typeof entry.qtype === 'string' && entry.qtype ? entry.qtype : '未分类',
        sourceId: typeof entry.sourceId === 'string' ? entry.sourceId : '',
        stem,
        answer: typeof entry.answer === 'string' ? entry.answer : '',
        explain: typeof entry.explain === 'string' ? entry.explain : '',
      };
      if (prev.mistakes.some((item) => item.id === id)) {
        return {
          ...prev,
          mistakes: prev.mistakes.map((item) => (
            item.id === id
              ? { ...item, ...patch, mastered: false, masteredAt: null, lastResult: 'wrong', lastAt: today }
              : item
          )),
        };
      }
      const mistake = {
        id,
        ...patch,
        added: today,
        mastered: false,
        masteredAt: null,
        redoCount: 0,
        lastResult: 'wrong',
        lastAt: today,
      };
      return { ...prev, mistakes: [...prev.mistakes, mistake] };
    });
  }

  // 标记掌握 / 取消掌握（再次点击切换）。首次标记计入当日活动并 +2 XP。
  function masterMistake(id) {
    setData((prev) => {
      const target = prev.mistakes.find((item) => item.id === id);
      if (!target) return prev;
      const today = dayKey();
      if (target.mastered) {
        return {
          ...prev,
          mistakes: prev.mistakes.map((item) => (
            item.id === id ? { ...item, mastered: false, masteredAt: null } : item
          )),
        };
      }
      const next = addActivity(prev, 'practice', 0, 2);
      return {
        ...next,
        mistakes: next.mistakes.map((item) => (
          item.id === id ? { ...item, mastered: true, masteredAt: today } : item
        )),
      };
    });
  }

  // 重做错题：ok 为 true 记答对（+3 XP），否则记答错（+1 XP）并把已掌握标记打回。
  function redoMistake(id, ok) {
    setData((prev) => {
      const target = prev.mistakes.find((item) => item.id === id);
      if (!target) return prev;
      const today = dayKey();
      const next = addActivity(prev, 'practice', 1, ok ? 3 : 1);
      return {
        ...next,
        mistakes: next.mistakes.map((item) => (
          item.id === id
            ? {
              ...item,
              redoCount: (item.redoCount || 0) + 1,
              lastResult: ok ? 'right' : 'wrong',
              lastAt: today,
              mastered: ok ? item.mastered : false,
              masteredAt: ok ? item.masteredAt : null,
            }
            : item
        )),
      };
    });
  }

  function removeMistake(id) {
    setData((prev) => ({ ...prev, mistakes: prev.mistakes.filter((item) => item.id !== id) }));
  }

  // 作文练笔草稿：页面输入时防抖调用，updated 为完整时间戳便于显示「刚刚保存」。
  function saveDraft(promptId, text) {
    const key = typeof promptId === 'string' && promptId ? promptId : '';
    if (!key) return;
    setData((prev) => ({
      ...prev,
      drafts: { ...prev.drafts, [key]: { text: typeof text === 'string' ? text : '', updated: new Date().toISOString() } },
    }));
  }

  // 完成一篇练笔：首次 +20 XP 并计入当日 writing。
  function markWriting(promptId, wordCount) {
    if (!promptId) return;
    setData((prev) => {
      const previous = prev.writingDone[promptId];
      const isNew = !previous;
      let next = isNew ? addActivity(prev, 'writing', 1, 20) : prev;
      next = {
        ...next,
        writingDone: {
          ...prev.writingDone,
          [promptId]: { at: dayKey(), words: Number.isFinite(wordCount) ? wordCount : 0 },
        },
      };
      return next;
    });
  }

  // 模拟卷交卷：追加成绩（最多保留 MAX_EXAM_HISTORY 条）并 +30 XP。
  // result: { examId, name, stage, total, score, sections?, durationUsed? }
  function recordExam(result) {
    setData((prev) => {
      if (!result || typeof result.examId !== 'string' || !result.examId) return prev;
      const entry = {
        examId: result.examId,
        name: typeof result.name === 'string' && result.name ? result.name : result.examId,
        stage: result.stage === '高考' ? '高考' : '中考',
        total: Number.isFinite(result.total) ? result.total : 0,
        score: Number.isFinite(result.score) ? result.score : 0,
        sections: Array.isArray(result.sections)
          ? result.sections.filter((s) => s && typeof s.name === 'string').map((s) => ({
            name: s.name,
            score: Number.isFinite(s.score) ? s.score : 0,
            total: Number.isFinite(s.total) ? s.total : 0,
          }))
          : [],
        durationUsed: Number.isFinite(result.durationUsed) ? result.durationUsed : null,
        at: dayKey(),
      };
      const next = addActivity(prev, 'exam', 1, 30);
      return { ...next, examHistory: [...prev.examHistory, entry].slice(-MAX_EXAM_HISTORY) };
    });
  }

  function updateSettings(patch) {
    setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  }

  // 清除学习记录只保留设置；进度、错题本、草稿与成绩全部清空。
  function resetProgress() {
    setData((prev) => ({
      ...initialData,
      settings: prev.settings,
    }));
  }

  const today = dayKey();
  const todayData = data.days[today] || EMPTY_DAY;
  const liveStreak = useMemo(() => {
    if (!data.lastStudy) return 0;
    if (data.lastStudy === today || data.lastStudy === addDays(today, -1)) return data.streak;
    return 0;
  }, [data.lastStudy, data.streak, today]);

  return {
    data,
    todayData,
    liveStreak,
    record,
    gradeClassic,
    addMistake,
    masterMistake,
    redoMistake,
    removeMistake,
    saveDraft,
    markWriting,
    recordExam,
    updateSettings,
    resetProgress,
  };
}

// 近 7 天学习节奏（旧 → 新，含今天）：[{ day, count, xp }]。
export function weekRhythm(days, today = dayKey()) {
  const result = [];
  for (let i = 6; i >= 0; i -= 1) {
    const day = addDays(today, -i);
    const info = { ...EMPTY_DAY, ...(days && days[day] ? days[day] : {}) };
    const count = info.dictation + info.practice + info.reading + info.writing + info.exam;
    result.push({ day, count, xp: info.xp || 0 });
  }
  return result;
}

// 古诗文默写队列：到期未复习的在前（按 due 升序），其后是没学过的新篇目。
export function buildDictationQueue(data, limit = 8) {
  const today = dayKey();
  const due = [];
  const fresh = [];
  const pool = Array.isArray(classics) ? classics : [];
  for (const item of pool) {
    const progress = data.classicProgress[item.id];
    if (!progress) fresh.push(item);
    else if (progress.due <= today) due.push({ item, due: progress.due });
  }
  due.sort((a, b) => a.due.localeCompare(b.due));
  return [...due.map((entry) => entry.item), ...fresh].slice(0, Math.max(limit, 1));
}

// 古诗文默写统计：total 全部篇目 / fresh 未学 / due 今日到期 / learning 在学 / mastered 已过满盒。
export function classicCounts(data) {
  const today = dayKey();
  let fresh = 0;
  let due = 0;
  let learning = 0;
  let mastered = 0;
  const pool = Array.isArray(classics) ? classics : [];
  for (const item of pool) {
    const progress = data.classicProgress[item.id];
    if (!progress) fresh += 1;
    else {
      if (progress.due <= today) due += 1;
      if (progress.box >= MAX_BOX) mastered += 1;
      else learning += 1;
    }
  }
  return { total: pool.length, fresh, due, learning, mastered };
}

// 错题筛选：按 module / qtype 归类过滤，includeMastered 控制是否包含已掌握。
export function filterMistakes(mistakes, { module: moduleFilter, qtype, includeMastered = true } = {}) {
  if (!Array.isArray(mistakes)) return [];
  return mistakes.filter((item) => {
    if (!includeMastered && item.mastered) return false;
    if (moduleFilter && item.module !== moduleFilter) return false;
    if (qtype && item.qtype !== qtype) return false;
    return true;
  });
}

export function mistakeStats(data) {
  const list = Array.isArray(data.mistakes) ? data.mistakes : [];
  const mastered = list.filter((item) => item.mastered).length;
  return { total: list.length, open: list.length - mastered, mastered };
}

// 错题按「模块 × 题型」二维分组：[{ module, qtype, count, items }]。
export function groupMistakes(mistakes) {
  if (!Array.isArray(mistakes)) return [];
  const map = new Map();
  for (const item of mistakes) {
    const key = `${item.module}|${item.qtype}`;
    if (!map.has(key)) map.set(key, { module: item.module, qtype: item.qtype, count: 0, items: [] });
    const group = map.get(key);
    group.count += 1;
    group.items.push(item);
  }
  return [...map.values()].sort((a, b) => (
    a.module.localeCompare(b.module) || a.qtype.localeCompare(b.qtype)
  ));
}

// 一套模拟卷的历史成绩：{ attempts, best, last, all }。
export function examStats(data, examId) {
  const all = (Array.isArray(data.examHistory) ? data.examHistory : []).filter((item) => item.examId === examId);
  const best = all.reduce((acc, item) => (item.score > (acc ? acc.score : -1) ? item : acc), null);
  return { attempts: all.length, best, last: all.length ? all[all.length - 1] : null, all };
}
