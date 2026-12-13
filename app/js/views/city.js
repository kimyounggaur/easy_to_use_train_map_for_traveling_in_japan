// 도시별 쉬운 노선도 (설계 8-8). SVG로 그리고 끌기·확대, 역 누르기, 노선 강조, 경로 그리기.
import { h, toast } from '../ui/dom.js';
import { fetchJSON, loadCore, loadGraph } from '../core/store.js';
import { buildGraph, findRoutes } from '../core/graph.js';
import { go, replace } from '../router.js';
import { airportPanel } from '../ui/airport.js';
import { airportValue } from '../core/airports.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v);
  for (const kid of kids.flat()) if (kid != null) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
};

const C = { city: null, data: null, root: null, svg: null, vb: null, base: null, sel: null, route: null, pending: null };

// 같은 구간을 여러 노선이 지나면 나란히 벌려 그린다
function lineGeometry(city) {
  const P = city.stations;
  const share = new Map();
  const ek = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const L of city.lines) for (const path of L.paths) for (let i = 1; i < path.length; i++) {
    const k = ek(path[i - 1], path[i]);
    if (!share.has(k)) share.set(k, []);
    if (!share.get(k).includes(L.id)) share.get(k).push(L.id);
  }
  const GAP = 5;
  return city.lines.map((L) => ({
    L,
    d: L.paths.map((path) => {
      const pts = path.map((key, i) => {
        let ox = 0, oy = 0, n = 0;
        for (const j of [i - 1, i + 1]) {
          if (j < 0 || j >= path.length) continue;
          const ids = share.get(ek(key, path[j]));
          n++;
          if (ids.length < 2) continue;
          const [a, b] = key < path[j] ? [key, path[j]] : [path[j], key];
          const A = P[a], B = P[b];
          const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1;
          const off = (ids.indexOf(L.id) - (ids.length - 1) / 2) * GAP;
          ox += (-dy / d) * off; oy += (dx / d) * off;
        }
        return [P[key].x + (n ? ox / n : 0), P[key].y + (n ? oy / n : 0)];
      });
      return 'M' + pts.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L');
    }).join(''),
  }));
}

// 공항 역 옆 비행기 자리: 가까운 역 점과 역 이름 칸(이 역 것도)을 피해 가장 빈 곳
const LABEL_BOX = { r: [9, -8, 1, 8], l: [-9, -8, -1, 8], t: [0, -22, 0, -8], b: [0, 6, 0, 20], tr: [7, -20, 1, -6], br: [7, 5, 1, 19], tl: [-7, -20, -1, -6], bl: [-7, 5, -1, 19] };
function labelBox(o) {
  const lb = LABEL_BOX[o.label] || LABEL_BOX.r;
  const w = o.ko.length * 12.5;
  const x0 = o.x + lb[0] + (lb[2] < 0 ? -w : lb[2] === 0 ? -w / 2 : 0);
  return [x0, o.y + lb[1], x0 + w, o.y + lb[3]];
}
function planeSpot(city, st, taken = []) {
  const near = Object.values(city.stations).filter((o) => Math.abs(o.x - st.x) < 260 && Math.abs(o.y - st.y) < 90);
  const boxes = near.map(labelBox);
  const [, , W, H] = city.viewBox;
  const R = 10;
  let best = null;
  for (const r of [18, 24, 32, 42]) for (let k = 0; k < 16; k++) {
    const t = (k / 16) * Math.PI * 2 - Math.PI / 2;
    const x = st.x + Math.cos(t) * r, y = st.y + Math.sin(t) * r;
    const hits = boxes.filter((b) => x > b[0] - R && x < b[2] + R && y > b[1] - R && y < b[3] + R).length;
    const dots = near.filter((o) => Math.hypot(o.x - x, o.y - y) < R + 7).length;
    const planes = taken.filter((q) => Math.hypot(q[0] - x, q[1] - y) < 2 * R + 2).length;
    const out = x < R || y < R || x > W - R || y > H - R ? 1 : 0;
    const score = (hits + dots + planes + out) * 100 + r;
    if (!best || score < best[0]) best = [score, x, y];
  }
  return [Math.round(best[1]), Math.round(best[2])];
}

