// Interfaz: entrenar, plan, historial, métricas y temporizador.
import {
  SIDES,
  isUni,
  resize,
  setName,
  setsDone,
  GRADES,
  byGrade,
  gradeIndex,
  isBoulder,
  namedGrades,
  plannedGrades,
  scaleOf,
  newId,
  esc,
  copy,
  arr,
  int,
  num,
  mmss,
  TYPES,
  today,
  nice,
  desc,
  rows,
  logOf,
  row,
  planV,
  unit,
  doneSet,
  total,
  fmt,
  sum,
  kgs,
  same,
  mean,
  meanEff,
  rm,
  load,
  short,
  fresh,
  phases,
} from './logic.js';
import { plot, clearPlots, showPlots } from './charts.js';

const $ = (s) => document.querySelector(s);
let store = null,
  prefix = 'rumbo:',
  onAccount = () => {},
  lastError = null;
let loaded = false;
let recs = {};
let blocks = {};
let sel = null;
let editing = false;
let busy = false;
let drafts = {};
let undoFn = null;
let toastT;
let view = 'entrenar';
let open = new Set();
let dlg = null;
let opened = false;
let mute = false;
let filter = '';
try {
  mute = localStorage.getItem('rumbo:mute') === '1';
} catch {}
const save = (k, v) => {
    try {
      localStorage.setItem('rumbo:' + k, v);
    } catch {}
  },
  keep = () => save(prefix.slice(6) + 'drafts', JSON.stringify(drafts));
const canSave = () => loaded && !busy;

// Plan: bloque > semana > día > ejercicio. Las semanas se numeran seguidas por todos los bloques.
const list = () =>
  Object.entries(blocks)
    .map(([id, b]) => ({ ...b, id, weeks: arr(b.weeks) }))
    .sort((a, b) => (a.order || 0) - (b.order || 0));
const weeks = () => {
  let n = 0;
  return list().flatMap((b) => b.weeks.map((w, i) => ({ b, w, n: ++n, last: i === b.weeks.length - 1 })));
};
const flat = () =>
  weeks().flatMap((x) =>
    arr(x.w.days).map((d) => ({ id: d.id, b: x.b, w: x.w, n: x.n, d, name: d.name, opt: !!d.optional })),
  );
const done = (i) => recs[i]?.status === 'done';
const next = () => flat().find((s) => !s.opt && !recs[s.id]);
const at = (r) => r.at || {};
function cur() {
  const f = flat();
  let s = sel && f.find((x) => x.id === sel);
  if (s) return s;
  if (sel && recs[sel]) {
    const a = at(recs[sel]);
    return {
      id: sel,
      gone: true,
      n: a.week,
      name: a.day,
      b: { name: a.block },
      w: { days: [] },
      d: { ex: [] },
    };
  }
  s = next() || f[f.length - 1] || null;
  sel = s?.id || null;
  return s;
}
const history = () =>
  Object.entries(recs)
    .filter(([, r]) => r.status === 'done')
    .map(([id, r]) => ({ id, r }))
    .sort(
      (a, b) => String(b.r.date).localeCompare(String(a.r.date)) || (b.r.savedAt || 0) - (a.r.savedAt || 0),
    );
function exs(s) {
  const r = recs[s.id],
    p = arr(s.d.ex);
  if (!r?.ex) return p;
  if (!editing) return arr(r.ex);
  // Al corregir una sesión, sus ejercicios conservan los lados con los que se registraron.
  const as = (x) => {
    const q = arr(r.ex).find((e) => e.id === x.id);
    return q && rows(q).length && x.type === q.type ? { ...x, uni: isUni(q) } : x;
  };
  return [...p.map(as), ...arr(r.ex).filter((e) => !p.some((x) => x.id === e.id))];
}
function draft() {
  const s = cur(),
    r = done(s.id) ? recs[s.id] : null;
  let f = drafts[s.id];
  if (!f)
    f = drafts[s.id] = r
      ? {
          log: logOf(r) || {},
          date: r.date,
          bw: r.bw ?? '',
          ankle: num(r.ankle),
          notes: r.notes || '',
        }
      : { log: {}, date: null, ankle: null, notes: '' };
  for (const x of exs(s)) {
    const l = f.log[x.id],
      u = isUni(x);
    if (l && !!l.u !== u) {
      l.s = resize(l.s, u);
      l.u = u;
    }
  }
  return f;
}
const logs = (f, i) => f.log[i] || (f.log[i] = { s: [], n: '' });
function before(s, e) {
  const o = history().find((h) => h.id !== s.id && arr(h.r.ex).some((x) => same(x.name, e.name)));
  if (!o) return '';
  const x = o.r.ex.find((x) => same(x.name, e.name));
  return `Última vez, ${nice(o.r.date)}: ${[sum(x), x.memo].filter(Boolean).join('. ')}`;
}
const lastBw = () =>
  history()
    .map((h) => num(h.r.bw))
    .find((x) => x !== null) ?? '';
const bwOf = (f) => f.bw ?? lastBw();
function wall() {
  const ws = weeks(),
    n = next(),
    c = cur(),
    r = $('#route');
  $('#chart').hidden = view !== 'entrenar' || !ws.length;
  r.innerHTML = ws
    .map(({ b, w, n: i, last }, k) => {
      const ds = arr(w.days),
        now = n && n.w.id === w.id,
        h = ds.length > 4 ? Math.floor(88 / ds.length) - 4 : 18;
      return `<button class="wk ${now ? 'now' : ''} ${last ? 'last' : ''}" data-week="${esc(w.id)}" style="--h:${Math.max(6, h)}px" aria-pressed="${c?.w.id === w.id}" aria-label="Semana ${i}, ${esc(b.name)}. ${ds.filter((d) => done(d.id)).length} de ${ds.length} sesiones hechas"><span class="up"></span>${now ? '<span class="clip"></span>' : ''}${last && b.goal && b.goal.length < 5 ? `<span class="top7">${esc(b.goal)}</span>` : ''}${[
        ...ds,
      ]
        .reverse()
        .map(
          (d, j) =>
            `<span class="hold ${d.optional ? 'opt' : ''} ${recs[d.id] ? (done(d.id) ? 'done' : 'skip') : ''}" style="border-radius:${['var(--blob)', '40% 60% 45% 55%/50% 40% 60% 50%', '60% 40% 60% 40%/45% 60% 40% 55%'][(k + j) % 3]}"></span>`,
        )
        .join(
          '',
        )}<span style="height:${ws.length > 1 ? Math.round((k * 46) / (ws.length - 1)) : 0}px;flex:none"></span><span class="num">${i}</span></button>`;
    })
    .join('');
  $('#blocks').innerHTML = list()
    .filter((b) => b.weeks.length)
    .map((b) => `<span style="grid-row:1;grid-column:span ${b.weeks.length}">${esc(b.name)}</span>`)
    .join('');
  const must = flat().filter((s) => !s.opt),
    k = must.filter((s) => done(s.id)).length;
  $('#lead').textContent = !loaded
    ? 'Cargando tu progreso…'
    : !ws.length
      ? 'Tu plan está vacío.'
      : n
        ? `Semana ${n.n} de ${ws.length}, ${n.b.name}. ${k} de ${must.length} sesiones hechas.`
        : `${k} de ${must.length} sesiones hechas. No queda ninguna pendiente.`;
}
const EFF = [1, 2, 3, 4, 5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10],
  opts = (r) =>
    `<option value="">–</option>${EFF.map((x) => `<option value="${x}" ${String(r) === String(x) ? 'selected' : ''}>${fmt(x)}</option>`).join('')}`;
