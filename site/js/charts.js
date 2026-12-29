// Gráficas SVG de una sola serie: línea o dispersión con el valor dentro del punto.
import { esc, fmt, ticks } from './logic.js';

let plots = [];
export const plot = (t, o) => {
  plots.push(o);
  return `<div class="plot"><h4>${esc(t)}</h4><svg data-plot="${plots.length - 1}" role="group" aria-label="${esc(t)}"></svg></div>`;
};
function draw(svg) {
  const o = plots[svg.dataset.plot],
    w = svg.clientWidth;
  if (!o || !w) return;
  const h = o.h || 190,
    L = 42,
    Rr = 22,
    Tt = 20,
    B = o.xName ? 44 : 28,
    ys = o.pts.flatMap((p) => [p.y, p.y2]).filter((v) => v !== undefined && v !== null),
    yt =
      o.range || ticks(Math.min(...ys) - (o.scatter ? 1 : 0), Math.max(...ys) + (o.scatter ? 1 : 0), o.int),
    F = o.fy || fmt,
    y0 = yt[0],
    y1 = yt[yt.length - 1],
    Y = (v) => h - B - ((v - y0) / (y1 - y0)) * (h - B - Tt);
  let X,
    xl = '';
  if (o.scatter) {
    const xs = o.pts.map((p) => p.x),
      xt = ticks(Math.min(...xs), Math.max(...xs)),
      a = xt[0],
      b = xt[xt.length - 1];
    X = (p) => L + 14 + ((p.x - a) / (b - a)) * (w - L - Rr - 14);
    xl = xt
      .map((v) => `<text x="${X({ x: v })}" y="${h - B + 18}" text-anchor="middle">${esc(fmt(v))}</text>`)
      .join('');
  } else {
    const n = o.pts.length;
    X = (p, i) => (n === 1 ? (L + w - Rr) / 2 : L + 12 + (i * (w - L - Rr - 12)) / (n - 1));
    const k = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((w - L - Rr) / 54))));
    xl = o.pts
      .map((p, i) =>
        (n - 1 - i) % k
          ? ''
          : `<text x="${X(p, i)}" y="${h - B + 18}" text-anchor="middle">${esc(p.l)}</text>`,
      )
      .join('');
  }
  if (o.two) return drawTwo(svg, o, { w, h, X, Y, yt, xl, F, L, Rr });
  const c = o.pts.map((p, i) => [X(p, i), Y(p.y)]),
    last = c.length - 1;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.style.height = h + 'px';
  svg.innerHTML =
    yt
      .map(
        (v) =>
          `<line class="g" x1="${L}" x2="${w - Rr / 2}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${esc(F(v))}</text>`,
      )
      .join('') +
    xl +
    (o.xName
      ? `<text x="${(L + w - Rr) / 2}" y="${h - 4}" text-anchor="middle">${esc(o.xName)}</text>`
      : '') +
    (o.scatter ? '' : `<path class="l" d="M${c.map((q) => q.map((z) => z.toFixed(1)).join()).join('L')}"/>`) +
    c
      .map(
        (q, i) =>
          `<circle class="p" cx="${q[0]}" cy="${q[1]}" r="${o.scatter ? 15 : 5}"/>${o.scatter ? `<text class="in2" x="${q[0]}" y="${q[1] + 4.5}" text-anchor="middle">${esc(o.pts[i].t)}</text>` : ''}`,
      )
      .join('') +
    (o.scatter
      ? ''
      : `<text class="v" x="${c[last][0]}" y="${c[last][1] - 11}" text-anchor="middle">${esc(F(o.pts[last].y))}</text>`) +
    c
      .map(
        (q, i) =>
          `<circle class="hit" tabindex="0" role="img" aria-label="${esc(o.pts[i].tip.replace(/\n/g, ', '))}" data-tip="${esc(o.pts[i].tip)}" cx="${q[0]}" cy="${q[1]}" r="16"/>`,
      )
      .join('');
}
// Dos líneas con la misma escala: y continua, y2 discontinua.
function drawTwo(svg, o, { w, h, X, Y, yt, xl, F, L, Rr }) {
  const line = (k, cls) => {
    const c = o.pts.flatMap((p, i) => (p[k] === null ? [] : [[X(p, i), Y(p[k])]]));
    return (
      `<path class="l ${cls}" d="M${c.map((q) => q.map((z) => z.toFixed(1)).join()).join('L')}"/>` +
      c.map((q) => `<circle class="p ${cls}" cx="${q[0]}" cy="${q[1]}" r="5"/>`).join('')
    );
  };
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.style.height = h + 'px';
  svg.innerHTML =
    yt
      .map(
        (v) =>
          `<line class="g" x1="${L}" x2="${w - Rr / 2}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${esc(F(v))}</text>`,
      )
      .join('') +
    xl +
    line('y', '') +
    line('y2', 'b') +
    o.pts
      .map((p, i) => {
        const ys = [p.y, p.y2].filter((v) => v !== null).map(Y);
        return `<rect class="hit" tabindex="0" role="img" aria-label="${esc(p.tip.replace(/\n/g, ', '))}" data-tip="${esc(p.tip)}" x="${X(p, i) - 16}" y="${Math.min(...ys) - 16}" width="32" height="${Math.max(...ys) - Math.min(...ys) + 32}"/>`;
      })
      .join('');
}
const ro = new ResizeObserver((es) => es.forEach((e) => draw(e.target)));

export function clearPlots() {
  plots = [];
  ro.disconnect();
}
export function showPlots(el) {
  el.querySelectorAll('svg[data-plot]').forEach((s) => {
    draw(s);
    ro.observe(s);
  });
}
