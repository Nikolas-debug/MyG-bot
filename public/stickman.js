// Stick-figure renderer. Poses live in data/exercises.json (anim.a <-> anim.b); format in CLAUDE.md.
const L = { torso: 42, neck: 4, head: 9, upper: 24, fore: 22, thigh: 32, shin: 32 };
const NS = 'http://www.w3.org/2000/svg';
const RAD = Math.PI / 180;
const HOLD = { db: 5.5, kb: 7.5, grip: 3.5 };
const LENS_R = 24; // half-size of the zoomed area, in figure units
let uid = 0;
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const ease = (x) => (1 - Math.cos(Math.PI * x)) / 2;
const f = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
const shoulder = (p) => [p.hip[0] + L.torso * Math.sin(p.torso * RAD), p.hip[1] - L.torso * Math.cos(p.torso * RAD)];

// Move a hand/foot around its (moving) root on an arc instead of a straight line.
function arc(a, b, ra, rb, r, t) {
  const aa = Math.atan2(a[1] - ra[1], a[0] - ra[0]);
  const d = Math.atan2(b[1] - rb[1], b[0] - rb[0]) - aa;
  const ang = aa + Math.atan2(Math.sin(d), Math.cos(d)) * t;
  const len = lerp(Math.hypot(a[0] - ra[0], a[1] - ra[1]), Math.hypot(b[0] - rb[0], b[1] - rb[1]), t);
  return [r[0] + len * Math.cos(ang), r[1] + len * Math.sin(ang)];
}

// Two-bone IK. s = +1 bends the joint clockwise on screen, -1 counter-clockwise.
function ik(root, target, a, b, s) {
  const dx = target[0] - root[0], dy = target[1] - root[1];
  const d = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(a - b) + 0.01), a + b - 0.01);
  const ang = Math.atan2(dy, dx) + s * Math.acos((a * a + d * d - b * b) / (2 * a * d));
  const j = [root[0] + a * Math.cos(ang), root[1] + a * Math.sin(ang)];
  const ex = target[0] - j[0], ey = target[1] - j[1], e = Math.hypot(ex, ey) || 1;
  return [j, [j[0] + (b * ex) / e, j[1] + (b * ey) / e]];
}

export function poseAt(anim, t) {
  const { a: A, b: B } = anim;
  const p = { hip: mix(A.hip, B.hip, t), torso: lerp(A.torso, B.torso, t) };
  const S = shoulder(p);
  const ends = (key, ra, rb, r) => A[key].map((v, i) => (anim.arc ? arc(v, B[key][i], ra, rb, r, t) : mix(v, B[key][i], t)));
  const hands = ends('hands', shoulder(A), shoulder(B), S);
  const feet = ends('feet', A.hip, B.hip, p.hip);
  const bend = anim.bend || (anim.view === 'front' ? [-1, 1, 1, -1] : [1, 1, -1, -1]);
  const P = {
    H: p.hip, S,
    spine: lerp(A.spine || 0, B.spine || 0, t),
    head: lerp(A.head || 0, B.head || 0, t),
    arms: hands.map((h, i) => ik(S, h, L.upper, L.fore, bend[i])),
    legs: feet.map((ft, i) => ik(p.hip, ft, L.thigh, L.shin, bend[2 + i])),
  };
  // Torso is a quadratic curve: spine > 0 bulges toward the back (rounded), < 0 toward the belly.
  const [hx, hy] = P.H, [sx, sy] = P.S;
  const len = Math.hypot(sx - hx, sy - hy), ux = (sx - hx) / len, uy = (sy - hy) / len;
  P.C = [(hx + sx) / 2 + uy * P.spine * 2, (hy + sy) / 2 - ux * P.spine * 2];
  const tl = Math.hypot(sx - P.C[0], sy - P.C[1]), tx = (sx - P.C[0]) / tl, ty = (sy - P.C[1]) / tl;
  const c = Math.cos(P.head * RAD), s = Math.sin(P.head * RAD), k = L.neck + L.head;
  P.headC = [sx + k * (c * tx - s * ty), sy + k * (s * tx + c * ty)];
  return P;
}

// Point the zoom lens follows. Near-side limb.
export function jointAt(P, name) {
  return { hip: P.H, shoulder: P.S, knee: P.legs[1][0], foot: P.legs[1][1], elbow: P.arms[1][0], hand: P.arms[1][1], head: P.headC }[name]
    ?? [0.25 * P.H[0] + 0.5 * P.C[0] + 0.25 * P.S[0], 0.25 * P.H[1] + 0.5 * P.C[1] + 0.25 * P.S[1]]; // spine midpoint
}

// Square viewBox that fits the whole movement (used by the round sticker).
export function fitBox(anim, pad = 12) {
  const xs = [], ys = [];
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const P = poseAt(anim, t);
    for (const [x, y] of [P.H, P.S, ...P.arms.flat(), ...P.legs.flat()]) { xs.push(x); ys.push(y); }
    xs.push(P.headC[0] - L.head, P.headC[0] + L.head); ys.push(P.headC[1] - L.head);
  }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.max(x1 - x0, y1 - y0) + pad * 2;
  return `${((x0 + x1 - s) / 2).toFixed(1)} ${((y0 + y1 - s) / 2).toFixed(1)} ${s.toFixed(1)} ${s.toFixed(1)}`;
}

const torsoD = (P) => `M${f(P.H)}Q${f(P.C)} ${f(P.S)}`;
const limbD = (root, [j, e]) => `M${f(root)}L${f(j)}L${f(e)}`;