const SENT = (e) => (isBoulder(e) ? 'encadenado' : 'encadenada');
function gradeOpts(e, g) {
  const plan = plannedGrades(e),
    rest = GRADES[scaleOf(e)].filter((x) => !plan.includes(x)),
    o = (a) =>
      a.map((x) => `<option value="${esc(x)}" ${same(x, g) ? 'selected' : ''}>${esc(x)}</option>`).join('');
  return (
    '<option value="">–</option>' +
    (plan.length
      ? `<optgroup label="Previstos">${o(plan)}</optgroup><optgroup label="Otros">${o(rest)}</optgroup>`
      : o(rest))
  );
}
function marksHtml(e, s, ro) {
  const i0 = esc(e.id),
    n = Math.max(total(e), s.length) + (!total(e) && !ro ? 1 : 0),
    climb = e.type === 'vias',
    b = climb && isBoulder(e),
    uni = isUni(e),
    w = b ? 'Bloque' : climb ? 'Vía' : 'Serie',
    nm = (i) => (uni ? setName(e, i) : `${w.toLowerCase()} ${i + 1}`),
    cap = (t) => t[0].toUpperCase() + t.slice(1);
  const chip = (i) => {
    const m = s[i]?.m || 0;
    return `<button type="button" class="mark m${m}" id="m-${i0}-${i}" data-mark="${i}" ${ro ? 'disabled' : ''} aria-label="${e.type === 'libre' ? 'Hecho' : cap(nm(i))}: ${m === 1 ? (climb ? SENT(e) : 'hecha') : m === 2 ? 'con caída' : 'pendiente'}">${e.type === 'libre' ? '✓' : uni && !ro ? ['Izq', 'Der'][i % 2] : uni ? (i >> 1) + 1 : i + 1}</button>`;
  };
  const ix = Array.from({ length: n }, (_, i) => i);
  if (ro && uni)
    return SIDES.map(
      (t, k) =>
        `<div class="marks side"><span>${cap(t)}</span>${ix
          .filter((i) => i % 2 === k)
          .map(chip)
          .join('')}</div>`,
    ).join('');
  if (ro || e.type === 'libre') return `<div class="marks">${ix.map(chip).join('')}</div>`;
  const eff = (i) =>
    `<select id="r-${i0}-${i}" data-s="${i}" data-c="r" aria-label="Esfuerzo, ${nm(i)}">${opts(s[i]?.r ?? '')}</select>`;
  if (climb)
    return `<div class="sets"><div class="set via hd" aria-hidden="true"><span>${w}</span><span>Grado</span><span>Esfuerzo</span></div>${ix.map((i) => `<div class="set via">${chip(i)}<select id="g-${i0}-${i}" data-s="${i}" data-c="g" aria-label="Grado, ${w.toLowerCase()} ${i + 1}">${gradeOpts(e, s[i]?.g ?? '')}</select>${eff(i)}</div>`).join('')}</div>`;
  const u = unit(e) === 's' ? 'Segundos' : 'Reps',
    pv = planV(e) || e.reps || '',
    inp = (i, c, l, ph) =>
      `<input type="number" step="any" inputmode="decimal" id="${c}-${i0}-${i}" data-s="${i}" data-c="${c}" value="${esc(s[i]?.[c] ?? '')}" placeholder="${esc(ph)}" aria-label="${l}, ${nm(i)}">`;
  return `<div class="sets"><div class="set hd" aria-hidden="true"><span>${uni ? 'Lado' : 'Serie'}</span><span>${u}</span><span>${e.bw ? '± kg' : 'Kg'}</span><span>Esfuerzo</span></div>${ix.map((i) => `${uni && i % 2 === 0 ? `<p class="setn">Serie ${(i >> 1) + 1}</p>` : ''}<div class="set${uni ? ' uni' : ''}">${chip(i)}${inp(i, 'v', u, pv)}${inp(i, 'kg', 'Kilos', '')}${eff(i)}</div>`).join('')}</div>`;
}
function exHtml(s, e, f) {
  const ro = !f,
    l = ro ? { s: rows(e), n: e.memo } : logs(f, e.id),
    d = desc(e),
    i = esc(e.id),
    b = ro ? '' : before(s, e);
  return `<li class="ex" data-ex="${i}"><div><h3>${esc(e.name)}</h3>${d ? `<p class="soft">${esc(d)}</p>` : ''}${e.note ? `<p class="soft">${esc(e.note)}</p>` : ''}</div>
 <div class="body">${marksHtml(e, l.s, ro)}</div>
 ${
   ro
     ? `${e.type === 'libre' ? '' : `<p>${esc(sum(e))}</p>`}${l.n ? `<p class="quote">${esc(l.n)}</p>` : ''}`
     : `${e.type === 'tiempo' ? `<div><button type="button" class="btn main" data-timer="full">Temporizador</button></div>` : e.setRest ? `<div><button type="button" class="btn" data-timer="rest">Descanso, ${mmss(e.setRest)}</button></div>` : ''}
 ${e.type === 'libre' ? '' : `<input type="text" id="n-${i}" data-f="n" value="${esc(l.n)}" placeholder="Nota" aria-label="Nota de ${esc(e.name)}">`}
 ${b ? `<p class="soft">${esc(b)}</p>` : ''}`
 }</li>`;
}
const scale = (name, from, val) =>
  Array.from({ length: 11 - from }, (_, i) => i + from)
    .map(
      (v) =>
        `<label><input type="radio" name="${name}" id="${name}${v}" value="${v}" ${val === v ? 'checked' : ''}><span>${v}</span></label>`,
    )
    .join('');
function session() {
  const s = cur(),
    el = $('#session');
  if (!s) {
    el.innerHTML = loaded
      ? '<h2>Empieza por crear un bloque</h2><p class="soft" style="margin:8px 0 18px">Añade semanas, días y ejercicios, y aparecerán aquí para registrarlos.</p><button class="btn main" data-new="block">Crear bloque</button>'
      : '';
    return;
  }
  const r = recs[s.id],
    n = next(),
    show = r && !editing,
    f = show ? null : draft(),
    list = exs(s);
  el.innerHTML = `<div class="head"><h2>Semana ${esc(s.n)}${s.w.tag ? `, ${esc(s.w.tag.toLowerCase())}` : ''}</h2>${n && n.id !== s.id ? `<button class="link" id="goNext">Ir a la siguiente: semana ${n.n}, ${esc(n.name)}</button>` : ''}</div>
 ${
   s.gone
     ? `<p class="soft">Día ${esc(s.name)}. Ya no está en el plan, pero su registro sigue guardado.</p>`
     : `<div class="tabs" role="group" aria-label="Día">${arr(s.w.days)
         .map(
           (d) =>
             `<button data-day="${esc(d.id)}" id="day-${esc(d.id)}" aria-pressed="${d.id === s.id}"><b>${esc(d.name)}</b><small>${recs[d.id] ? (done(d.id) ? 'Hecha' : 'Saltada') : d.optional ? 'Opcional' : 'Pendiente'}</small></button>`,
         )
         .join('')}</div>`
 }
 <form id="f" class="train"><div><ul>${
   show
     ? r.status === 'done'
       ? arr(r.ex)
           .map((e) => exHtml(s, e, null))
           .join('')
       : arr(s.d.ex)
           .map((e) => exHtml(s, e, null))
           .join('')
     : list.map((e) => exHtml(s, e, f)).join('') ||
       '<li class="soft ex">Este día aún no tiene ejercicios.</li>'
 }</ul>
 ${!show && list.some((e) => e.type === 'vias') ? '<p class="soft" style="margin-top:10px">En vías y bloques, toca el número una vez si lo encadenas, dos si te caes y tres para borrar.</p>' : ''}
 ${!show && !s.gone ? `<button type="button" class="link" data-new="ex" data-b="${esc(s.b.id)}" data-w="${esc(s.w.id)}" data-d="${esc(s.id)}">Añadir ejercicio</button>` : ''}</div>
 <div class="rec" style="display:grid;gap:22px;align-content:start;padding-top:18px">
 ${
   show
     ? r.status === 'done'
       ? `<dl><dt>Fecha</dt><dd>${esc(nice(r.date))}</dd><dt>Esfuerzo medio</dt><dd>${meanEff(r) === null ? '–' : fmt(meanEff(r))}</dd><dt>Tobillo</dt><dd>${esc(num(r.ankle) ?? '–')}</dd></dl>${r.notes ? `<p class="quote">${esc(r.notes)}</p>` : ''}<div class="acts"><button type="button" class="btn" id="edit">Editar</button><button type="button" class="link" id="del">Borrar registro</button></div>`
       : '<p>Saltaste esta sesión.</p><div><button type="button" class="btn" id="edit">Registrarla</button></div>'
     : `<p class="soft">Esfuerzo de 1 a 10. Un 10 es sin nada en reserva; un 8, dos repeticiones en reserva.</p>
 ${list.some((e) => e.bw) ? `<div><label class="lab" for="bw">Peso corporal <small>kg, para calcular la carga total</small></label><input type="number" step="any" min="20" max="250" inputmode="decimal" id="bw" value="${esc(bwOf(f))}" style="max-width:220px"></div>` : ''}
 <fieldset><legend>Molestia en el tobillo <small>de 0 a 10</small></legend><div class="scale">${scale('ankle', 0, f.ankle)}</div></fieldset>
 <p class="warn" id="warn" hidden></p>
 <div><label class="lab" for="notes">Notas de la sesión</label><textarea id="notes" rows="3">${esc(f.notes)}</textarea></div>
 <div><label class="lab" for="date">Fecha</label><input type="date" id="date" value="${esc(f.date || today())}"></div>
 <div class="acts"><button class="btn main" id="save">Guardar sesión</button>${r ? '<button type="button" class="btn" id="cancel">Cancelar</button>' : '<button type="button" class="link" id="skip">Saltar esta sesión</button>'}</div>`
 }</div></form>`;
  if (!show) warn();
  gate();
}
function warn() {
  const el = $('#warn');
  if (!el) return;
  const s = cur(),
    a = draft().ankle,
    o = history().find((h) => h.id !== s.id && num(h.r.ankle) !== null),
    up = !recs[s.id] && o && a !== null && a > o.r.ankle;
  el.hidden = !up;
  if (up) el.textContent = `Ha subido desde tu última sesión: de ${o.r.ankle} a ${a}.`;
}
const gate = () =>
  document
    .querySelectorAll('#save,#skip,#del,[data-new],[data-edit]')
    .forEach((b) => (b.disabled = !canSave()));
