// Lógica sin interfaz: formato, resumen de series, estimación de máximos, fases del temporizador y copias.
export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const copy = (o) => JSON.parse(JSON.stringify(o));
export const arr = (a) => (Array.isArray(a) ? a : []);
export const int = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v)) || 0));
export const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export const mmss = (s) =>
  s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
export const TYPES = { tiempo: 'Tiempo', series: 'Series', vias: 'Escalada', libre: 'Solo marcar' };
export const today = () => {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
export const nice = (s) => {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || '');
  return m
    ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString('es-ES', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
    : 'Sin fecha';
};
// ------------------------------------------------------------------ Grados

// Vías en escala francesa y bloques en Fontainebleau. Son escalas distintas: un 6a de vía no equivale a un 6A de bloque.
const steps = (from, to, letters) =>
  Array.from({ length: to - from + 1 }, (_, i) => i + from).flatMap((n) =>
    [...letters].flatMap((l) => [`${n}${l}`, `${n}${l}+`]),
  );
export const GRADES = {
  via: ['3', '4a', '4b', '4c', '5a', '5b', '5c', ...steps(6, 8, 'abc'), '9a'],
  bloque: ['3', '4', '5', '5+', ...steps(6, 8, 'ABC')],
};
// Los ejercicios sin este dato se reconocen por el nombre («Bloques en desplome»).
export const isBoulder = (e) => e.boulder ?? /^\s*(bloque|b[uú]lder|boulder)/i.test(e.name || '');
export const scaleOf = (e) => (isBoulder(e) ? 'bloque' : 'via');
const inScale = (g, k) => (k === 'bloque' ? String(g).toUpperCase() : String(g).toLowerCase());
export const gradeIndex = (g, k) => GRADES[k].indexOf(inScale(g ?? '', k));
export const climbWord = (e, n = 1) => (isBoulder(e) ? 'bloque' : 'vía') + (n === 1 ? '' : 's');
const span = (gs, k) => {
  const ix = gs.map((g) => gradeIndex(g, k)).filter((i) => i >= 0);
  return ix.length ? GRADES[k].slice(Math.min(...ix), Math.max(...ix) + 1) : [];
};
// Grados que anuncia el nombre: «Vías 5c-6a» son 5c y 6a; «Vías 6b», solo 6b.
export const namedGrades = (e) =>
  span(
    [...String(e.name || '').matchAll(/(?:^|[^\w+])([3-9][abc]\+?)/gi)].map((m) => m[1]),
    scaleOf(e),
  );
// Los elegidos en el ejercicio mandan sobre el nombre; una lista vacía es «sin grado previsto».
export const plannedGrades = (e) => (Array.isArray(e.grades) ? span(e.grades, scaleOf(e)) : namedGrades(e));
// Reúne por grado los intentos de una misma escala, del más difícil al más fácil.
export function byGrade(log, k) {
  const g = new Map();
  for (const x of log) {
    const i = gradeIndex(x.g, k);
    if (!x.m || i < 0) continue;
    const o = g.get(i) || { i, g: GRADES[k][i], ok: 0, n: 0, rs: [] };
    o.n++;
    if (x.m === 1) o.ok++;
    if (num(x.r) !== null) o.rs.push(x.r);
    g.set(i, o);
  }
  return [...g.values()].sort((a, b) => b.i - a.i).map(({ rs, ...o }) => ({ ...o, r: mean(rs) }));
}

// ------------------------------------------------------------------ Lados

// En un ejercicio unilateral, cada serie ocupa dos entradas seguidas: izquierda y derecha.
export const SIDES = ['izquierda', 'derecha'];
export function isUni(e) {
  if (e.type !== 'series' && e.type !== 'tiempo') return false;
  // Lo ya registrado se lee como se guardó, aunque el plan cambie después.
  if (Array.isArray(e.log)) return e.log.some((x) => x.s);
  return e.uni ?? (e.type === 'series' && /(por|cada) (lado|pierna|brazo)/i.test(e.reps || ''));
}
export const setName = (e, i) => (isUni(e) ? `serie ${(i >> 1) + 1}, ${SIDES[i % 2]}` : `serie ${i + 1}`);
export const setsDone = (e) => {
  const m = rows(e);
  return isUni(e) ? new Set(m.flatMap((x, i) => (x.m ? [i >> 1] : []))).size : m.filter((x) => x.m).length;
};
// Pasa un borrador de una forma a otra: lo apuntado vale para los dos lados, o se queda el izquierdo.
export const resize = (s, uni) =>
  uni ? s.flatMap((x) => [{ ...x }, { ...x }]) : s.filter((_, i) => i % 2 === 0);

export const desc = (e) => {
  const p = [],
    side = isUni(e) && !/lado|pierna|brazo/i.test(e.reps || '') ? ' por lado' : '';
  if (e.type === 'tiempo') {
    p.push(
      `${e.sets} ${e.sets === 1 ? 'serie' : 'series'} de ${e.reps > 1 ? `${e.reps} × ` : ''}${e.work} s${side}`,
    );
    if (e.reps > 1 && e.rest) p.push(`${e.rest} s entre repeticiones`);
  } else if (e.type === 'series') p.push(`${e.sets} series${e.reps ? ` de ${e.reps}` : ''}${side}`);
  else if (e.type === 'vias') {
    p.push(e.sets ? `${e.sets} ${climbWord(e, e.sets)}` : 'Sin número fijo');
    const g = Array.isArray(e.grades) ? plannedGrades(e) : [];
    if (g.length) p.push(g.length > 1 ? `de ${g[0]} a ${g.at(-1)}` : g[0]);
  }
  if (e.setRest) p.push(`${mmss(e.setRest)} entre series`);
  return p.join(', ');
};
// Cada serie: m (1 hecha, 2 caída), v (repeticiones o segundos), kg (añadidos), r (esfuerzo de 1 a 10) y g (grado, en vías y bloques).
export const rows = (e) => arr(e.log);
export const str = (x) => ({ m: x?.m || 0, v: x?.v ?? '', kg: x?.kg ?? '', r: x?.r ?? '', g: x?.g ?? '' });
export const logOf = (r) =>
  r.ex
    ? Object.fromEntries(arr(r.ex).map((e) => [e.id, { s: rows(e).map(str), n: e.memo || '', u: isUni(e) }]))
    : null;
export const row = (l, i) => {
  while (l.s.length <= i) l.s.push(str());
  return l.s[i];
};
export const planV = (e) =>
  e.type === 'tiempo'
    ? e.reps > 1
      ? e.reps
      : e.work
    : (/^\d+(?!\s*-|\d)/.exec(String(e.reps || '').trim())?.[0] ?? '');
export const unit = (e) => (e.type === 'tiempo' && !(e.reps > 1) ? 's' : 'reps');
export function doneSet(e, l, i) {
  const x = row(l, i);
  x.m = 1;
  if (e.type === 'libre') return;
  if (e.type === 'vias') {
    const p = plannedGrades(e);
    if (!x.g && p.length === 1) x.g = p[0];
    return;
  }
  if (x.v === '') x.v = planV(e);
  // Copia los kilos de la serie anterior; en unilaterales, antes los del mismo lado.
  const prev = (isUni(e) ? [i - 2, i - 1] : [i - 1]).map((j) => l.s[j]?.kg ?? '').find((k) => k !== '');
  if (x.kg === '' && prev !== undefined) x.kg = prev;
}
export const total = (e) => (e.type === 'libre' ? 1 : (e.sets || 0) * (isUni(e) ? 2 : 1));
export const fmt = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
export function count(m, e) {
  const ok = m.filter((x) => x.m === 1).length,
    ko = m.filter((x) => x.m === 2).length;
  if (e.type === 'libre') return ok ? 'Hecho' : 'Sin hacer';
  if (e.type !== 'vias') return `${ok}${e.sets ? `/${e.sets}` : ''} series`;
  const rs = m.map((x) => num(x.r)).filter((x) => x !== null);
  return [
    `${ok}${e.sets ? `/${e.sets}` : ''} encadenad${isBoulder(e) ? 'o' : 'a'}${ok === 1 && !e.sets ? '' : 's'}`,
    ko ? `${ko} con caída` : '',
    rs.length ? `esfuerzo medio ${fmt(rs.reduce((a, b) => a + b) / rs.length)}` : '',
    ...byGrade(m, scaleOf(e)).map((x) => `${x.g} × ${x.n}${x.ok < x.n ? ` (${x.n - x.ok} con caída)` : ''}`),
  ]
    .filter(Boolean)
    .join(', ');
}
// Resume las series y agrupa las consecutivas iguales: «2 × (6 reps, +5 kg, esfuerzo 8)».
export function sum(e) {
  const m = rows(e);
  if (e.type === 'vias' || e.type === 'libre') return count(m, e);
  if (isUni(e))
    return SIDES.map((t, k) => {
      const log = m.filter((_, i) => i % 2 === k).map((x) => ({ ...x, s: undefined }));
      return `${t[0].toUpperCase()}${t.slice(1)}: ${sum({ ...e, log })}`;
    }).join('. ');
  const g = [];
  m.filter((x) => x.m === 1).forEach((x) => {
    const t = [
      num(x.v) !== null ? `${x.v} ${unit(e)}` : '',
      kgs(x.kg),
      num(x.r) !== null ? `esfuerzo ${fmt(x.r)}` : '',
    ]
      .filter(Boolean)
      .join(', ');
    const l = g[g.length - 1];
    l && l.t === t ? l.n++ : g.push({ t, n: 1 });
  });
  return g.length && g.some((x) => x.t)
    ? g.map((x) => (x.t ? `${x.n} × (${x.t})` : `${x.n} ${x.n === 1 ? 'serie' : 'series'}`)).join(' · ')
    : count(m, e);
}
export const kgs = (k) => (num(k) === null ? '' : `${k > 0 ? '+' : ''}${String(k).replace('.', ',')} kg`);
export const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
export const effs = (r) =>
  arr(r.ex)
    .flatMap(rows)
    .filter((x) => x.m)
    .map((x) => num(x.r))
    .filter((x) => x !== null);
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const meanEff = (r) => mean(effs(r));
export function rm(e, x, bw) {
  if (e.type !== 'series' || x.m !== 1 || num(x.r) === null || x.r < 7 || !(x.v >= 1)) return null;
  const w = load(e, x, bw),
    n = x.v + 10 - x.r;
  if (w === null || w <= 0 || n > 12) return null;
  return n <= 1 ? w : w * (1 + n / 30);
}
export const load = (e, x, bw) => (e.bw ? (num(bw) === null ? null : bw + (num(x.kg) || 0)) : num(x.kg));
export const short = (d) => {
  const m = /^\d{4}-(\d\d)-(\d\d)$/.exec(d || '');
  return m ? `${+m[2]}/${+m[1]}` : '?';
};
export const fresh = (k, o) => {
  o = copy(o);
  if (k !== 'block') o.id = newId();
  if (k === 'block') o.weeks = arr(o.weeks).map((w) => fresh('week', w));
  if (k === 'week') o.days = arr(o.days).map((d) => fresh('day', d));
  if (k === 'day') o.ex = arr(o.ex).map((e) => fresh('ex', e));
  return o;
};
export function phases(e, from) {
  // row es la entrada del registro: una por serie, o una por lado y serie en unilaterales.
  const sides = isUni(e) ? 2 : 1,
    last = total(e),
    at = (row) => ({
      row,
      set: Math.ceil(row / sides),
      rep: 1,
      ...(sides === 2 ? { side: (row - 1) % 2 } : {}),
    }),
    p = [{ k: 'prep', t: 'Prepárate', s: 10, ...at(from) }];
  for (let n = from; n <= last; n++) {
    for (let r = 1; r <= e.reps; r++) {
      p.push({ k: 'work', t: 'Trabajo', s: e.work, ...at(n), rep: r, end: r === e.reps });
      if (r < e.reps && e.rest) p.push({ k: 'rest', t: 'Descanso', s: e.rest, ...at(n), rep: r + 1 });
    }
    if (n < last) {
      if (at(n).side === 0) p.push({ k: 'prep', t: 'Cambia de lado', s: 10, ...at(n + 1) });
      else if (e.setRest) p.push({ k: 'rest', t: 'Descanso entre series', s: e.setRest, ...at(n + 1) });
      else
        p.push(
          { k: 'wait', t: 'Serie hecha', s: 0, ...at(n + 1) },
          { k: 'prep', t: 'Prepárate', s: 5, ...at(n + 1) },
        );
    }
  }
  return p;
}

// ------------------------------------------------------------------ Copias

const text = (v, max) => String(v ?? '').slice(0, max);
const cleanId = (v) => (/^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : newId());
const isDate = (v) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));
const between = (v, min, max) => (num(v) !== null && v >= min && v <= max ? v : null);