function el(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent.append(e);
  return e;
}

// opts.viewBox: crop; opts.lens: an <svg> that shows a zoomed view of anim.focus.at
export function createFigure(svg, opts = {}) {
  const id = `sm-${++uid}`;
  let anim, parts, elapsed = 0, last = 0, speed = 1, raf = 0, phaseNow = -1, tick = () => {};

  function build() {
    svg.replaceChildren();
    svg.setAttribute('viewBox', opts.viewBox || '0 0 240 180');
    const root = el('g', { id }, svg);
    el('path', { d: 'M-60 172.5H300', class: 'sm-floor' }, root);
    for (const d of anim.gear || []) el('path', { d, class: 'sm-gear' }, root);
    // Range of motion: faint start and end poses behind the moving figure.
    for (const t of [0, 1]) {
      const P = poseAt(anim, t);
      const g = el('g', { class: 'sm-ghost' }, root);
      el('path', { d: [torsoD(P), ...P.arms.map((a) => limbD(P.S, a)), ...P.legs.map((l) => limbD(P.H, l))].join('') }, g);
      el('circle', { cx: P.headC[0].toFixed(1), cy: P.headC[1].toFixed(1), r: L.head }, g);
    }
    const cable = anim.cable && el('path', { class: 'sm-cable' }, root);
    if (anim.cable) el('circle', { cx: anim.cable[0], cy: anim.cable[1], r: 4, class: 'sm-pulley' }, root);
    const side = (cls) => {
      const g = el('g', { class: cls }, root);
      return { arm: el('path', {}, g), leg: el('path', {}, g), hold: HOLD[anim.hold] && anim.hold !== 'kb' && el('circle', { r: HOLD[anim.hold] }, g) };
    };
    const far = side(anim.view === 'front' ? 'sm-limb' : 'sm-limb sm-far');
    const torso = el('path', { class: 'sm-limb' }, root);
    const head = el('circle', { r: L.head, class: 'sm-solid' }, root);
    const near = side('sm-limb');
    const kb = anim.hold === 'kb' && el('circle', { r: HOLD.kb, class: 'sm-solid' }, root);
    const plate = anim.plate != null && el('path', { class: 'sm-plate' }, root);
    const ring = opts.lens && anim.focus && el('circle', { r: LENS_R, class: 'sm-ring' }, svg);
    if (opts.lens) {
      opts.lens.replaceChildren();
      if (anim.focus) el('use', { href: `#${id}` }, opts.lens);
    }
    parts = { cable, far, near, torso, head, kb, plate, ring };
  }

  function draw(u) {
    const P = poseAt(anim, u);
    parts.torso.setAttribute('d', torsoD(P));
    parts.head.setAttribute('cx', P.headC[0].toFixed(1));
    parts.head.setAttribute('cy', P.headC[1].toFixed(1));
    [parts.far, parts.near].forEach((side, i) => {
      side.arm.setAttribute('d', limbD(P.S, P.arms[i]));
      side.leg.setAttribute('d', limbD(P.H, P.legs[i]));
      if (side.hold) {
        side.hold.setAttribute('cx', P.arms[i][1][0].toFixed(1));
        side.hold.setAttribute('cy', P.arms[i][1][1].toFixed(1));
      }
    });
    const hm = mix(P.arms[0][1], P.arms[1][1], 0.5);
    if (parts.kb) { parts.kb.setAttribute('cx', hm[0].toFixed(1)); parts.kb.setAttribute('cy', hm[1].toFixed(1)); }
    if (parts.cable) parts.cable.setAttribute('d', `M${f(anim.cable)}L${f(hm)}`);
    if (parts.plate) {
      const fm = mix(P.legs[0][1], P.legs[1][1], 0.5), a = anim.plate * RAD, dx = 17 * Math.cos(a), dy = 17 * Math.sin(a);
      parts.plate.setAttribute('d', `M${f([fm[0] - dx, fm[1] - dy])}L${f([fm[0] + dx, fm[1] + dy])}`);
    }
    if (parts.ring) {
      const [x, y] = jointAt(P, anim.focus.at);
      parts.ring.setAttribute('cx', x.toFixed(1));
      parts.ring.setAttribute('cy', y.toFixed(1));
      opts.lens.setAttribute('viewBox', `${(x - LENS_R).toFixed(1)} ${(y - LENS_R).toFixed(1)} ${LENS_R * 2} ${LENS_R * 2}`);
    }
  }

  // One rep: a -> b, hold, b -> a, hold. Eased like a controlled human rep.
  function frame(now) {
    elapsed += (now - last) * speed;
    last = now;
    const [d1, d2] = anim.tempo, h = 0.35, T = d1 + d2 + 2 * h, x = (elapsed / 1000) % T;
    draw(x < d1 ? ease(x / d1) : x < d1 + h ? 1 : x < d1 + h + d2 ? 1 - ease((x - d1 - h) / d2) : 0);
    const phase = x < d1 + h ? 0 : 1;
    if (phase !== phaseNow) tick((phaseNow = phase));
    raf = requestAnimationFrame(frame);
  }

  return {
    set(a) {
      anim = a;
      build();
      draw(0);
      elapsed = 0;
      tick((phaseNow = 0));
    },
    show(u) { draw(u); },
    speed(s) { speed = s; },
    play() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } },
    pause() { cancelAnimationFrame(raf); raf = 0; },
    onTick(fn) { tick = fn; },
  };
}