function plan() {
  const el = $('#plan'),
    key = (k) => `data-key="${esc(k)}" ${open.has(k) ? 'open' : ''}`;
  let n = 0;
  if (!opened && loaded) {
    const c = next();
    if (c) {
      open.add(c.b.id);
      open.add(c.w.id);
    }
    opened = true;
    return plan();
  }
  el.innerHTML = `<div class="head" style="margin-bottom:14px"><h2>Plan</h2><button class="btn main" data-new="block">Añadir bloque</button></div>${
    list()
      .map((b) => {
        const t = `data-b="${esc(b.id)}"`;
        return `<details class="blk" ${key(b.id)}><summary><b>${esc(b.name)}</b> <span class="soft">${b.weeks.length} ${b.weeks.length === 1 ? 'semana' : 'semanas'}${b.goal ? `, objetivo ${esc(b.goal)}` : ''}</span></summary><div class="sub"><button class="link" data-edit="block" ${t}>Editar bloque</button>
 ${b.weeks
   .map((w) => {
     n++;
     const u = `${t} data-w="${esc(w.id)}"`;
     return `<details ${key(w.id)}><summary><b>Semana ${n}</b> <span class="soft">${[w.tag, `${arr(w.days).length} ${arr(w.days).length === 1 ? 'día' : 'días'}`].filter(Boolean).map(esc).join(', ')}</span></summary><div class="sub"><button class="link" data-edit="week" ${u}>Editar o duplicar semana</button>
 ${arr(w.days)
   .map((d) => {
     const v = `${u} data-d="${esc(d.id)}"`;
     return `<div class="day"><div class="head"><h3>Día ${esc(d.name)}${d.optional ? ' <span class="soft">opcional</span>' : ''}</h3><button class="link" data-edit="day" ${v} aria-label="Editar día ${esc(d.name)}">Editar día</button></div>${arr(
       d.ex,
     )
       .map(
         (e) =>
           `<button class="row" data-edit="ex" ${v} data-e="${esc(e.id)}"><span>${esc(e.name)}<small>${esc([desc(e), e.note].filter(Boolean).join('. '))}</small></span><span class="soft">Editar</span></button>`,
       )
       .join('')}<button class="link" data-new="ex" ${v}>Añadir ejercicio</button></div>`;
   })
   .join('')}
 <button class="btn" data-new="day" ${u}>Añadir día</button></div></details>`;
   })
   .join(
     '',
   )}<div style="padding-top:14px"><button class="btn" data-new="week" ${t}>Añadir semana</button></div></div></details>`;
      })
      .join('') || (loaded ? '<p class="soft">Aún no hay bloques.</p>' : '')
  }`;
  gate();
}
function hist() {
  const h = history();
  $('#none').hidden = !loaded || h.length > 0;
  $('#log').innerHTML = h
    .map(({ id, r }) => {
      const a = at(r),
        m = meanEff(r);
      return `<li><div class="head"><b>${esc(nice(r.date))}</b><button class="link" data-open="${esc(id)}">Semana ${esc(a.week)}, día ${esc(a.day)}</button></div>
 <ul>${arr(r.ex)
   .filter((e) => rows(e).some((x) => x.m) || e.memo)
   .map(
     (e) =>
       `<li>${esc(e.name)}: <span class="soft">${esc([sum(e), e.memo].filter(Boolean).join('. '))}</span></li>`,
   )
   .join(
     '',
   )}</ul>${m !== null || num(r.ankle) !== null ? `<p class="soft">${[m !== null ? `Esfuerzo medio ${fmt(m)}` : '', num(r.ankle) !== null ? `tobillo ${esc(r.ankle)}` : ''].filter(Boolean).join(', ')}</p>` : ''}${r.notes ? `<p class="soft quote">${esc(r.notes)}</p>` : ''}</li>`;
    })
    .join('');
}

// Métricas. 1RM: Epley con repeticiones hechas + en reserva (10 - esfuerzo). Solo con esfuerzo de 7 a 10 y hasta 12 repeticiones totales.
let dayId = '',
  side = '';
