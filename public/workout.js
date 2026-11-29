import { createFigure } from './stickman.js';
import { $, esc, reduce, store, EASE, t, loadAll, loadFailed } from './data.js';

const D = await loadAll().catch(loadFailed);
const { EX, PLAN, dayById, todayIdx, nextIdx, items } = D;
const narrow = matchMedia('(max-width: 991px)');
const WATER_EVERY = 10 * 60 * 1000;
const ICON = {
  play: '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M6.5 4.5v11l9-5.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M6 4.5h2.8v11H6zM11.2 4.5H14v11h-2.8z" fill="currentColor"/></svg>',
  check: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="m4.5 10.5 3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

const urlDay = new URLSearchParams(location.search).get('day');
const state = { week: D.week, day: dayById(urlDay) ? urlDay : PLAN.schedule[nextIdx], idx: 0 };
const setsOf = (it) => it.sets ?? PLAN.weeks[state.week - 1].sets;
const current = () => items(dayById(state.day))[state.idx];

// ---- Session: survives reloads (phones reload tabs mid-workout) ------------
// { startedAt: ms|null while running, acc: ms banked while paused, sets: { "day:idx": n }, water: reminders shown }
let S = store.get('myg.session', null);
let restUntil = 0;
const save = () => store.set('myg.session', S);
const elapsed = () => (S ? S.acc + (S.startedAt ? Date.now() - S.startedAt : 0) : 0);
const done = (i) => (S?.sets[`${state.day}:${i}`]) || 0;
const fmt = (ms) => {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m).padStart(2, '0')) + `:${String(r).padStart(2, '0')}`;
};

function startSession() {
  if (!S) S = { acc: 0, startedAt: null, sets: {}, water: 0 };
  if (!S.startedAt) S.startedAt = Date.now();
  save();
  renderSession();
}
function pauseSession() {
  S.acc = elapsed();
  S.startedAt = null;
  save();
  renderSession();
}
function finishSession() {
  const ms = elapsed(), sets = Object.values(S.sets).reduce((a, b) => a + b, 0);
  if (ms >= 60_000 || sets) {
    const d = new Date(), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    store.set('myg.log', [...store.get('myg.log', []), { date, day: state.day, minutes: Math.round(ms / 60000), sets }]);
    toast(t('saved', { m: Math.round(ms / 60000), s: sets }), 3000);
  }
  S = null;
  restUntil = 0;
  store.set('myg.session', null);
  renderSession();
  renderList(false);
  renderStage(false);
}

$('#start').onclick = () => (S?.startedAt ? pauseSession() : startSession());
$('#finish').onclick = finishSession;

function renderSession() {
  const running = !!S?.startedAt;
  $('#start').textContent = t(running ? 'pause' : S ? 'resume' : 'start_session');
  $('#finish').hidden = !S;
  document.body.classList.toggle('running', running);
  tickClock();
}

// One clock for everything; times come from timestamps, so throttled background tabs stay correct.
function tickClock() {
  $('#clock').textContent = fmt(elapsed());
  const restLeft = restUntil - Date.now();
  $('#rest').hidden = restLeft <= 0;
  if (restLeft > 0) $('#rest').textContent = t('rest_timer', { t: fmt(restLeft + 999) });
  else if (restUntil) { restUntil = 0; toast(t('rest_over')); }
  if (S?.startedAt) {
    const due = Math.floor(elapsed() / WATER_EVERY);
    if (due > S.water) { S.water = due; save(); toast(t('water')); }
  }
}
setInterval(tickClock, 250);

// ---- Toast: 2 s, one at a time -----------------------------------------
const toastEl = $('#toast');
let toastTimer = 0;
function toast(msg, ms = 2000) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ---- Logging sets ---------------------------------------------------------
$('#log').onclick = () => {
  if (!S?.startedAt) startSession();
  const it = current(), key = `${state.day}:${state.idx}`, total = setsOf(it);
  if (done(state.idx) >= total) return;
  S.sets[key] = done(state.idx) + 1;
  save();
  const finished = S.sets[key] >= total;
  if (it.rest) restUntil = Date.now() + it.rest * 1000;
  renderList(false);
  if (finished && state.idx < items(dayById(state.day)).length - 1) select(state.idx + 1);
  else renderLog();
  tickClock();
};

function renderLog() {
  const it = current(), n = done(state.idx), total = setsOf(it);
  $('#dots').innerHTML = Array.from({ length: total }, (_, i) => `<li class="${i < n ? 'on' : ''}"></li>`).join('');
  $('#dots').setAttribute('aria-label', t('sets_done_aria', { n, t: total }));
  const btn = $('#log');
  btn.disabled = n >= total;
  btn.textContent = n >= total ? t('all_done') : t('log_set_n', { n: n + 1, t: total });
}

// ---- Stage figure with zoom lens -------------------------------------------
const figEl = $('#figure');
const figure = createFigure(figEl, { lens: $('#lens') });
let anim;
figure.onTick((ph) => { if (anim) $('#phase').textContent = t('phase', { label: anim.phases[ph], n: anim.tempo[ph] }); });

let wantPlay = !reduce, figVisible = false;
const playBtn = $('#play');
function syncPlay() {
  wantPlay && figVisible ? figure.play() : figure.pause();
  playBtn.innerHTML = wantPlay ? ICON.pause : ICON.play;
  playBtn.setAttribute('aria-label', t(wantPlay ? 'pause_anim' : 'play_anim'));
}
playBtn.onclick = () => { wantPlay = !wantPlay; syncPlay(); };
new IntersectionObserver(([e]) => { figVisible = e.isIntersecting; syncPlay(); }).observe(figEl);
$('#slow').onclick = (e) => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', on);
  figure.speed(on ? 0.4 : 1);
};

