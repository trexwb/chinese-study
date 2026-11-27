export const DAY_MS = 86400000;

export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return dayKey(date);
}

const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function formatDateCn(date = new Date()) {
  return `${date.getMonth() + 1}月${date.getDate()}日 · ${weekdays[date.getDay()]}`;
}

// 把「2026-11-28」格式化为「11月28日 · 周六」，非法 key 原样返回。
export function formatDay(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return key || '';
  const [y, m, d] = key.split('-').map(Number);
  return formatDateCn(new Date(y, m - 1, d));
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

// 中文朗读：优先 zh-CN 语音，离线时由系统内置中文语音兜底。
export function speak(text, rate = 0.92) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  if (!text) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(String(text));
    utterance.lang = 'zh-CN';
    utterance.rate = rate;
    utterance.pitch = 1;
    const voices = window.speechSynthesis.getVoices();
    const chinese = voices.find((voice) => /^zh[-_]CN/i.test(voice.lang))
      || voices.find((voice) => /^zh/i.test(voice.lang));
    if (chinese) utterance.voice = chinese;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeak() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

// 作文字数：按作文稿纸口径，去掉空白后的全部字符（含标点）都计数。
export function countChars(text) {
  if (typeof text !== 'string') return 0;
  return text.replace(/\s+/g, '').length;
}

// 纯汉字数（不含标点、字母、数字），用于粗略估算「真正写了多少字」。
export function countHanzi(text) {
  if (typeof text !== 'string') return 0;
  return (text.match(/[\u4e00-\u9fff]/g) || []).length;
}

export function clamp01(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// 每日清单的固定活动槽位：dictation 古诗文默写 / practice 专项训练与错题 / reading 阅读自测 / writing 作文 / exam 模拟卷 / xp 当日经验值。
export const EMPTY_DAY = { dictation: 0, practice: 0, reading: 0, writing: 0, exam: 0, xp: 0 };