// Compara izquierda y derecha: evolución de la mejor marca de cada lado y detalle del último día.
function bothSides(ss, u, bw) {
  if (!ss.length) return '';
  const v = (q, k, f) => {
      const a = q.s
        .filter((x) => x.side === k)
        .map(f)
        .filter((x) => num(x) !== null);
      return a.length ? a : null;
    },
    max = (f) => (q, k) => {
      const a = v(q, k, f);
      return a && Math.max(...a);
    },
    M = [
      [`1RM estimado${bw ? ' con tu peso' : ''}`, max((x) => x.rm), 'kg'],
      [`Carga máxima${bw ? ' con tu peso' : ''}`, max((x) => x.w), 'kg'],
      [u === 's' ? 'Segundos, mejor serie' : 'Repeticiones, mejor serie', max((x) => x.v), u],
      ['Esfuerzo medio', (q, k) => mean(v(q, k, (x) => x.r) || []), ''],
    ],
    has = ([, f]) => ss.some((q) => f(q, 0) !== null && f(q, 1) !== null),
    main = M.find(has),
    L = ss[ss.length - 1],
    show = (x, un) => (x === null ? '–' : `${fmt(x)}${un ? ` ${un}` : ''}`);
  let chart = '';
  if (main) {
    const [t, f, un] = main,
      pts = ss
        .map((q) => ({ l: short(q.r.date), y: f(q, 0), y2: f(q, 1), d: nice(q.r.date) }))
        .filter((p) => p.y !== null || p.y2 !== null)
        .map((p) => ({ ...p, tip: `Izquierda ${show(p.y, un)}\nDerecha ${show(p.y2, un)}\n${p.d}` }));
    chart = `<div>${plot(`${t}${un ? ` (${un})` : ''}`, { pts, two: 1 })}<p class="key"><span>Izquierda</span><span class="b">Derecha</span></p></div>`;
  }
  return `<section><h3 style="margin-bottom:14px">Izquierda y derecha</h3><div class="tri">${chart}<div><h4>Último día, ${esc(nice(L.r.date))}</h4><table class="sides"><thead><tr><th></th><th>Izq.</th><th>Der.</th></tr></thead><tbody>${M.filter(
    ([, f]) => f(L, 0) !== null || f(L, 1) !== null,
  )
    .map(
      ([t, f, un]) =>
        `<tr><th scope="row">${esc(t)}</th><td>${show(f(L, 0), un)}</td><td>${show(f(L, 1), un)}</td></tr>`,
    )
    .join('')}</tbody></table></div></div></section>`;
}
const gradePick = {};
// Grados de una escala: pirámide de encadenes, grado máximo por sesión y esfuerzo en un mismo grado.
function climbing(h, k, name = '') {
  const ss = h
      .map(({ r }) => ({
        r,
        log: arr(r.ex)
          .filter((e) => e.type === 'vias' && scaleOf(e) === k && (!name || same(e.name, name)))
          .flatMap(rows),
      }))
      .filter((q) => q.log.some((x) => x.m && gradeIndex(x.g, k) >= 0)),
    g = byGrade(
      ss.flatMap((q) => q.log),
      k,
    );
  if (!g.length) return '';
  const top = Math.max(...g.map((x) => x.n)),
    G = GRADES[k],
    line = (t, f, tip, o) => {
      const pts = ss
        .map((q) => ({ l: short(q.r.date), y: f(byGrade(q.log, k)), d: nice(q.r.date) }))
        .filter((p) => num(p.y) !== null)
        .map((p) => ({ ...p, tip: `${tip(p.y)}\n${p.d}` }));
      return pts.length ? plot(t, { pts, ...o }) : '';
    };
  const withEff = g.filter((x) => x.r !== null),
    sel = withEff.find((x) => x.g === gradePick[k]) || [...withEff].sort((a, b) => b.n - a.n)[0];
  return `<section><h3>${k === 'via' ? 'Vías' : 'Bloques'} por grado</h3>
 <p class="soft" style="margin:4px 0 14px">Encadenes de todos los intentos con grado. La parte más apagada son caídas.</p>
 <table class="grades"><thead><tr><th>Grado</th><th aria-hidden="true"></th><th>Encadenes</th><th>Esfuerzo</th></tr></thead><tbody>${g
   .map(
     (x) =>
       `<tr><th scope="row">${esc(x.g)}</th><td class="gbar" aria-hidden="true"><div>${x.ok ? `<i style="width:${(x.ok / top) * 100}%"></i>` : ''}${x.n > x.ok ? `<i class="ko" style="width:${((x.n - x.ok) / top) * 100}%"></i>` : ''}</div></td><td>${x.ok} de ${x.n}</td><td>${x.r === null ? '–' : fmt(x.r)}</td></tr>`,
   )
   .join('')}</tbody></table>
 <div class="tri" style="margin-top:26px">${line(
   'Grado máximo encadenado',
   (a) => a.find((x) => x.ok)?.i ?? null,
   (y) => `${G[y]} encadenad${k === 'via' ? 'a' : 'o'}`,
   { int: 1, fy: (v) => G[v] ?? '' },
 )}${
   sel
     ? `<div><label class="lab" for="mGrade-${k}">Esfuerzo en un mismo grado</label><select id="mGrade-${k}" data-grade="${k}" style="margin-bottom:10px">${withEff.map((x) => `<option ${x === sel ? 'selected' : ''}>${esc(x.g)}</option>`).join('')}</select>${line(
         `Esfuerzo medio en ${sel.g}`,
         (a) => a.find((x) => x.i === sel.i)?.r ?? null,
         (y) => `${fmt(y)} de esfuerzo en ${sel.g}`,
         { range: [0, 5, 10] },
       )}</div>`
     : ''
 }</div></section>`;
}
function metrics() {
  if (view !== 'metricas') return;
  const h = history().slice().reverse(),
    names = [
      ...new Map(
        [...h.flatMap((x) => arr(x.r.ex)), ...flat().flatMap((s) => arr(s.d.ex))]
          .filter((e) => e.type !== 'libre')
          .map((e) => [e.name.trim().toLowerCase(), e.name]),
      ).values(),
    ].sort((a, b) => a.localeCompare(b, 'es'));
  if (filter && !names.some((n) => same(n, filter))) filter = '';
  if (document.activeElement?.id !== 'filter' || !$('#filter').options.length)
    $('#filter').innerHTML =
      `<option value="">Todos, por sesión</option>${names.map((n) => `<option value="${esc(n)}" ${same(n, filter) ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;
  clearPlots();
  $('#tip').hidden = true;
  const el = $('#metBody'),
    none = (t) => `<p class="soft">${t}</p>`;
  const put = (t) => {
    el.innerHTML = t;
    showPlots(el);
  };
  if (!loaded) return put('');
  if (!h.length)
    return put(
      none('Aquí verás tus gráficas cuando guardes la primera sesión con kilos, grados y esfuerzo.'),
    );
  if (!filter) {
    const s = h.map(({ r }) => ({
      l: short(r.date),
      d: nice(r.date),
      e: meanEff(r),
      n: arr(r.ex)
        .filter((e) => e.type !== 'libre')
        .reduce((n, e) => n + setsDone(e), 0),
      a: num(r.ankle),
    }));
    const g = (t, k, u, o = {}) => {
      const p = s
        .filter((x) => x[k] !== null)
        .map((x) => ({ l: x.l, y: x[k], tip: `${fmt(x[k])} ${u}\n${x.d}` }));
      return p.length ? plot(t, { pts: p, ...o }) : '';
    };
    return put(
      `<div class="tri">${g('Esfuerzo medio', 'e', 'de esfuerzo', { range: [0, 5, 10] })}${g('Series y vías hechas', 'n', 'series o vías', { int: 1 })}${g('Molestia en el tobillo', 'a', 'de molestia', { range: [0, 5, 10] })}</div>${climbing(h, 'via')}${climbing(h, 'bloque')}`,
    );
  }
  const ssAll = h
    .map(({ id, r }) => {
      const e = arr(r.ex).find((x) => same(x.name, filter));
      if (!e) return null;
      const uni = isUni(e);
      const all = rows(e).map((x, i) => ({
          ...x,
          i: uni ? `${(i >> 1) + 1} ${['izq.', 'der.'][i % 2]}` : i + 1,
          side: uni ? i % 2 : null,
          w: load(e, x, r.bw),
          rm: rm(e, x, num(r.bw)),
        })),
        s = all.filter((x) => (e.type === 'vias' ? x.m : x.m === 1));
      return s.length ? { id, r, e, s } : null;
    })
    .filter(Boolean);
  if (!ssAll.length) return put(none('Aún no has registrado este ejercicio.'));
  const uniSs = ssAll.filter((q) => q.s.some((x) => x.side !== null));
  if (!uniSs.length) side = '';
  const pickSide = uniSs.length
      ? `<p style="max-width:420px"><label class="lab" for="mSide">Lado</label><select id="mSide">${[
          ['', 'Los dos'],
          ['0', 'Izquierda'],
          ['1', 'Derecha'],
        ]
          .map(([v, t]) => `<option value="${v}" ${v === side ? 'selected' : ''}>${t}</option>`)
          .join('')}</select></p>`
      : '',
    ss = ssAll
      .map((q) => ({ ...q, s: side === '' ? q.s : q.s.filter((x) => String(x.side) === side) }))
      .filter((q) => q.s.length);
  if (!ss.length) return put(pickSide + none('Aún no has registrado este lado.'));
  const L = ss[ss.length - 1],
    E = L.e,
    via = E.type === 'vias',
    u = unit(E),
    U = u === 's' ? 'Segundos' : 'Repeticiones',
    all = ss.flatMap((q) => q.s.map((x) => ({ ...x, q }))),
    kpi = [],
    top = (a, k) =>
      a.reduce((m, x) => (x[k] !== null && x[k] !== undefined && (!m || x[k] > m[k]) ? x : m), null);
  const tot = (x, k) =>
    x.q.e.bw ? `${kgs(Math.round((x[k] - x.q.r.bw) * 10) / 10) || '0 kg'}` : `${fmt(x[k])} kg`;
  let out = '';
  const day = ss.find((q) => q.id === dayId) || L;
  const evo = (t, f, tip, o = {}) => {
    const p = ss
      .map((q) => ({ l: short(q.r.date), y: f(q), q }))
      .filter((p) => p.y !== null && p.y !== undefined)
      .map((p) => ({ ...p, tip: `${tip(p.y)}\n${nice(p.q.r.date)}` }));
    return p.length ? plot(t, { pts: p, ...o }) : '';
  };
  const max = (q, k) => {
      const a = q.s.map((x) => num(x[k])).filter((x) => x !== null);
      return a.length ? Math.max(...a) : null;
    },
    eff = (q) => mean(q.s.map((x) => num(x.r)).filter((x) => x !== null));
  let evos = '';
  if (via) {
    const ok = all.filter((x) => x.m === 1).length;
    kpi.push([`${Math.round((ok / all.length) * 100)} %`, `encadenadas, ${ok} de ${all.length}`]);
    evos = evo(
      'Encadenes (%)',
      (q) => (q.s.filter((x) => x.m === 1).length / q.s.length) * 100,
      (y) => `${Math.round(y)} % encadenadas`,
      { range: [0, 50, 100] },
    );
  } else {
    const b = top(all, 'rm'),
      w = top(
        all.filter((x) => num(x.v) !== null && x.w !== null),
        'w',
      ),
      lr = top(
        L.s.map((x) => ({ ...x, q: L })),
        'rm',
      );
    if (lr)
      kpi.push([
        tot(lr, 'rm'),
        `1RM estimado, último día${lr.q.e.bw ? `, ${fmt(lr.rm)} kg con tu peso` : ''}`,
      ]);
    if (b && b !== lr && (!lr || b.rm > lr.rm + 0.05))
      kpi.push([tot(b, 'rm'), `mejor 1RM estimado, ${nice(b.q.r.date)}`]);
    if (w)
      kpi.push([
        tot(w, 'w'),
        `máximo registrado: ${w.v} ${u}${w.q.e.bw ? `, ${fmt(w.w)} kg con tu peso` : ''}`,
      ]);
    const v = top(
      all.map((x) => ({ ...x, v: num(x.v) })),
      'v',
    );
    if (v) kpi.push([`${fmt(v.v)} ${u}`, 'mejor serie']);
    evos =
      evo(
        `1RM estimado${E.bw ? ' con tu peso' : ''} (kg)`,
        (q) => max(q, 'rm'),
        (y) => `${fmt(y)} kg estimados`,
      ) +
      evo(
        `Carga máxima${E.bw ? ' con tu peso' : ''} (kg)`,
        (q) => max(q, 'w'),
        (y) => `${fmt(y)} kg`,
      ) +
      evo(
        `${U}, mejor serie`,
        (q) => max(q, 'v'),
        (y) => `${fmt(y)} ${u}`,
        { int: 1 },
      );
    if (lr) {
      const base = lr.q.e.bw ? lr.q.r.bw : 0;
      out += `<section><h3>Cargas estimadas para tus series</h3><div class="kpi" style="margin-top:12px">${[3, 5, 8].map((n) => `<div><b>${lr.q.e.bw ? esc(kgs(Math.round(lr.rm / (1 + n / 30) - base)) || '0 kg') : `${Math.round(lr.rm / (1 + n / 30))} kg`}</b><span>${n} repeticiones al máximo</span></div>`).join('')}</div></section>`;
    }
  }
  evos += evo('Esfuerzo medio', eff, (y) => `${fmt(y)} de esfuerzo`, { range: [0, 5, 10] });
  const me = mean(all.map((x) => num(x.r)).filter((x) => x !== null));
  if (me !== null) kpi.push([fmt(me), 'esfuerzo medio']);
  const ds = (t, k, uu, o = {}) => {
    const p = day.s
      .filter((x) => num(x[k]) !== null)
      .map((x) => ({
        l: String(x.i),
        y: x[k],
        tip: `${fmt(x[k])} ${uu}\n${via ? (isBoulder(E) ? 'Bloque' : 'Vía') : 'Serie'} ${x.i}`,
      }));
    return p.length ? plot(t, { pts: p, ...o }) : '';
  };
  const dayP =
    (via ? '' : ds(U, 'v', u, { int: 1 }) + ds(`Carga${day.e.bw ? ' con tu peso' : ''} (kg)`, 'w', 'kg')) +
    ds('Esfuerzo', 'r', 'de esfuerzo', { range: [0, 5, 10] });
  let rel = '';
  if (!via) {
    const g = new Map();
    all
      .filter((x) => num(x.v) !== null && x.w !== null)
      .forEach((x) => {
        const k = x.w + '|' + x.v,
          o = g.get(k) || { x: x.w, y: x.v, r: [], n: 0 };
        o.n++;
        if (num(x.r) !== null) o.r.push(x.r);
        g.set(k, o);
      });
    const pts = [...g.values()].map((o) => ({
      x: o.x,
      y: o.y,
      t: o.r.length ? fmt(mean(o.r)) : '–',
      tip: `${fmt(o.x)} kg, ${fmt(o.y)} ${u}\n${o.r.length ? `Esfuerzo ${fmt(mean(o.r))}` : 'Sin esfuerzo'}, ${o.n} ${o.n === 1 ? 'serie' : 'series'}`,
    }));
    rel = `<section><h3>Peso, ${u === 's' ? 'segundos' : 'repeticiones'} y esfuerzo</h3>${pts.length ? `<p class="soft" style="margin-bottom:12px">Cada círculo es una combinación de carga y ${u === 's' ? 'segundos' : 'repeticiones'}. El número es el esfuerzo medio.</p>${plot(U, { pts, scatter: 1, h: 300, int: 1, xName: `Carga${E.bw ? ' con tu peso' : ''} (kg)` })}` : none(E.bw ? 'Apunta tu peso corporal en la sesión para ver esta relación.' : 'Apunta los kilos de las series para ver esta relación.')}</section>`;
  }
  const hasRm = all.some((x) => x.rm);
  put(`${pickSide}${kpi.length ? `<div class="kpi">${kpi.map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('')}</div>` : ''}
 <section><h3 style="margin-bottom:14px">Evolución entre sesiones</h3><div class="tri">${evos}</div></section>
 ${bothSides(uniSs, u, E.bw)}
 <section><div class="head" style="margin-bottom:14px"><h3>Dentro del mismo día</h3><select id="mDay" aria-label="Sesión" style="width:auto">${ss
   .slice()
   .reverse()
   .map(
     (q) =>
       `<option value="${esc(q.id)}" ${q.id === day.id ? 'selected' : ''}>${esc(nice(q.r.date))}, semana ${esc(at(q.r).week)} ${esc(at(q.r).day)}</option>`,
   )
   .join(
     '',
   )}</select></div>${dayP ? `<div class="tri">${dayP}</div>` : none('Ese día no apuntaste valores por serie.')}</section>${via ? climbing(h, 'via', filter) + climbing(h, 'bloque', filter) : ''}${rel}${out}
 ${via ? '' : none(E.type === 'tiempo' ? 'En los ejercicios de tiempo se muestra la carga máxima registrada, sin estimar el 1RM: no hay una conversión fiable entre segundos y máximo.' : 'El 1RM se estima con la fórmula de Epley, sumando las repeticiones en reserva según el esfuerzo. Solo usa series con esfuerzo de 7 a 10 y hasta 12 repeticiones posibles. Es una orientación, no una medida.')}
 <details><summary><b>Ver los datos</b></summary><div class="scroll"><table><thead><tr><th>Día</th><th>${via ? 'N.º' : 'Serie'}</th>${via ? '<th>Grado</th><th>Resultado</th>' : `<th>${u === 's' ? 'Seg.' : 'Reps'}</th><th>Kg</th>`}<th>Esf.</th>${hasRm ? '<th>1RM</th>' : ''}</tr></thead><tbody>${all
   .slice()
   .reverse()
   .map(
     (x) =>
       `<tr><td>${esc(short(x.q.r.date))}</td><td>${x.i}</td>${via ? `<td>${esc(x.g || '–')}</td><td>${x.m === 1 ? 'Encadenada' : 'Caída'}</td>` : `<td>${num(x.v) === null ? '–' : fmt(x.v)}</td><td>${num(x.kg) === null ? '–' : esc(fmt(x.kg))}</td>`}<td>${num(x.r) === null ? '–' : fmt(x.r)}</td>${hasRm ? `<td>${x.rm ? fmt(x.rm) : '–'}</td>` : ''}</tr>`,
   )
   .join('')}</tbody></table></div></details>`);
}
const tip = (e, c) => {
  const t = $('#tip');
  if (!c) return (t.hidden = true);
  t.textContent = c.dataset.tip;
  t.hidden = false;
  const r = c.getBoundingClientRect(),
    w = t.offsetWidth;
  t.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.x + r.width / 2 - w / 2)) + 'px';
  t.style.top = (r.y - t.offsetHeight - 4 < 8 ? r.bottom + 4 : r.y - t.offsetHeight - 4) + 'px';
};
for (const ev of ['pointerover', 'focusin', 'click'])
  document.addEventListener(ev, (e) => tip(e, e.target.closest?.('.hit')));