function draw() {
  const city = C.city;
  const [, , W, H] = city.viewBox;
  const geo = lineGeometry(city);
  const gLines = s('g', { class: 'c-lines' }, geo.map(({ L, d }) => s('path', { d, stroke: L.color, 'data-line': L.id, class: `ln cls-${L.cls}` })));
  const gHl = s('g', { class: 'c-hl' });
  const lab = { r: ['start', 9, 4], l: ['end', -9, 4], t: ['middle', 0, -10], b: ['middle', 0, 19], tr: ['start', 7, -8], br: ['start', 7, 17], tl: ['end', -7, -8], bl: ['end', -7, 17] };
  const gSt = s('g', { class: 'c-st' }, Object.entries(city.stations).map(([key, st]) => {
    const [anchor, dx, dy] = lab[st.label] || lab.r;
    return s('g', { class: `st${st.major ? ' major' : ''}`, 'data-st': key, tabindex: 0, role: 'button', 'aria-label': `${st.ko} (${st.ja})` },
      s('circle', { cx: st.x, cy: st.y, r: st.major ? 6.5 : 4.5 }),
      s('text', { x: st.x + dx, y: st.y + dy, 'text-anchor': anchor }, st.ko));
  }));
  // 공항 (공항 설계 7-5): 공항 역 옆 작은 비행기, 공항 방면 화살표의 비행기, 가장자리 꼬리표
  const apName = (a) => C.data?.apById?.get(a)?.ko || '공항';
  const apBtn = (a, label, ...kids) => s('g', { class: 'ap', 'data-ap': a, tabindex: 0, role: 'button', 'aria-label': label }, ...kids);
  const gBeyond = s('g', { class: 'c-beyond' }, (city.beyond || []).map((b) => {
    const st = city.stations[b.st];
    const text = s('text', { x: st.x, y: st.y + 34, 'text-anchor': 'middle' }, `→ ${b.a ? '✈ ' : ''}${b.text}`);
    return b.a ? apBtn(b.a, `${apName(b.a)}: ${b.text}`, text) : text;
  }));
  const taken = [];
  const gAp = s('g', { class: 'c-ap' },
    (city.airports || []).flatMap(({ a, st: keys }) => keys.map((key) => {
      const st = city.stations[key];
      const [x, y] = planeSpot(city, st, taken);
      taken.push([x, y]);
      return apBtn(a, `${apName(a)} (${st.ko})`, s('circle', { cx: x, cy: y, r: 9 }), s('text', { x, y: y + 4, 'text-anchor': 'middle' }, '✈'));
    })),
    (city.edges || []).map((e) => {
      const [x, y, anchor] = { nw: [24, 36, 'start'], ne: [W - 24, 36, 'end'], sw: [24, H - 24, 'start'], se: [W - 24, H - 24, 'end'] }[e.side] || [24, 36, 'start'];
      const arrow = { nw: '↖', ne: '↗', sw: '↙', se: '↘' }[e.side] || '';
      return apBtn(e.a, `${apName(e.a)}: ${e.text}`, s('text', { x, y, 'text-anchor': anchor, class: 'edge' }, `${anchor === 'start' ? arrow + ' ' : ''}✈ ${e.text}${anchor === 'end' ? ' ' + arrow : ''}`));
    }));
  C.svg = s('svg', { class: 'citymap', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': `${city.ko} 쉬운 노선도` }, gLines, gHl, gSt, gBeyond, gAp);
  C.base = [0, 0, W, H];
  C.vb = [...C.base];
  return C.svg;
}

// ---------- 끌기·확대 ----------
function setVB(vb) {
  const [, , W, H] = C.base;
  const w = Math.min(Math.max(vb[2], W / 7), W * 1.6), hh = w * (vb[3] / vb[2]);
  const x = Math.min(Math.max(vb[0], -w * 0.5), W - w * 0.5), y = Math.min(Math.max(vb[1], -hh * 0.5), H - hh * 0.5);
  C.vb = [x, y, w, hh];
  C.svg.setAttribute('viewBox', C.vb.map((v) => v.toFixed(1)).join(' '));
  const px = C.svg.getBoundingClientRect().width / w;
  C.svg.classList.toggle('near', px >= 0.8);
}
function zoomAt(f, cx, cy) {
  const [x, y, w, hh] = C.vb;
  const r = C.svg.getBoundingClientRect();
  const px = cx == null ? 0.5 : (cx - r.left) / r.width, py = cy == null ? 0.5 : (cy - r.top) / r.height;
  const w2 = w / f, h2 = hh / f;
  setVB([x + (w - w2) * px, y + (hh - h2) * py, w2, h2]);
}
function fit() {
  const r = C.svg.getBoundingClientRect();
  const [, , W, H] = C.base;
  const ar = r.width / Math.max(r.height, 1);
  if (W / H > ar) setVB([0, (H - W / ar) / 2, W, W / ar]); else setVB([(W - H * ar) / 2, 0, H * ar, H]);
}
function focusOn(key, scale = 2.4) {
  const st = C.city.stations[key];
  const [, , W] = C.base;
  const r = C.svg.getBoundingClientRect();
  const w = W / scale, hh = w * (r.height / Math.max(r.width, 1));
  const wideSheet = matchMedia('(min-width: 980px)').matches;
  setVB([st.x - w * (wideSheet ? 0.62 : 0.5), st.y - hh * (wideSheet ? 0.5 : 0.3), w, hh]);
}
// 점 묶음이 시트에 가리지 않는 곳에 들어오게 맞춘다
function fitPoints(pts) {
  if (!pts.length) return;
  const r = C.svg.getBoundingClientRect();
  const wide = matchMedia('(min-width: 980px)').matches;
  const [vx0, vx1, vy0, vy1] = wide ? [400, r.width - 70, 70, r.height - 30] : [20, r.width - 60, 70, r.height * 0.45];
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), pad = 30;
  const bx0 = Math.min(...xs) - pad, bx1 = Math.max(...xs) + pad, by0 = Math.min(...ys) - pad, by1 = Math.max(...ys) + pad;
  const k = Math.max((bx1 - bx0) / Math.max(vx1 - vx0, 50), (by1 - by0) / Math.max(vy1 - vy0, 50), C.base[2] / 7 / r.width);
  const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2;
  C.vb = [cx - ((vx0 + vx1) / 2) * k, cy - ((vy0 + vy1) / 2) * k, r.width * k, r.height * k];
  C.svg.setAttribute('viewBox', C.vb.map((v) => v.toFixed(1)).join(' '));
  C.svg.classList.toggle('near', 1 / k >= 0.8);
}
function panzoom(svg) {
  const pts = new Map();
  let last = null, moved = 0;
  svg.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; last = null; });
  svg.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    const prev = pts.get(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    const r = svg.getBoundingClientRect(), k = C.vb[2] / r.width;
    if (pts.size === 1) {
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 6) { if (!svg.hasPointerCapture(e.pointerId)) svg.setPointerCapture(e.pointerId); setVB([C.vb[0] - dx * k, C.vb[1] - dy * k, C.vb[2], C.vb[3]]); }
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (last) zoomAt(d / last, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      last = d; moved += 10;
    }
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) last = null; };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX, e.clientY); }, { passive: false });
  svg.addEventListener('click', (e) => {
    if (moved > 8) return;
    const ap = e.target.closest('[data-ap]');
    if (ap) { selectAirport(ap.dataset.ap); return; }
    const g = e.target.closest('[data-st]');
    if (g) selectStation(g.dataset.st);
    else { const l = e.target.closest('[data-line]'); if (l) selectLine(l.dataset.line); }
  });
  svg.addEventListener('keydown', (e) => {
    const ap = e.target.closest?.('[data-ap]');
    if (ap && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectAirport(ap.dataset.ap); return; }
    const g = e.target.closest?.('[data-st]');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectStation(g.dataset.st); }
  });
}

