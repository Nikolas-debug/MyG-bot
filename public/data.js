// Shared by the home and workout pages: i18n, data loading and plan helpers.
export const $ = (s) => document.querySelector(s);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';

// ---- i18n: build.mjs writes { lang, overlay, t } into each page --------------
const I18N = JSON.parse(document.getElementById('i18n').textContent);
export const LANG = I18N.lang;
export const DOW = I18N.t.dow;
const plural = new Intl.PluralRules(LANG);
export function t(key, vars = {}) {
  let s = I18N.t[key];
  if (s == null) return key;
  if (typeof s === 'object') s = s[plural.select(vars.n ?? 0)] ?? s.other;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

// Remember the language for the root redirect, and keep ?day= when switching.
document.cookie = `lang=${location.pathname.split('/')[1]}; path=/; max-age=31536000; SameSite=Lax`;
const sw = document.querySelector('.lang-switch');
if (sw) sw.addEventListener('click', () => { sw.search = location.search; });

// localStorage can throw (private mode, quota): never let it break the page.
export const store = {
  get(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

async function load(name) {
  const r = await fetch(`/data/${name}`);
  if (!r.ok) throw new Error(`/data/${name}: HTTP ${r.status}`);
  return r.json();
}

// Overlay merge: objects merge, arrays of objects merge by index, an object over an array merges by item id.
export function merge(target, src) {
  for (const k of Object.keys(src)) {
    const a = target[k], b = src[k];
    const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
    if (Array.isArray(a) && obj(b)) a.forEach((x) => b[x.id] && merge(x, b[x.id]));
    else if (Array.isArray(a) && Array.isArray(b) && b.every(obj)) b.forEach((x, i) => a[i] && merge(a[i], x));
    else if (obj(a) && obj(b)) merge(a, b);
    else target[k] = b;
  }
  return target;
}

export async function loadAll() {
  const [EX, PLAN, ME, tr] = await Promise.all([
    load('exercises.json'), load('program.json'), load('profile.json'), I18N.overlay ? load(I18N.overlay) : {},
  ]);
  if (tr.exercises) merge(EX, tr.exercises);
  if (tr.program) merge(PLAN, tr.program);
  if (tr.profile) merge(ME, tr.profile);
  const dayById = (id) => PLAN.days.find((d) => d.id === id);
  const todayIdx = (new Date().getDay() + 6) % 7; // Mon = 0
  let nextIdx = todayIdx;
  while (!dayById(PLAN.schedule[nextIdx])) nextIdx = (nextIdx + 1) % 7;
  const w = store.get('myg.week', 1);
  return {
    EX, PLAN, ME, dayById, todayIdx, nextIdx,
    week: Number.isInteger(w) && w >= 1 && w <= PLAN.weeks.length ? w : 1,
    items: (d) => [...d.warmup.map((x) => ({ ...x, tag: 'wu' })), ...d.items, ...(d.cooldown ?? []).map((x) => ({ ...x, tag: 'cd' }))],
  };
}

export function loadFailed(err) {
  const box = document.createElement('p');
  box.className = 'load-error';
  box.textContent = t('load_error');
  document.querySelector('main').prepend(box);
  throw err;
}