// ---- Controls --------------------------------------------------------------
const weeksEl = $('#weeks'), daysEl = $('#days'), list = $('#list');
weeksEl.style.setProperty('--n', PLAN.weeks.length);
weeksEl.innerHTML = PLAN.weeks.map((_, i) => `<button type="button" data-v="${i + 1}">${t('week_n', { n: i + 1 })}</button>`).join('');
daysEl.style.setProperty('--n', PLAN.days.length);
daysEl.innerHTML = PLAN.days.map((d) => `<button type="button" data-v="${d.id}"${d.meme ? ' class="meme"' : ''}><span>${d.dow}</span><small>${esc(d.name)}</small></button>`).join('');

function press(group, value) {
  group.querySelectorAll('button').forEach((b, i) => {
    const on = b.dataset.v === String(value);
    b.setAttribute('aria-pressed', on);
    if (on) group.style.setProperty('--i', i);
  });
}

weeksEl.onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  state.week = +b.dataset.v;
  store.set('myg.week', state.week);
  press(weeksEl, state.week);
  renderList(false);
  renderStage(true);
};
daysEl.onclick = (e) => {
  const b = e.target.closest('button');
  if (!b || b.dataset.v === state.day) return;
  state.day = b.dataset.v;
  state.idx = 0;
  history.replaceState(null, '', `?day=${state.day}`);
  renderDay();
};
list.onclick = (e) => {
  const b = e.target.closest('.ex');
  if (!b) return;
  select(+b.dataset.i);
  if (narrow.matches) $('#stage').scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
};
$('#prev').onclick = () => select(state.idx - 1);
$('#next').onclick = () => select(state.idx + 1);

function select(i) {
  if (i < 0 || i >= items(dayById(state.day)).length || i === state.idx) return;
  state.idx = i;
  list.querySelectorAll('.ex').forEach((b, j) => b.setAttribute('aria-pressed', j === i));
  renderStage(true);
}

// ---- Render ----------------------------------------------------------------
function renderDay() {
  const d = dayById(state.day);
  press(daysEl, d.id);
  $('#day-title').innerHTML = `${d.dow} · ${d.meme ? `<mark>${esc(d.name)}</mark>` : esc(d.name)}`;
  const offToday = !dayById(PLAN.schedule[todayIdx]) && d.id === PLAN.schedule[nextIdx];
  $('#day-sub').textContent = `${d.focus} · ${t('about_min', { n: d.minutes })}` + (offToday ? ` · ${t('off_today')}` : '');
  document.body.classList.toggle('leg-day', !!d.meme);
  renderList(true);
  renderStage(false);
}

function renderList(animate) {
  let n = 0;
  list.innerHTML = items(dayById(state.day)).map((it, i) => {
    const total = setsOf(it), k = done(i), complete = k >= total;
    return `<li><button type="button" class="ex${complete ? ' done' : ''}" data-i="${i}" aria-pressed="${i === state.idx}">
      <span class="n">${complete ? ICON.check : it.warmup ? t('wu') : ++n}</span>
      <span class="name">${esc(EX[it.ex].name)}</span>
      <span class="meta">${k ? t('sets_progress', { n: k, t: total }) : `${total} × ${esc(it.reps)}`} · ${esc(it.warmup ? it.note : t('rest_s', { n: it.rest }))}</span>
    </button></li>`;
  }).join('');
  if (animate && !reduce) {
    const delays = [0, 35, 65, 90, 110, 125, 135];
    [...list.children].forEach((li, i) => li.animate(
      [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 320, delay: delays[i] ?? 140, easing: EASE, fill: 'backwards' },
    ));
  }
}

function renderStage(animate) {
  const it = current(), ex = EX[it.ex], wk = PLAN.weeks[state.week - 1];
  anim = ex.anim;
  $('#ex-name').textContent = ex.name;
  $('#ex-tags').innerHTML = ex.muscles.map((m) => `<li>${esc(m)}</li>`).join('');
  $('#focus-cue').innerHTML = `<strong>${t('zoom')}</strong> ${esc(ex.focus.cue)}`;
  $('#facts').innerHTML = `
    <div><dt>${t('f_sets')}</dt><dd>${setsOf(it)} × ${esc(it.reps)}</dd></div>
    <div><dt>${t('f_rest')}</dt><dd>${it.warmup ? t('f_none') : `${it.rest} s`}</dd></div>
    <div><dt>${t('f_stop')}</dt><dd>${it.warmup ? t('f_easy') : t('reps_left', { n: wk.rir })}</dd></div>`;
  $('#cues').innerHTML = ex.cues.map((c) => `<li>${esc(c)}</li>`).join('');
  $('#back').textContent = ex.back;
  $('#prev').disabled = state.idx === 0;
  $('#next').disabled = state.idx === items(dayById(state.day)).length - 1;
  figure.set({ ...ex.anim, focus: ex.focus });
  if (!wantPlay) figure.show(1); // paused or reduced motion: the end position says more than the start
  renderLog();
  if (animate) {
    const kf = reduce
      ? [{ opacity: 0.4 }, { opacity: 1 }]
      : [{ opacity: 0.35, filter: 'blur(3px)' }, { opacity: 1, filter: 'blur(0)' }];
    document.querySelectorAll('.fade').forEach((el) => el.animate(kf, { duration: 240, easing: EASE }));
  }
}

press(weeksEl, state.week);
renderDay();
renderSession();
syncPlay();