// ---------- 시트 ----------
function sheet(nodes) {
  C.sheet.body.replaceChildren(...nodes.filter(Boolean));
  C.sheet.el.hidden = false;
  C.sheet.body.scrollTop = 0;
}
function closeSheet() {
  C.sheet.el.hidden = true;
  clearHL();
  C.sel = null;
  C.route = null;
  replace(`city/${C.city.id}`, null);
}
function clearHL() {
  C.svg.classList.remove('dim');
  C.svg.querySelectorAll('.on').forEach((el) => el.classList.remove('on'));
  C.svg.querySelector('.c-hl').replaceChildren();
}
const linesAt = (key) => C.city.lines.filter((L) => L.paths.some((p) => p.includes(key)));

function selectStation(key) {
  const st = C.city.stations[key];
  if (!st) return;
  clearHL();
  C.sel = key;
  C.svg.querySelector(`[data-st="${key}"]`)?.classList.add('on');
  const ref = st.ref[0];
  const nat = C.data.byId.get(ref);
  const pending = C.pending && C.pending.key !== key ? C.pending : null;
  sheet([
    ...airportLines(st.ref),
    h('div', { class: 'st-name' }, h('h2', {}, st.ko)),
    h('p', { class: 'st-sub' }, h('span', { class: 'jp', lang: 'ja' }, st.ja)),
    pending ? h('p', { class: 'note' }, `출발: ${C.city.stations[pending.key].ko}. 이 역을 도착으로 하면 길을 찾습니다.`) : null,
    h('div', { class: 'row' },
      pending
        ? h('button', { class: 'btn primary', onclick: () => go(`city/${C.city.id}`, { from: pending.ref, to: ref }) }, '여기로 도착')
        : h('button', { class: 'btn primary', onclick: () => { C.pending = { key, ref }; closeSheet(); toast(`${st.ko}에서 출발합니다. 도착할 역을 누르세요`); } }, '여기서 출발'),
      h('a', { class: 'btn', href: `#/map?s=${ref}` }, '실제 지도에서 보기'),
      h('button', { class: 'btn', onclick: () => import('./trip.js').then((m) => m.addStation(nat)).then((ok) => ok && toast(`${st.ko}역을 내 여행에 담았습니다`)) }, '내 여행에 담기'),
    ),
    h('div', { class: 'sec' }, '이 그림에서 지나는 노선'),
    h('ul', { class: 'list' }, linesAt(key).map((L) => h('li', {}, h('button', { onclick: () => selectLine(L.id) },
      h('span', { class: 'dot', '--c': L.color }), h('span', {}, L.ko), h('span', { class: 'm' }, [L.code, L.op].filter(Boolean).join(' · ')))))),
    h('p', { class: 'note' }, '운임과 엘리베이터 같은 역 안내는 확인한 역에만 나옵니다. 이 역은 아직 확인한 안내가 없습니다.'),
  ]);
  replace(`city/${C.city.id}`, { s: ref });
}

