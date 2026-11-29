// Run: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { poseAt } from '../public/stickman.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url)));
const EX = load('exercises'), PLAN = load('program');
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('every program exercise exists and has an animation', () => {
  for (const d of PLAN.days) for (const it of [...d.warmup, ...d.items, ...d.cooldown]) {
    assert.ok(EX[it.ex], `${d.id}: missing ${it.ex}`);
    assert.equal(EX[it.ex].anim.phases.length, 2, it.ex);
  }
  for (const [id, e] of Object.entries(EX)) assert.ok(['hip', 'shoulder', 'knee', 'foot', 'elbow', 'hand', 'head', 'spine'].includes(e.focus?.at) && e.focus.cue, `${id}: focus`);
  for (const id of PLAN.schedule) assert.ok(PLAN.days.some((d) => d.id === id) || ['walk', 'rest'].includes(id), id);
});

test('limbs keep their length and planted feet stay planted', () => {
  for (const [id, { anim }] of Object.entries(EX)) for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const P = poseAt(anim, t);
    for (const [j, e] of P.arms) { assert.ok(Math.abs(dist(P.S, j) - 24) < 0.01, id); assert.ok(Math.abs(dist(j, e) - 22) < 0.01, id); }
    for (const [j, e] of P.legs) { assert.ok(Math.abs(dist(P.H, j) - 32) < 0.01, id); assert.ok(Math.abs(dist(j, e) - 32) < 0.01, id); }
    anim.a.feet.forEach((f, i) => {
      if (!anim.arc && f.join() === anim.b.feet[i].join() && dist(P.H, f) < 63.9) assert.ok(dist(P.legs[i][1], f) < 0.5, `${id} foot ${i} slides at t=${t}`);
    });
  }
});

test('es-CO overlay translates every exercise, day and rule', () => {
  const ES = load('es-CO');
  for (const [id, e] of Object.entries(EX)) {
    const tr = ES.exercises[id];
    assert.ok(tr?.name && tr.back && tr.equipment && tr.focus?.cue, `es-CO: ${id}`);
    assert.equal(tr.cues.length, e.cues.length, `es-CO cues: ${id}`);
    assert.equal(tr.muscles.length, e.muscles.length, `es-CO muscles: ${id}`);
    assert.equal(tr.anim.phases.length, 2, `es-CO phases: ${id}`);
  }
  for (const d of PLAN.days) assert.ok(ES.program.days[d.id]?.name && ES.program.days[d.id].focus && ES.program.days[d.id].dow, `es-CO day: ${d.id}`);
  assert.equal(ES.program.weeks.length, PLAN.weeks.length);
  assert.equal(ES.program.rules.length, PLAN.rules.length);
});
