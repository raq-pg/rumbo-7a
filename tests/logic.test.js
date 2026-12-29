import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../site/js/logic.js';

const dominadas = { id: 'a', name: 'Dominadas', type: 'series', sets: 3, reps: '4-6', bw: true };
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≠ ${b}`);

test('1RM: Epley con repeticiones en reserva y peso corporal', () => {
  near(L.rm(dominadas, { m: 1, v: 6, kg: 10, r: 8 }, 60), 70 * (1 + 8 / 30));
  near(L.rm({ ...dominadas, bw: false }, { m: 1, v: 10, kg: 100, r: 10 }, null), 133.33);
  assert.equal(L.rm({ ...dominadas, bw: false }, { m: 1, v: 1, kg: 80, r: 10 }, null), 80);
});
test('1RM: no se estima sin datos fiables', () => {
  assert.equal(L.rm(dominadas, { m: 1, v: 6, kg: 10, r: 8 }, null), null, 'sin peso corporal');
  assert.equal(L.rm(dominadas, { m: 1, v: 6, kg: 10, r: null }, 60), null, 'sin esfuerzo');
  assert.equal(L.rm(dominadas, { m: 1, v: 6, kg: 10, r: 6.5 }, 60), null, 'esfuerzo bajo');
  assert.equal(L.rm(dominadas, { m: 1, v: 11, kg: 0, r: 8 }, 60), null, 'demasiadas repeticiones');
  assert.equal(L.rm({ ...dominadas, type: 'tiempo' }, { m: 1, v: 10, kg: 5, r: 9 }, 60), null, 'suspensiones');
});
test('temporizador: orden y duración de las fases', () => {
  const rep = { sets: 2, reps: 2, work: 7, rest: 3, setRest: 180 };
  assert.deepEqual(L.phases(rep, 1).map((p) => p.k + p.s), ['prep10', 'work7', 'rest3', 'work7', 'rest180', 'work7', 'rest3', 'work7']);
  assert.equal(L.phases(rep, 2).length, 4, 'retoma en la serie 2');
  assert.deepEqual(L.phases({ sets: 2, reps: 1, work: 30, rest: 0, setRest: 0 }, 1).map((p) => p.k), ['prep', 'work', 'wait', 'prep', 'work']);
});
test('marcar una serie rellena lo previsto y copia los kilos', () => {
  const l = { s: [], n: '' };
  L.doneSet({ ...dominadas, reps: '5' }, l, 0);
  l.s[0].kg = '7.5';
  L.doneSet({ ...dominadas, reps: '5' }, l, 1);
  assert.equal(l.s[1].v, '5');
  assert.equal(l.s[1].kg, '7.5');
  assert.equal(L.planV(dominadas), '', 'un rango no se rellena');
});
test('resumen de series agrupa las iguales', () => {
  const s = { m: 1, v: 6, kg: 5, r: 8 };
  assert.equal(L.sum({ ...dominadas, log: [s, s, { ...s, r: 9 }] }), '2 × (6 reps, +5 kg, esfuerzo 8) · 1 × (6 reps, +5 kg, esfuerzo 9)');
});
test('copia: ida y vuelta sin cambios', () => {
  const blocks = { b1: { name: 'Base', goal: '7a', order: 1, weeks: [{ id: 'w1', tag: '', days: [{ id: 'd1', name: 'A', optional: false, ex: [{ id: 'e1', name: 'Repetidores', type: 'tiempo', note: '', sets: 3, reps: 6, work: 7, rest: 3, setRest: 180, bw: true }] }] }] } };
  const sessions = { d1: { status: 'done', at: { block: 'Base', week: 1, day: 'A' }, date: '2026-12-29', ankle: 2, bw: 60.5, notes: '', ex: [{ ...blocks.b1.weeks[0].days[0].ex[0], log: [{ m: 1, v: 6, kg: 5, r: 8 }], memo: 'x' }], savedAt: 5 } };
  assert.deepEqual(L.readBackup(JSON.stringify(L.makeBackup(blocks, sessions))), { blocks, sessions });
});
test('copia: rechaza archivos ajenos y limpia valores raros', () => {
  assert.throws(() => L.readBackup('hola'), /no es una copia/);
  assert.throws(() => L.readBackup('{"blocks":{}}'), /no es una copia/);
  const r = L.readBackup(JSON.stringify({ app: 'rumbo-al-7a', format: 1, blocks: { '<b>': { name: 5, weeks: [{ days: [{ ex: [{ type: 'constructor', setRest: '<img>' }, { type: 'series', setRest: '<img>' }] }] }] } }, sessions: { d: { date: 'ayer' } } }));
  assert.deepEqual(Object.keys(r.sessions), []);
  assert.match(Object.keys(r.blocks)[0], /^[a-z0-9]{12}$/);
  assert.equal(Object.values(r.blocks)[0].weeks[0].days[0].ex[1].setRest, 0);
});