// 역 시트 맨 위 줄: "✈ 하네다공항 제3터미널". 누르면 공항 시트
function airportLines(refs) {
  const out = [];
  for (const a of C.data.airports || []) {
    const terms = a.terms.filter((t) => t.links.some((l) => (l.mode === 'rail' || l.mode === 'walk') && refs.includes(l.sid)));
    if (!terms.length) continue;
    const where = a.terms.length > 1 ? ` ${terms.map((t) => t.ko).join(', ')}` : '';
    out.push(h('button', { class: 'ap-link', onclick: () => selectAirport(a.id) }, h('span', { class: 'ap-mark', 'aria-hidden': 'true' }, '✈'), ` ${a.ko}${where}`));
  }
  return out;
}

function selectAirport(icao) {
  const a = C.data.apById?.get(icao);
  if (!a) return;
  clearHL();
  C.sel = null;
  const keyOfRef = (id) => Object.entries(C.city.stations).find(([, st]) => st.ref.includes(id))?.[0];
  C.svg.querySelectorAll(`[data-ap="${icao}"]`).forEach((el) => el.classList.add('on'));
  sheet(airportPanel(C.data, a, {
    onStation: (i) => {
      const id = C.data.stations[i].id;
      const key = keyOfRef(id);
      if (key) { selectStation(key); focusOn(key); } else go('map', { s: id });
    },
    onFrom: (x) => go('route', { from: airportValue(x) }),
    onTo: (x) => go('route', { to: airportValue(x) }),
    onTrip: (x) => import('./trip.js').then((m) => m.addAirport(x)).then((ok) => toast(ok ? `${x.ko}을 내 여행에 담았습니다` : '이미 담긴 공항입니다')),
  }).concat(h('a', { class: 'btn', href: `#/map?a=${icao}` }, '실제 지도에서 보기')));
}