addEventListener('scroll', () => ($('#tip').hidden = true), { passive: true });
export const all = () => {
  wall();
  session();
  plan();
  hist();
  metrics();
};
function show() {
  const h = location.hash.slice(1);
  view = ['plan', 'historial', 'metricas', 'cuenta'].includes(h) ? h : 'entrenar';
  $('#session').hidden = view !== 'entrenar';
  $('#plan').hidden = view !== 'plan';
  $('#hist').hidden = view !== 'historial';
  $('#met').hidden = view !== 'metricas';
  $('#account').hidden = view !== 'cuenta';
  if (view === 'cuenta') onAccount();
  $('#tip').hidden = true;
  metrics();
  document
    .querySelectorAll('nav a')
    .forEach((a) =>
      a.hash === '#' + view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'),
    );
  wall();
  center();
}
const center = () => {
  const b = $('.wk[aria-pressed=true]'),
    c = $('#chart');
  if (b && c.scrollWidth > c.clientWidth) c.scrollLeft = b.offsetLeft - c.offsetLeft - c.clientWidth / 2;
};
export const status = (t) => {
  $('#status').hidden = !t;
  $('#status p').textContent = t || '';
};
export function toast(t, u) {
  clearTimeout(toastT);
  undoFn = u || null;
  $('#toast span').textContent = t;
  $('#undo').hidden = !u;
  $('#toast').hidden = false;
  toastT = setTimeout(() => ($('#toast').hidden = true), u ? 8000 : 3000);
}
const pick = (i) => {
  sel = i;
  editing = false;
  wall();
  session();
};
// Una operación cada vez. ops: [colección, id, documento o null para borrar].
async function write(ops, msg, undo) {
  if (!canSave()) return false;
  busy = true;
  lastError = null;
  gate();
  try {
    for (const [kind, id, doc] of ops) {
      const map = kind === 'blocks' ? blocks : recs;
      if (doc) {
        await store.save(kind, id, doc);
        map[id] = doc;
      } else {
        await store.remove(kind, id);
        delete map[id];
      }
    }
    status('');
    toast(msg, undo);
    return true;
  } catch (e) {
    lastError = e;
    status(
      e.code === 'conflict'
        ? 'Estos datos se cambiaron en otro dispositivo. Ya ves la versión actual: revísala y vuelve a guardar.'
        : 'No se ha podido guardar. Lo que has escrito sigue aquí: comprueba la conexión y vuelve a intentarlo.',
    );
    return false;
  } finally {
    busy = false;
    gate();
    if (lastError?.code === 'conflict') await refresh(true);
  }
}
async function saveRec(s, rec, msg, undo) {
  const old = recs[s.id] ? copy(recs[s.id]) : null;
  if (await write([['sessions', s.id, rec]], msg, undo ? () => saveRec(s, old, 'Hecho') : null)) {
    delete drafts[s.id];
    keep();
    editing = false;
    all();
  } else if (lastError?.code === 'conflict' && drafts[s.id]) {
    editing = !!recs[s.id];
    session();
  }
}
async function saveBlocks(ch, msg, undo) {
  const old = ch.map(([i]) => [i, blocks[i] ? copy(blocks[i]) : null]);
  const ok = await write(
    ch.map(([i, d]) => ['blocks', i, d]),
    msg,
    undo ? () => saveBlocks(old, 'Hecho') : null,
  );
  if (ok) all();
  return ok;
}
const here = (s) => ({ block: s.b.name || '', week: s.n, day: s.name });

// Diálogo único para bloque, semana, día y ejercicio
const NAMES = { block: 'bloque', week: 'semana', day: 'día', ex: 'ejercicio' };
function find(t, B = blocks) {
  const b = B[t.b],
    w = b && arr(b.weeks).find((x) => x.id === t.w),
    d = w && arr(w.days).find((x) => x.id === t.d);
  if (t.k === 'block') return { b, o: b };
  const a = t.k === 'week' ? b?.weeks : t.k === 'day' ? w?.days : d?.ex,
    id = t.k === 'week' ? t.w : t.k === 'day' ? t.d : t.e;
  return { b, w, d, a, i: a ? a.findIndex((x) => x.id === id) : -1, o: a?.find((x) => x.id === id) };
}
const fld = (id, l, v, a = '') =>
    `<div><label class="lab" for="${id}">${l}</label><input id="${id}" name="${id}" value="${esc(v)}" autocomplete="off" ${a}></div>`,
  nf = (id, l, v, min, max) => fld(id, l, v, `type="number" inputmode="numeric" min="${min}" max="${max}"`);