function cleanExercise(e) {
  const type = Object.hasOwn(TYPES, e?.type) ? e.type : 'libre';
  const o = { id: cleanId(e?.id), name: text(e?.name, 80) || 'Ejercicio', type, note: text(e?.note, 200) };
  if (type !== 'libre') o.sets = int(e.sets, type === 'vias' ? 0 : 1, 50);
  if (type === 'series') Object.assign(o, { reps: text(e.reps, 30), setRest: int(e.setRest, 0, 3600) });
  if (type === 'tiempo')
    Object.assign(o, {
      reps: int(e.reps, 1, 50),
      work: int(e.work, 1, 3600),
      rest: int(e.rest, 0, 3600),
      setRest: int(e.setRest, 0, 3600),
    });
  if (type === 'vias' && typeof e.boulder === 'boolean') o.boulder = e.boulder;
  if (type === 'vias' && Array.isArray(e.grades))
    o.grades = e.grades.filter((g) => gradeIndex(g, scaleOf(o)) >= 0).slice(0, 2);
  if (typeof e?.uni === 'boolean' && (type === 'series' || type === 'tiempo')) o.uni = e.uni;
  if (e?.bw === true && (type === 'series' || type === 'tiempo')) o.bw = true;
  return o;
}

const cleanBlock = (b, i) => ({
  name: text(b?.name, 100) || 'Bloque',
  goal: text(b?.goal, 12),
  order: num(b?.order) ?? i + 1,
  weeks: arr(b?.weeks).map((w) => ({
    id: cleanId(w?.id),
    tag: text(w?.tag, 30),
    days: arr(w?.days).map((d) => ({
      id: cleanId(d?.id),
      name: text(d?.name, 80) || 'Día',
      optional: d?.optional === true,
      ex: arr(d?.ex).map(cleanExercise),
    })),
  })),
});