function selectLine(id) {
  const L = C.city.lines.find((x) => x.id === id);
  if (!L) return;
  clearHL();
  C.svg.classList.add('dim');
  C.svg.querySelectorAll(`[data-line="${id}"]`).forEach((el) => el.classList.add('on'));
  new Set(L.paths.flat()).forEach((k) => C.svg.querySelector(`[data-st="${k}"]`)?.classList.add('on'));
  sheet([
    h('div', { class: 'st-name' }, h('span', { class: 'dot', '--c': L.color, style: { width: '16px', height: '16px' } }), h('h2', {}, L.ko)),
    h('p', { class: 'st-sub' }, h('span', { class: 'jp', lang: 'ja' }, L.ja), L.op ? ` · ${L.op}` : '', L.code ? ` · ${L.code}` : ''),
    ...L.paths.map((path) => h('ol', { class: 'seq', '--c': L.color }, (L.loop && path[0] === path.at(-1) ? path.slice(0, -1) : path).map((k) => h('li', {}, h('button', { onclick: () => { selectStation(k); focusOn(k); } }, C.city.stations[k].ko, h('span', { class: 'm jp', lang: 'ja' }, C.city.stations[k].ja)))))),
    h('p', { class: 'note' }, '이 그림 범위 안의 역만 보입니다.'),
  ]);
}

// 경로: 전국 자료로 찾고, 이 그림에 있는 역만 이어 그린다
async function showRoute(from, to) {
  const graph = await loadGraph();
  const G = buildGraph(graph, C.data.lines, C.data.stations);
  const a = C.data.byId.get(from), b = C.data.byId.get(to);
  if (!a || !b) return;
  const rs = findRoutes(G, a.i, b.i);
  if (!rs.length) { toast('철도로 이어지는 길을 찾지 못했습니다'); return; }
  const r = rs[0];
  const keyOfRef = new Map();
  for (const [k, st] of Object.entries(C.city.stations)) for (const id of st.ref) keyOfRef.set(id, k);
  clearHL();
  C.svg.classList.add('dim');
  const hl = C.svg.querySelector('.c-hl');
  let missing = false;
  const all = [];
  for (const leg of r.legs) {
    const ids = leg.type === 'ride' ? leg.stations : [leg.from, leg.to];
    const keys = ids.map((i) => keyOfRef.get(C.data.stations[i].id));
    if (keys.some((k) => !k)) missing = true;
    const pts = keys.filter(Boolean).filter((k, i, arr) => k !== arr[i - 1]).map((k) => C.city.stations[k]);
    const color = leg.type === 'ride' ? (C.city.lines.find((L) => L.nat === leg.line)?.color || C.data.lines[leg.line].color || '#555') : '#888';
    all.push(...pts);
    if (pts.length >= 2) hl.append(s('path', { d: 'M' + pts.map((p) => `${p.x} ${p.y}`).join('L'), stroke: color, class: leg.type === 'walk' ? 'walk' : null }));
    keys.filter(Boolean).forEach((k) => C.svg.querySelector(`[data-st="${k}"]`)?.classList.add('on'));
  }
  const { renderRoute } = await import('./route.js');
  const nodes = await renderRoute(C.data, { from, to }, { draw: () => {} });
  sheet([
    ...nodes,
    missing ? h('p', { class: 'note' }, '길 일부가 이 그림 밖을 지납니다. 실제 지도에서 전체 길을 보세요.') : null,
    h('a', { class: 'btn', href: `#/route?from=${from}&to=${to}` }, '실제 지도에서 길 보기'),
  ]);
  fitPoints(all);
}

