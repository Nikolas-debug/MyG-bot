import { createFigure, fitBox } from './stickman.js';
import { $, esc, reduce, store, DOW, LANG, t, loadAll, loadFailed } from './data.js';

const D = await loadAll().catch(loadFailed);
const { EX, PLAN, ME, dayById, todayIdx } = D;

// ---- Profile -------------------------------------------------------------
const bmi = (ME.weightKg / (ME.heightCm / 100) ** 2).toLocaleString(LANG, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
$('#profile').innerHTML = [
  ['weight', `${ME.weightKg} kg`], ['height', `${ME.heightCm} cm`], ['bmi', bmi], ['age', ME.ageRange],
  ['off', t('years', { n: ME.inactiveYears })], ['goal', ME.goal], ['days', t('per_week', { n: ME.daysPerWeek })], ['watch', ME.watch.join(', ')],
].map(([k, v]) => `<dt>${t(`p_${k}`)}</dt><dd${k === 'watch' ? ' class="watch"' : ''}>${esc(v)}</dd>`).join('');

// ---- Sticker: a random exercise from the program, fitted to the circle -----
const pool = [...new Set(PLAN.days.flatMap((d) => d.items.map((it) => it.ex)))];
const pick = EX[pool[Math.floor(Math.random() * pool.length)]].anim;
const sticker = createFigure($('.sticker svg'), { viewBox: fitBox(pick) });
sticker.set(pick);
if (reduce) sticker.show(1);
else new IntersectionObserver(([e]) => (e.isIntersecting ? sticker.play() : sticker.pause())).observe($('.sticker'));

// ---- Weeks: tap the week you're on --------------------------------------
let week = D.week;
const tiers = $('#tiers');
tiers.innerHTML = PLAN.weeks.map((w, i) => `
  <li><button type="button" class="tier" data-w="${i + 1}">
    <span class="tier-h">${t('week_n', { n: i + 1 })}<span class="now-tag">${t('current')}</span></span>
    <span class="big">${t('n_sets', { n: w.sets })}</span>
    <span class="rir">${t('rir', { n: w.rir })}</span>
    <span class="note">${esc(w.note)}</span>
  </button></li>`).join('');
const markWeek = () => tiers.querySelectorAll('.tier').forEach((t) => {
  const on = +t.dataset.w === week;
  t.classList.toggle('now', on);
  t.setAttribute('aria-pressed', on);
});
tiers.onclick = (e) => {
  const t = e.target.closest('.tier');
  if (!t) return;
  week = +t.dataset.w;
  store.set('myg.week', week);
  markWeek();
};
markWeek();

// ---- Schedule ------------------------------------------------------------
$('#schedule').innerHTML = PLAN.schedule.map((id, i) => {
  const d = dayById(id), today = i === todayIdx ? `<span class="tag">${t('today')}</span>` : '';
  if (!d) return `<li><span class="d">${DOW[i]}</span><span class="what">${t('rest_day')}</span>${today}</li>`;
  const name = d.meme ? `<mark>${esc(d.name)}</mark><span class="never">${t('never_skip')}</span>` : esc(d.name);
  return `<li class="train${i === todayIdx ? ' today' : ''}"><a href="workout.html?day=${d.id}"><span class="d">${DOW[i]}</span><span class="what">${name}</span>${today}</a></li>`;
}).join('');
$('#rules').innerHTML = PLAN.rules.map((r) => `<div><dt>${esc(r.title)}</dt><dd>${esc(r.text)}</dd></div>`).join('');

// ---- Membership ----------------------------------------------------------
const form = $('#mem-form'), view = $('#mem-view');
const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
// Same day-of-month n months later; clamps Jan 31 -> Feb 28 instead of overflowing into March.
function addMonths(date, n) {
  const r = new Date(date.getFullYear(), date.getMonth() + n, 1);
  r.setDate(Math.min(date.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate()));
  return r;
}

function renderMembership() {
  const mem = store.get('myg.membership', null);
  form.hidden = !!mem;
  view.hidden = !mem;
  if (!mem) { form.elements.currency.value = t('currency'); return; }
  const money = new Intl.NumberFormat(LANG, { style: 'currency', currency: mem.currency, maximumFractionDigits: mem.currency === 'COP' ? 0 : 2 });
  const start = parseDay(mem.start), today = new Date();
  today.setHours(0, 0, 0, 0);
  let paid = 1;
  while (addMonths(start, paid * mem.period) <= today) paid++;
  const next = addMonths(start, paid * mem.period);
  const daysLeft = Math.round((next - today) / 864e5);
  const logged = store.get('myg.log', []).filter((s) => parseDay(s.date) >= start).length;
  const spent = paid * mem.price;
  const planned = mem.price / (mem.period * (ME.daysPerWeek * 52 / 12));
  $('#mem-stats').innerHTML = `
    <div class="mem-next"><dt>${t('next_payment')}</dt><dd>${next.toLocaleDateString(LANG, { day: 'numeric', month: 'short', year: 'numeric' })}</dd><dd class="sub">${t('days_left', { n: daysLeft })} · ${money.format(mem.price)}</dd></div>
    <div><dt>${t('per_month')}</dt><dd>${money.format(mem.price / mem.period)}</dd></div>
    <div><dt>${t('spent')}</dt><dd>${money.format(spent)}</dd></div>
    <div><dt>${t('per_planned')}</dt><dd>${money.format(planned)}</dd></div>
    <div><dt>${t('per_logged')}</dt><dd>${logged ? money.format(spent / logged) : `<span class="muted">${t('log_first')}</span>`}</dd></div>`;
}

form.onsubmit = (e) => {
  e.preventDefault();
  const f = new FormData(form), price = Number(f.get('price'));
  if (!(price >= 0) || !f.get('start')) return;
  store.set('myg.membership', { price, currency: f.get('currency'), period: Number(f.get('period')), start: f.get('start') });
  renderMembership();
  $('#mem-edit').focus();
};
$('#mem-edit').onclick = () => {
  const mem = store.get('myg.membership', null);
  if (mem) for (const k of ['price', 'currency', 'period', 'start']) form.elements[k].value = mem[k];
  form.hidden = false;
  view.hidden = true;
  form.elements.price.focus();
};
renderMembership();