function openItem(t, vals) {
  const o = t.add ? {} : find(t).o;
  if (!o) return;
  dlg = { t, vals: vals || null };
  const k = t.k,
    type = o.type || 'tiempo';
  $('#item').innerHTML =
    `<form id="itemF" novalidate><h2 id="itemT">${t.add ? 'Añadir' : 'Editar'} ${NAMES[k]}</h2>
 ${
   k === 'week'
     ? (t.add
         ? `<p class="soft">Se añade al final del bloque.</p><label class="check"><input type="checkbox" id="iCopy" name="iCopy" ${arr(find({ ...t, k: 'block' }).b.weeks).length ? 'checked' : 'disabled'}>Copiar los días de la semana anterior</label>`
         : '') +
       fld(
         'iTag',
         'Etiqueta <small>opcional</small>',
         o.tag,
         'type="text" maxlength="30" placeholder="Suave"',
       )
     : fld(
         'iName',
         'Nombre',
         o.name ??
           (k === 'day'
             ? String.fromCharCode(65 + Math.min(25, arr(find({ ...t, k: 'week' }).w?.days).length))
             : ''),
         `type="text" maxlength="80" ${k === 'ex' ? 'placeholder="Suspensiones en regleta"' : k === 'block' ? 'placeholder="Fuerza"' : ''}`,
       )
 }
 ${k === 'block' ? fld('iGoal', 'Objetivo <small>opcional, corto</small>', o.goal, 'type="text" maxlength="12" placeholder="7a+"') + (t.add ? `<div class="trio">${nf('iWeeks', 'Semanas', 4, 1, 20)}${nf('iDays', 'Días por semana', 3, 1, 7)}</div>` : '') : ''}
 ${k === 'day' ? `<label class="check"><input type="checkbox" id="iOpt" name="iOpt" ${o.optional ? 'checked' : ''}>Día opcional</label>` : ''}
 ${
   k === 'ex'
     ? `<fieldset><legend>Tipo</legend><div class="scale" style="grid-template-columns:repeat(2,minmax(0,1fr))">${Object.entries(
         TYPES,
       )
         .map(
           ([v, l]) =>
             `<label><input type="radio" name="iType" id="iType-${v}" value="${v}" ${v === type ? 'checked' : ''}><span>${l}</span></label>`,
         )
         .join('')}</div></fieldset>
 <div class="trio"><div data-for="tiempo series vias">${nf('iSets', 'Series', o.sets ?? (t.add ? 3 : ''), 0, 50)}</div><div data-for="series">${fld('iReps', 'Repeticiones', type === 'series' ? o.reps : '', 'type="text" maxlength="30" placeholder="4-6"')}</div><div data-for="tiempo">${nf('iTimes', 'Repeticiones por serie', type === 'tiempo' ? (o.reps ?? 1) : 1, 1, 50)}</div><div data-for="tiempo">${nf('iWork', 'Trabajo (s)', o.work || 10, 1, 3600)}</div><div data-for="tiempo">${nf('iRest', 'Descanso entre repeticiones (s)', o.rest || 0, 0, 3600)}</div><div data-for="tiempo series">${nf('iSetRest', 'Descanso entre series (s)', o.setRest ?? (t.add ? 180 : 0), 0, 3600)}</div></div>
 <fieldset data-for="vias"><legend>Escala de grados</legend><div class="scale" style="grid-template-columns:repeat(2,minmax(0,1fr))">${[
   ['via', 'Vías (6a+)'],
   ['bloque', 'Bloques (6A+)'],
 ]
   .map(
     ([v, l]) =>
       `<label><input type="radio" name="iScale" id="iScale-${v}" value="${v}" ${v === scaleOf(o) ? 'checked' : ''}><span>${l}</span></label>`,
   )
   .join('')}</div></fieldset>
 <fieldset data-for="vias"><legend>Grado previsto <small>opcional</small></legend><div class="duo"><div><label class="lab" for="iG1">Desde</label><select id="iG1"></select></div><div><label class="lab" for="iG2">Hasta</label><select id="iG2"></select></div></div><p class="soft">Si es un solo grado, elige solo «Desde».</p></fieldset>
 <label class="check" data-for="tiempo series"><input type="checkbox" id="iBw" name="iBw" ${o.bw ? 'checked' : ''}>Se carga también el peso corporal (dominadas, suspensiones)</label>
 <label class="check" data-for="tiempo series"><input type="checkbox" id="iUni" name="iUni" ${isUni(o) ? 'checked' : ''}>Unilateral: apuntar izquierda y derecha por separado</label>
 ${t.add ? '' : `<label class="check" id="uniAll" hidden><input type="checkbox" id="iUniAll" name="iUniAll" checked>Cambiarlo en todos los días del plan que tienen este ejercicio</label>`}
 ${fld('iNote', 'Detalle <small>opcional</small>', o.note, 'type="text" maxlength="200" placeholder="Regleta de 20 mm, semiarqueo"')}
 ${t.add ? `<label class="check"><input type="checkbox" id="iAll" name="iAll">Añadir también al día ${esc(find({ ...t, k: 'day' }).o?.name)} de las demás semanas del bloque</label>` : ''}`
     : ''
 }
 <p class="warn" id="iErr" role="alert" hidden></p>
 <div class="acts"><button class="btn main">${t.add ? 'Añadir' : 'Guardar'}</button><button type="button" class="btn" data-act="close">Cancelar</button></div>
 ${t.add ? '' : `<div class="acts" style="gap:4px 20px"><button type="button" class="link" data-act="up">Subir</button><button type="button" class="link" data-act="down">Bajar</button><button type="button" class="link" data-act="dup">Duplicar</button><button type="button" class="link" data-act="del">Borrar</button></div>`}</form>`;
  if (vals)
    $('#itemF')
      .querySelectorAll('input')
      .forEach((e) => {
        const v = vals[e.id];
        if (v !== undefined) typeof v === 'boolean' ? (e.checked = v) : (e.value = v);
      });
  if (k === 'ex') {
    planSel(plannedGrades(o));
    dlg.ownGrades = Array.isArray(o.grades);
  }
  kinds();
  if (!$('#item').open) $('#item').showModal();
}
// Rellena los dos selectores de grado previsto con la escala elegida.
function planSel(g) {
  const k = $('#iScale-bloque').checked ? 'bloque' : 'via',
    fill = (id, x) =>
      ($(id).innerHTML =
        '<option value="">–</option>' +
        GRADES[k]
          .map((y) => `<option value="${y}" ${x && same(x, y) ? 'selected' : ''}>${y}</option>`)
          .join(''));
  fill('#iG1', g[0]);
  fill('#iG2', g.length > 1 ? g.at(-1) : '');
}
function kinds() {
  const y = $('#itemF [name=iType]:checked')?.value;
  if (!y) return;
  document
    .querySelectorAll('#itemF [data-for]')
    .forEach((e) => (e.hidden = !e.dataset.for.split(' ').includes(y)));
  $('label[for=iSets]').innerHTML = y === 'vias' ? 'Cantidad <small>0 = sin fijar</small>' : 'Series';
}
const closeItem = () => {
  dlg = null;
  $('#item').close();
};
const v = (i) => $('#' + i)?.value.trim() ?? '',
  err = (m) => {
    $('#iErr').textContent = m;
    $('#iErr').hidden = false;
  };
async function submitItem() {
  const { t } = dlg,
    k = t.k,
    touched = new Set([t.b]);
  if (k !== 'week' && !v('iName')) return (err('Escribe un nombre.'), $('#iName').focus());
  if (k === 'block' && t.add) {
    const id = newId(),
      nd = int(v('iDays'), 1, 7),
      ord = Math.max(0, ...list().map((b) => b.order || 0)) + 1;
    const doc = {
      name: v('iName'),
      goal: v('iGoal'),
      order: ord,
      weeks: Array.from({ length: int(v('iWeeks'), 1, 20) }, () => ({
        id: newId(),
        tag: '',
        days: Array.from({ length: nd }, (_, i) => ({
          id: newId(),
          name: String.fromCharCode(65 + i),
          optional: false,
          ex: [],
        })),
      })),
    };
    open.add(id);
    open.add(doc.weeks[0].id);
    if (await saveBlocks([[id, doc]], 'Bloque añadido')) {
      closeItem();
      location.hash = 'plan';
    } else err('No se ha podido guardar. Vuelve a intentarlo.');
    return;
  }
  const B = copy(blocks),
    f = find(t, B);
  if (!f.b) return err('Este bloque ya no existe.');
  let o = t.add ? { id: newId() } : f.o;
  if (!o || (!t.add && k !== 'block' && f.i < 0)) return err('Este elemento ya no existe.');
  if (k === 'block') {
    o.name = v('iName');
    o.goal = v('iGoal');
  }
  if (k === 'week') {
    if (t.add) {
      f.b.weeks = arr(f.b.weeks);
      const l = f.b.weeks[f.b.weeks.length - 1];
      if ($('#iCopy').checked && l) o = fresh('week', l);
      else o.days = [];
      f.b.weeks.push(o);
      open.add(o.id);
    }
    o.tag = v('iTag');
  }
  if (k === 'day') {
    o.name = v('iName');
    o.optional = $('#iOpt').checked;
    if (t.add) {
      o.ex = [];
      f.w.days = [...arr(f.w.days), o];
    }
  }
  if (k === 'ex') {
    const y = $('#itemF [name=iType]:checked').value,
      n = { id: o.id, name: v('iName'), type: y, note: v('iNote') };
    if ((y === 'tiempo' || y === 'series') && $('#iBw').checked) n.bw = true;
    if (y === 'tiempo' || y === 'series') n.uni = $('#iUni').checked;
    if (y === 'vias') {
      n.boulder = $('#iScale-bloque').checked;
      n.grades = [v('iG1'), v('iG2')].filter(Boolean);
      // Si coincide con el nombre no se guarda: así sigue al nombre cuando cambie.
      if (plannedGrades(n).join() === namedGrades(n).join()) delete n.grades;
    }
    if (y !== 'libre') n.sets = int(v('iSets'), y === 'vias' ? 0 : 1, 50);
    if (y === 'series') {
      n.reps = v('iReps');
      n.setRest = int(v('iSetRest'), 0, 3600);
    }
    if (y === 'tiempo') {
      n.reps = int(v('iTimes'), 1, 50);
      n.work = int(v('iWork'), 1, 3600);
      n.rest = int(v('iRest'), 0, 3600);
      n.setRest = int(v('iSetRest'), 0, 3600);
    }
    if (t.add) {
      if (!f.d) return err('Este día ya no existe.');
      f.d.ex = [...arr(f.d.ex), n];
      if ($('#iAll').checked)
        arr(f.b.weeks).forEach((w) =>
          arr(w.days).forEach((d) => {
            if (d.id !== f.d.id && same(d.name, f.d.name)) d.ex = [...arr(d.ex), { ...n, id: newId() }];
          }),
        );
    } else {
      f.a[f.i] = n;
      if (!$('#uniAll').hidden && $('#iUniAll').checked)
        for (const [id, b] of Object.entries(B))
          for (const w of arr(b.weeks))
            for (const d of arr(w.days))
              for (const x of arr(d.ex))
                if (x !== n && x.type === y && same(x.name, o.name)) {
                  x.uni = n.uni;
                  touched.add(id);
                }
    }
  }
  if (
    await saveBlocks(
      [...touched].map((id) => [id, B[id]]),
      'Guardado',
    )
  )
    closeItem();
  else err('No se ha podido guardar. Vuelve a intentarlo.');
}
async function act(a) {
  const { t } = dlg,
    k = t.k;
  if (a === 'close') return closeItem();
  const step = a === 'up' ? -1 : 1;
  let ch,
    msg = 'Movido',
    undo = false;
  if (k === 'block') {
    const l = list(),
      i = l.findIndex((b) => b.id === t.b),
      o = blocks[t.b];
    if (i < 0) return;
    if (a === 'del') {
      ch = [[t.b, null]];
      msg = 'Bloque borrado';
      undo = true;
    } else if (a === 'dup') {
      const n = l[i + 1]?.order,
        c = {
          ...fresh('block', o),
          name: `${o.name} (copia)`,
          order: n === undefined ? (o.order || 0) + 1 : ((o.order || 0) + n) / 2,
        };
      ch = [[newId(), c]];
      msg = 'Bloque duplicado';
    } else {
      const s = l[i + step];
      if (!s) return err('Ya está en el extremo.');
      ch = [
        [t.b, { ...copy(o), order: s.order }],
        [s.id, { ...copy(blocks[s.id]), order: o.order }],
      ];
    }
  } else {
    const B = copy(blocks),
      f = find(t, B);
    if (!f.a || f.i < 0) return err('Este elemento ya no existe.');
    if (a === 'del') {
      f.a.splice(f.i, 1);
      msg = 'Borrado del plan';
      undo = true;
    } else if (a === 'dup') {
      const c = fresh(k, f.o);
      f.a.splice(f.i + 1, 0, c);
      open.add(c.id);
      msg = 'Duplicado';
    } else {
      const j = f.i + step;
      if (j < 0 || j >= f.a.length) return err('Ya está en el extremo.');
      f.a.splice(j, 0, f.a.splice(f.i, 1)[0]);
    }
    ch = [[t.b, B[t.b]]];
  }
  if (await saveBlocks(ch, msg, undo)) closeItem();
  else err('No se ha podido guardar. Vuelve a intentarlo.');
}