export async function show(root, id, query) {
  const index = await fetchJSON('cities/index.json').catch(() => ({ cities: [] }));
  if (!id) {
    C.city = null;
    root.replaceChildren(h('div', { class: 'page' }, h('h1', {}, '도시별 쉬운 노선도'),
      index.cities.length ? h('div', { class: 'city-list' }, index.cities.map((c) => h('a', { class: 'btn', href: `#/city/${c.id}` }, c.ko))) : h('p', {}, '준비 중입니다.')));
    return;
  }
  if (!index.cities.find((c) => c.id === id)) {
    C.city = null;
    root.replaceChildren(h('div', { class: 'page' }, h('h1', {}, '그런 도시가 없습니다'), h('a', { href: '#/city' }, '도시 목록')));
    return;
  }
  if (!C.city || C.city.id !== id || !root.querySelector('.citymap')) {
    const [city, data] = await Promise.all([fetchJSON(`cities/${id}.json`), loadCore()]);
    C.city = city; C.data = data; C.pending = null;
    const body = h('div', { class: 'body' });
    const el = h('aside', { class: 'sheet', hidden: true, 'aria-label': '자세히' },
      h('div', { class: 'grip' }, h('button', { class: 'handle', 'aria-label': '시트 크게·작게', onclick: () => el.classList.toggle('tall') }), h('button', { class: 'x', 'aria-label': '닫기', onclick: closeSheet }, '×')), body);
    C.sheet = { el, body };
    const svg = draw();
    panzoom(svg);
    const legend = h('div', { class: 'legend city-legend', hidden: true },
      h('ul', { class: 'list' }, city.lines.map((L) => h('li', {}, h('button', { onclick: () => { selectLine(L.id); legend.hidden = true; } }, h('span', { class: 'dot', '--c': L.color }), h('span', {}, L.ko), h('span', { class: 'm' }, L.code || ''))))));
    const tools = h('div', { class: 'maptools' },
      h('button', { class: 'tool', 'aria-label': '확대', onclick: () => zoomAt(1.4) }, '+'),
      h('button', { class: 'tool', 'aria-label': '축소', onclick: () => zoomAt(1 / 1.4) }, '−'),
      h('button', { class: 'tool txt', onclick: fit }, '전체'),
      h('button', { class: 'tool txt', 'aria-expanded': 'false', onclick: (e) => { legend.hidden = !legend.hidden; e.currentTarget.setAttribute('aria-expanded', String(!legend.hidden)); } }, '노선'));
    const head = h('nav', { class: 'cityhead', 'aria-label': '다른 지도' },
      h('strong', {}, `${city.ko} 쉬운 노선도`),
      ...index.cities.filter((c) => c.id !== id).map((c) => h('a', { href: `#/city/${c.id}` }, c.ko)),
      h('a', { href: '#/map' }, '전국 지도'));
    const foot = h('p', { class: 'citynote' }, city.note);
    root.replaceChildren(h('div', { class: 'citywrap' }, svg), head, tools, legend, foot, el);
    await new Promise((r) => requestAnimationFrame(r));
    fit();
  }
  const sId = query.get('s'), from = query.get('from'), to = query.get('to');
  if (from && to) { C.route = { from, to }; C.pending = null; await showRoute(from, to); }
  else if (sId) {
    const key = Object.entries(C.city.stations).find(([, st]) => st.ref.includes(sId))?.[0];
    if (key) { selectStation(key); focusOn(key); }
  }
}