const cleanSession = (s) => ({
  status: s.status === 'skipped' ? 'skipped' : 'done',
  at: { block: text(s.at?.block, 100), week: int(s.at?.week, 1, 10000), day: text(s.at?.day, 100) },
  date: s.date,
  ankle: between(s.ankle, 0, 10) === null ? null : Math.round(s.ankle),
  bw: between(s.bw, 20, 250),
  notes: text(s.notes, 10000),
  ex: arr(s.ex).map((e) => ({
    ...cleanExercise(e),
    log: arr(e?.log).map((x) => ({
      m: x?.m === 1 || x?.m === 2 ? x.m : 0,
      v: between(x?.v, 0, 9999),
      kg: between(x?.kg, -300, 500),
      r: between(x?.r, 1, 10),
      ...(x?.s === 'i' || x?.s === 'd' ? { s: x.s } : {}),
      ...(e?.type === 'vias' && gradeIndex(x?.g, scaleOf(e)) >= 0 ? { g: String(x.g) } : {}),
    })),
    memo: text(e?.memo, 2000),
  })),
  savedAt: num(s.savedAt) ?? Date.now(),
});

export const makeBackup = (blocks, sessions) => ({
  app: 'rumbo-al-7a',
  format: 1,
  exportedAt: new Date().toISOString(),
  blocks,
  sessions,
});

// Reconstruye la copia campo a campo: nada que no esperemos llega a la base de datos.
export function readBackup(json) {
  let o;
  try {
    o = JSON.parse(json);
  } catch {
    throw new Error('El archivo no es una copia válida.');
  }
  if (o?.app !== 'rumbo-al-7a' || o.format !== 1) throw new Error('El archivo no es una copia de esta app.');
  const entries = (x) => Object.entries(x && typeof x === 'object' ? x : {});
  return {
    blocks: Object.fromEntries(entries(o.blocks).map(([id, b], i) => [cleanId(id), cleanBlock(b, i)])),
    sessions: Object.fromEntries(
      entries(o.sessions)
        .filter(([id, s]) => cleanId(id) === id && isDate(s?.date))
        .map(([id, s]) => [id, cleanSession(s)]),
    ),
  };
}

export function ticks(a, b, int) {
  if (a === b) {
    a -= 1;
    b += 1;
  }
  const r = (b - a) / 3,
    p = 10 ** Math.floor(Math.log10(r));
  let s = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= r);
  if (int) s = Math.max(1, Math.ceil(s));
  const lo = Math.floor(a / s) * s,
    out = [];
  for (let v = lo; v < b + s - 1e-9; v += s) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}