// Temporizador: fases con hora de fin, para que no se retrase aunque la pestaña se ralentice.
let T = null,
  ac = null,
  lock = null;
function beep(f, ms) {
  if (mute || !ac) return;
  try {
    const o = ac.createOscillator(),
      g = ac.createGain(),
      t = ac.currentTime;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + ms / 1000);
  } catch {}
}
function startTimer(e, mode) {
  const s = cur(),
    m = logs(draft(), e.id).s;
  let from = 1;
  while (m[from - 1]?.m && from <= total(e)) from++;
  if (from > total(e)) from = 1;
  T = {
    e,
    sid: s.id,
    rest: mode === 'rest',
    p: mode === 'rest' ? [{ k: 'rest', t: 'Descanso', s: e.setRest }] : phases(e, from),
    i: -1,
    left: 0,
    end: 0,
    paused: false,
    beeped: 0,
  };
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    ac.resume();
  } catch {}
  try {
    navigator.wakeLock
      ?.request('screen')
      .then((l) => {
        T ? (lock = l) : l.release();
      })
      .catch(() => {});
  } catch {}
  $('#tName').textContent = e.name;
  $('#timer').showModal();
  $('#tPause').focus();
  enter(0, Date.now());
  T.int = setInterval(tick, 100);
}
function enter(i, now) {
  T.i = i;
  const p = T.p[i];
  T.beeped = 0;
  if (!p) {
    T.over = true;
    T.paused = false;
    beep(880, 900);
    return paint();
  }
  T.over = false;
  T.end = now + p.s * 1000;
  T.left = p.s * 1000;
  if (p.k === 'wait') beep(660, 500);
  else if (i || T.rest) beep(p.k === 'work' ? 1040 : 520, 450);
  if (T.paused) T.left = p.s * 1000;
  paint();
}
function tick() {
  if (!T || T.paused || T.over || T.p[T.i].k === 'wait') return;
  const now = Date.now();
  while (!T.over && T.p[T.i].k !== 'wait' && now >= T.end) {
    const p = T.p[T.i],
      e = T.end;
    if (p.end) markSet(p.row);
    enter(T.i + 1, e);
  }
  if (!T.over && T.p[T.i].k !== 'wait') {
    T.left = T.end - now;
    const c = Math.ceil(T.left / 1000);
    if (c <= 3 && c > 0 && T.beeped !== c && T.p[T.i].s > 3) {
      T.beeped = c;
      beep(760, 110);
    }
  }
  paint();
}
function markSet(n) {
  const f = drafts[T.sid];
  if (!f) return;
  const l = logs(f, T.e.id);
  doneSet(T.e, l, n - 1);
  T.last = n;
  keep();
  remark(T.e, l.s);
}
function paint() {
  const p = T.p[T.i],
    d = $('#timer'),
    n = T.p[T.i + 1];
  d.className = T.over ? 'work' : p.k === 'wait' ? 'rest' : p.k;
  const c = T.over || p.k === 'wait' ? 0 : Math.max(1, Math.ceil(T.left / 1000));
  const set = (i, t) => {
    const e = $(i);
    if (e.textContent !== t) e.textContent = t;
  };
  set('#tPhase', T.over ? (T.rest ? 'Descanso terminado' : 'Ejercicio terminado') : p.t);
  set(
    '#tNum',
    T.over || p.k === 'wait'
      ? '✓'
      : c < 60
        ? String(c)
        : `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`,
  );
  $('#tNum').className = c >= 60 ? 'long' : '';
  set(
    '#tInfo',
    T.over || T.rest
      ? ''
      : `Serie ${p.set} de ${T.e.sets}${p.side === undefined ? '' : `, ${SIDES[p.side]}`}${T.e.reps > 1 ? `, repetición ${p.rep} de ${T.e.reps}` : ''}`,
  );
  set(
    '#tNext',
    T.over || T.rest || !n
      ? ''
      : n.k === 'wait'
        ? 'Última de la serie'
        : `Después: ${n.t.toLowerCase()}${n.s ? `, ${mmss(n.s)}` : ''}`,
  );
  const q =
    T.last &&
    (T.over || p.k === 'wait' || (p.k === 'rest' && p.rep === 1) || (p.k === 'prep' && p.side === 1))
      ? T.last
      : 0;
  $('#tEff').hidden = !q;
  if (q && T.shown !== q) {
    T.shown = q;
    $('#tEff label').textContent = `Esfuerzo de la ${setName(T.e, q - 1)}`;
    $('#tR').innerHTML = opts(logs(drafts[T.sid], T.e.id).s[q - 1]?.r ?? '');
  }
  $('#tBar i').style.width =
    T.over || p.k === 'wait' ? '100%' : `${Math.max(0, Math.min(100, 100 - T.left / p.s / 10))}%`;
  set('#tPause', T.over ? 'Listo' : p.k === 'wait' ? 'Siguiente serie' : T.paused ? 'Seguir' : 'Pausa');
  $('#tSkip').disabled = T.over;
  $('#tBack').disabled = !T.over && T.i <= 0;
  set('#tMute', `Sonido: ${mute ? 'no' : 'sí'}`);
}
function pause() {
  if (T.over) return $('#timer').close();
  if (T.p[T.i].k === 'wait') return enter(T.i + 1, Date.now());
  T.paused = !T.paused;
  const n = Date.now();
  if (T.paused) T.left = Math.max(0, T.end - n);
  else T.end = n + T.left;
  paint();
}
$('#timer').addEventListener('close', () => {
  clearInterval(T?.int);
  T = null;
  try {
    lock?.release();
  } catch {}
  lock = null;
});
document.addEventListener('keydown', (e) => {
  if (T && e.code === 'Space' && !/^t(Pause|R)$/.test(e.target.id)) {
    e.preventDefault();
    pause();
  }
});
function remark(e, m) {
  const li = document.querySelector(`[data-ex="${CSS.escape(e.id)}"] .body`);
  if (li && cur().id === (T?.sid || cur().id)) {
    const a = document.activeElement?.id;
    li.innerHTML = marksHtml(e, m, false);
    if (a?.startsWith('m-')) document.getElementById(a)?.focus({ preventScroll: true });
  }
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const D = b.dataset,
    s = cur();
  if (D.act) return act(D.act);
  if (D.new || D.edit) return openItem({ k: D.new || D.edit, add: !!D.new, b: D.b, w: D.w, d: D.d, e: D.e });
  if (D.week) {
    const f = flat().filter((x) => x.w.id === D.week),
      n = f.find((x) => x.id === next()?.id) || f[0];
    if (n) pick(n.id);
    else {
      open.add(weeks().find((x) => x.w.id === D.week).b.id);
      open.add(D.week);
      plan();
      location.hash = 'plan';
    }
    document.querySelector(`[data-week="${CSS.escape(D.week)}"]`)?.focus({ preventScroll: true });
  } else if (D.day) {
    pick(D.day);
    document.getElementById('day-' + D.day)?.focus({ preventScroll: true });
  } else if (D.open) {
    pick(D.open);
    location.hash = 'entrenar';
  } else if (D.mark) {
    const x = exs(s).find((x) => x.id === b.closest('.ex').dataset.ex),
      l = logs(draft(), x.id),
      i = +D.mark,
      q = row(l, i),
      v = x.type === 'vias';
    if (!q.m) doneSet(x, l, i);
    else if (v && q.m === 1) q.m = 2;
    else {
      q.m = 0;
      if (v) q.r = q.g = '';
    }
    while (l.s.length && Object.values(l.s[l.s.length - 1]).every((z) => !z)) l.s.pop();
    keep();
    remark(x, l.s);
  } else if (D.timer)
    startTimer(
      exs(s).find((x) => x.id === b.closest('.ex').dataset.ex),
      D.timer,
    );
  else
    switch (b.id) {
      case 'goNext':
        pick(next().id);
        break;
      case 'edit':
        delete drafts[s.id];
        editing = true;
        session();
        break;
      case 'cancel':
        editing = false;
        delete drafts[s.id];
        keep();
        session();
        break;
      case 'skip':
        await saveRec(
          s,
          { status: 'skipped', at: here(s), date: today(), savedAt: Date.now() },
          'Sesión saltada',
          true,
        );
        break;
      case 'del':
        await saveRec(s, null, 'Registro borrado', true);
        break;
      case 'undo': {
        const u = undoFn;
        undoFn = null;
        $('#toast').hidden = true;
        if (u) await u();
        break;
      }
      case 'tPause':
        pause();
        break;
      case 'tClose':
        $('#timer').close();
        break;
      case 'tMute':
        mute = !mute;
        save('mute', mute ? '1' : '0');
        paint();
        break;
      case 'tSkip':
        enter(T.i + 1, Date.now());
        break;
      case 'tBack':
        enter(Math.max(0, Math.min(T.i, T.p.length) - 1), Date.now());
        break;
    }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id === 'itemF') return canSave() && submitItem();
  if (!$('#save')) return;
  const s = cur(),
    f = draft();
  const nn = (z, a, b) => {
      z = String(z ?? '').trim();
      return z !== '' && Number.isFinite(+z) && +z >= a && +z <= b ? +z : null;
    },
    ex = exs(s).map((x) => {
      const l = logs(f, x.id),
        { log: _old, memo: _memo, ...c } = copy(x);
      return {
        ...c,
        log: l.s.map((q, i) => ({
          m: q.m,
          v: nn(q.v, 0, 9999),
          kg: nn(q.kg, -300, 500),
          r: nn(q.r, 1, 10),
          ...(isUni(x) ? { s: 'id'[i % 2] } : {}),
          ...(x.type === 'vias' && q.g ? { g: q.g } : {}),
        })),
        memo: l.n.trim(),
      };
    }),
    bw = ex.some((e) => e.bw) ? nn(bwOf(f), 20, 250) : null;
  await saveRec(
    s,
    {
      status: 'done',
      at: recs[s.id] && s.gone ? at(recs[s.id]) : here(s),
      date: f.date || today(),
      ankle: f.ankle,
      bw,
      notes: f.notes.trim(),
      ex,
      savedAt: Date.now(),
    },
    `Guardada: semana ${s.n}, día ${s.name}`,
  );
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches?.('#f input')) e.preventDefault();
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'filter') {
    filter = t.value;
    dayId = side = '';
    return metrics();
  }
  if (t.id === 'mDay') {
    dayId = t.value;
    metrics();
    return $('#mDay')?.focus();
  }
  if (t.id === 'mSide') {
    side = t.value;
    metrics();
    return $('#mSide')?.focus();
  }
  if (t.dataset.grade) {
    gradePick[t.dataset.grade] = t.value;
    metrics();
    return document.getElementById(t.id)?.focus();
  }
  if (t.id === 'tR' && T) {
    const f = drafts[T.sid];
    if (f) {
      row(logs(f, T.e.id), T.shown - 1).r = t.value;
      keep();
      remark(T.e, logs(f, T.e.id).s);
    }
    return;
  }
  if (t.closest('#itemF')) {
    if (t.name === 'iType') kinds();
    if (t.id === 'iUni') dlg.uni = true;
    if (t.id === 'iReps' && dlg.t.add && !dlg.uni)
      $('#iUni').checked = isUni({ type: 'series', reps: t.value });
    if ($('#uniAll')) $('#uniAll').hidden = !dlg.uni || $('#iUni').checked === $('#iUni').defaultChecked;
    // En un ejercicio nuevo, la escala sigue al nombre hasta que se elige a mano.
    if (t.name === 'iScale') dlg.scaled = true;
    if (t.id === 'iName' && dlg.t.add && !dlg.scaled && $('#iScale-via'))
      $(`#iScale-${scaleOf({ name: t.value })}`).checked = true;
    if (t.id === 'iG1' || t.id === 'iG2') dlg.graded = true;
    // El grado previsto también sigue al nombre mientras no se elija aquí.
    if ((t.id === 'iName' || t.name === 'iScale') && $('#iG1')) {
      const boulder = $('#iScale-bloque').checked;
      planSel(
        dlg.graded || dlg.ownGrades
          ? [v('iG1'), v('iG2')].filter(Boolean)
          : namedGrades({ name: v('iName'), boulder }),
      );
    }
    dlg.vals = Object.fromEntries(
      [...$('#itemF').querySelectorAll('input')].map((x) => [
        x.id,
        /radio|checkbox/.test(x.type) ? x.checked : x.value,
      ]),
    );
    return;
  }
  if (!t.closest('#f')) return;
  const f = draft();
  if (t.dataset.f) logs(f, t.closest('.ex').dataset.ex)[t.dataset.f] = t.value;
  else if (t.dataset.c) {
    const x = exs(cur()).find((x) => x.id === t.closest('.ex').dataset.ex),
      l = logs(f, x.id),
      i = +t.dataset.s,
      q = row(l, i);
    q[t.dataset.c] = t.value;
    if (!q.m && t.value !== '') {
      doneSet(x, l, i);
      const b = t.closest('.ex').querySelector(`[data-mark="${i}"]`);
      b.className = 'mark m1';
      b.setAttribute(
        'aria-label',
        b.getAttribute('aria-label').replace('pendiente', x.type === 'vias' ? SENT(x) : 'hecha'),
      );
      t.closest('.set')
        ?.querySelectorAll('input, select')
        .forEach((o) => {
          if (o !== t && o.value === '') o.value = q[o.dataset.c] ?? '';
        });
      if (x.type === 'vias' && !total(x)) {
        const id = t.id;
        keep();
        remark(x, l.s);
        document.getElementById(id)?.focus({ preventScroll: true });
      }
    }
  } else if (t.type === 'radio') {
    f[t.name] = +t.value;
    warn();
  } else f[t.id] = t.value;
  keep();
});
$('#item').addEventListener('close', () => (dlg = null));
document.addEventListener(
  'toggle',
  (e) => {
    const k = e.target.dataset?.key;
    if (k) e.target.open ? open.add(k) : open.delete(k);
  },
  true,
);
// La fecha sigue siendo la de hoy aunque la página lleve horas abierta, salvo que la cambies.
document.addEventListener('visibilitychange', () => {
  const d = $('#date');
  if (!document.hidden && d && !draft().date) d.value = today();
  if (!document.hidden && T)
    try {
      navigator.wakeLock
        ?.request('screen')
        .then((l) => {
          T ? (lock = l) : l.release();
        })
        .catch(() => {});
    } catch {}
});
addEventListener('hashchange', () => {
  if (!store) return;
  show();
  scrollTo(0, 0);
});

// Trae cambios hechos en otro dispositivo sin tocar lo que se está escribiendo.
let lastLoad = 0;
export async function refresh(force) {
  if (!store || busy || (!force && (T || dlg || Date.now() - lastLoad < 30000))) return;
  try {
    const d = await store.load();
    if (busy) return;
    lastLoad = Date.now();
    const changed = JSON.stringify([blocks, recs]) !== JSON.stringify([d.blocks, d.sessions]);
    blocks = d.blocks;
    recs = d.sessions;
    if (changed) all();
  } catch (e) {
    if (e.code === 'no-access') location.reload();
  }
}
document.addEventListener('visibilitychange', () => document.hidden || refresh());

export const currentData = () => ({ blocks, sessions: recs });

// store: load(), save(colección, id, doc) y remove(colección, id). Se llama una vez, con el acceso ya aprobado.
export async function mount({ store: s, userId, accountView }) {
  prefix = `rumbo:${userId}:`;
  onAccount = accountView;
  try {
    drafts = JSON.parse(localStorage.getItem(prefix + 'drafts')) || {};
  } catch {}
  const d = await s.load();
  store = s;
  blocks = d.blocks;
  recs = d.sessions;
  loaded = true;
  lastLoad = Date.now();
  show();
  all();
  center();
}
