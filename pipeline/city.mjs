// 도시별 쉬운 노선도 자료를 만든다 (설계 8-8, "가. 좌표를 적는" 방법을 자동으로)
// 실제 역 위치에서 시작해 가운데를 넓히고(어안 렌즈처럼), 역 사이를 고르게 벌리고,
// 선을 가로·세로·45도 쪽으로 당겨 단순한 그림을 만든다. 손으로 고칠 곳은 pipeline/manual/cities/<id>-fix.csv (ja 또는 역 ID,x,y: 다 맞춘 뒤의 그림 좌표).
// 입력: app/data/{stations,lines,meta}.json  출력: app/data/cities/<id>.json, app/data/cities/index.json
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import config from './cities.config.mjs';

const P = (f) => new URL('../' + f, import.meta.url);
const J = (f) => JSON.parse(readFileSync(P(f), 'utf8'));
const dec = ({ cols, rows }) => rows.map((r, i) => Object.assign(Object.fromEntries(cols.map((c, j) => [c, r[j]])), { i }));
const stations = dec(J('app/data/stations.json'));
const lines = dec(J('app/data/lines.json'));
const meta = J('app/data/meta.json');
// 공항 ICAO 목록 (pipeline/airports.mjs가 먼저 만든다)
const airportIds = new Set(existsSync(P('app/data/airports.json')) ? J('app/data/airports.json').rows.map((r) => r[0]) : []);
mkdirSync(P('app/data/cities'), { recursive: true });

const km = (a, b) => Math.hypot((a.lng - b.lng) * 91, (a.lat - b.lat) * 111);
const csv = (f) => existsSync(P(f)) ? readFileSync(P(f), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).slice(1).map((l) => l.split(',')) : [];

function lineIndex(spec) {
  if (spec.service) { const s = meta.services.find((x) => x.id === spec.service); if (!s) throw new Error('계통 없음 ' + spec.service); return s.line; }
  const [ja, op] = spec;
  const L = lines.find((l) => l.ja === ja && l.op === op);
  if (!L) throw new Error(`노선 없음 ${ja} ${op}`);
  return L.i;
}

// 노선 덧붙임: [이름, 회사, 구간|null, { color, ko }] 또는 { service, color, ko }. 이 도시 그림에서만 색·이름을 바꾼다
const lineOpts = (spec) => (Array.isArray(spec) ? spec[3] : spec) || {};

// 기호가 같은 노선: 이름과 색까지 같으면 한 노선으로 합치고 (나고야 메이조선 2·4호선, 요코하마 블루라인 1·3호선),
// 이름이 다르면 열쇠를 따로 붙인다 (교토 게이한 본선·오토선처럼 기호만 같은 노선)
function uniqueLines(cityId, out) {
  const res = [];
  for (const l of out) {
    const same = res.find((x) => x.id === l.id);
    if (same && same.ko === l.ko && same.color === l.color) { same.paths.push(...l.paths); same.nats = [...(same.nats || [same.nat]), l.nat]; same.loop = same.loop || l.loop; continue; }
    if (same) l.id = `${cityId}-${l.code || 'L'}-${l.nat}`;
    res.push(l);
  }
  return res;
}

function checkAirport(a, id) {
  if (!airportIds.has(a)) throw new Error(`${id}: 공항 자료에 없는 공항 ${a}`);
  return a;
}

function build(city) {
  const [W0, S0, E0, N0] = city.bbox;
  const inBox = (s) => s.lng >= W0 && s.lng <= E0 && s.lat >= S0 && s.lat <= N0;
  // 1. 노선별 역 순서 (범위 안 연속 구간만)
  const runs = []; // {line, seq:[station idx]}
  const over = new Map(); // 노선 번호 → 이 그림에서만 쓰는 색·이름
  for (const spec of city.lines) {
    const li = lineIndex(spec);
    over.set(li, lineOpts(spec));
    const only = Array.isArray(spec) && spec[2];
    for (let seq of lines[li].seqs) {
      if (only) {
        const a = seq.findIndex((x) => stations[x].ja === only[0]), b = seq.findIndex((x) => stations[x].ja === only[1]);
        if (a < 0 || b < 0) continue;
        seq = seq.slice(Math.min(a, b), Math.max(a, b) + 1);
      }
      let cur = [];
      for (const x of seq) {
        if (inBox(stations[x])) cur.push(x);
        else { if (cur.length >= 2) runs.push({ line: li, seq: cur }); cur = []; }
      }
      if (cur.length >= 2) runs.push({ line: li, seq: cur });
    }
  }
  // 2. 같은 이름, 1km 안의 역은 한 점으로 (apart에 적은 이름은 따로 둔다: 이름만 같고 갈아탈 수 없는 역)
  const apart = new Set(city.apart || []);
  const used = [...new Set(runs.flatMap((r) => r.seq))];
  const nodeOf = new Map();
  const nodes = [];
  for (const x of used) {
    const s = stations[x];
    let n = apart.has(s.ja) ? null : nodes.find((n) => n.ja === s.ja && km(n, s) < 1.0);
    if (!n) { n = { ja: s.ja, ko: s.ko, refs: [], lat: s.lat, lng: s.lng }; nodes.push(n); }
    n.refs.push(x);
    nodeOf.set(x, n);
  }
  for (const n of nodes) {
    n.lat = n.refs.reduce((a, x) => a + stations[x].lat, 0) / n.refs.length;
    n.lng = n.refs.reduce((a, x) => a + stations[x].lng, 0) / n.refs.length;
  }
  nodes.forEach((n, k) => { n.k = k; });
  // 그림에 보일 이름 바꾸기: 열쇠는 역 ID 또는 일본어 이름 (이름이 같은 두 역을 구별할 때)
  for (const [key, ko] of Object.entries(city.rename || {})) {
    const hit = nodes.filter((n) => n.ja === key || n.refs.some((x) => stations[x].id === key));
    if (!hit.length) throw new Error(`${city.id}: 이름을 바꿀 역이 그림에 없음 ${key}`);
    for (const n of hit) n.ko = ko;
  }
  const paths = runs.map((r) => ({ line: r.line, path: r.seq.map((x) => nodeOf.get(x).k).filter((k, i, a) => k !== a[i - 1]) })).filter((r) => r.path.length >= 2);
  for (const n of nodes) n.lines = [...new Set(paths.filter((p) => p.path.includes(n.k)).map((p) => p.line))];

  // 3. 투영 + 가운데 넓히기
  const [W, H] = city.size, M = 70;
  const c = { lat: city.center[0], lng: city.center[1] };
  const raw = nodes.map((n) => { const x = (n.lng - c.lng) * 91, y = (c.lat - n.lat) * 111; const r = Math.hypot(x, y) || 1e-9; const r2 = Math.pow(r, city.lens ?? 0.5); return [x / r * r2, y / r * r2]; });
  const xs = raw.map((p) => p[0]), ys = raw.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sc = Math.min((W - 2 * M) / (maxX - minX), (H - 2 * M) / (maxY - minY));
  const ox = (W - (maxX - minX) * sc) / 2, oy = (H - (maxY - minY) * sc) / 2;
  const orig = raw.map(([x, y]) => [ox + (x - minX) * sc, oy + (y - minY) * sc]);
  const p = orig.map((q) => [...q]);

  // 4. 다듬기
  const edges = new Map();
  for (const r of paths) for (let i = 1; i < r.path.length; i++) {
    const a = r.path[i - 1], b = r.path[i];
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (!edges.has(key)) edges.set(key, { a: Math.min(a, b), b: Math.max(a, b), lines: [] });
    if (!edges.get(key).lines.includes(r.line)) edges.get(key).lines.push(r.line);
  }
  const E = [...edges.values()];
  const MIN = city.min ?? 34, SEG = city.seg ?? 40;
  for (let it = 0; it < 900; it++) {
    const t = 1 - it / 900;
    for (let k = 0; k < p.length; k++) { p[k][0] += (orig[k][0] - p[k][0]) * 0.02; p[k][1] += (orig[k][1] - p[k][1]) * 0.02; }
    for (const e of E) {
      const A = p[e.a], B = p[e.b];
      let dx = B[0] - A[0], dy = B[1] - A[1];
      const d = Math.hypot(dx, dy) || 0.01;
      if (d < SEG) { const f = (SEG - d) / d * 0.25; A[0] -= dx * f; A[1] -= dy * f; B[0] += dx * f; B[1] += dy * f; }
      // 45도 단위로 당기기
      const ang = Math.atan2(dy, dx), snap = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
      const tx = Math.cos(snap) * d, ty = Math.sin(snap) * d;
      const g = 0.06 * (it > 300 ? 1 : it / 300);
      const cx = (tx - dx) * g / 2, cy = (ty - dy) * g / 2;
      A[0] -= cx; A[1] -= cy; B[0] += cx; B[1] += cy;
    }
    // 꺾임 줄이기: 한 노선에서 앞뒤 역 가운데로 조금 당김 (갈아타는 역은 덜)
    for (const r of paths) for (let i = 1; i < r.path.length - 1; i++) {
      const A = p[r.path[i - 1]], B = p[r.path[i]], Cc = p[r.path[i + 1]];
      const g = nodes[r.path[i]].lines.length > 1 ? 0.01 : 0.05;
      B[0] += ((A[0] + Cc[0]) / 2 - B[0]) * g; B[1] += ((A[1] + Cc[1]) / 2 - B[1]) * g;
    }
    for (let a = 0; a < p.length; a++) for (let b = a + 1; b < p.length; b++) {
      const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1];
      const d = Math.hypot(dx, dy) || 0.01;
      if (d < MIN) { const f = (MIN - d) / d * 0.3 * (0.4 + t); p[a][0] -= dx * f; p[a][1] -= dy * f; p[b][0] += dx * f; p[b][1] += dy * f; }
    }
  }
  // 화면 안으로 다시 맞추기
  {
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const [a, b, c2, d] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const s2 = Math.min((W - 2 * M) / (b - a), (H - 2 * M) / (d - c2));
    for (const q of p) { q[0] = Math.round(M + (q[0] - a) * s2); q[1] = Math.round(M + (q[1] - c2) * s2); }
  }
  // 손으로 고친 자리 (맞춘 뒤의 그림 좌표). 열쇠는 일본어 이름 또는 역 ID
  for (const [key, x, y] of csv(`pipeline/manual/cities/${city.id}-fix.csv`)) {
    const n = nodes.find((n) => n.ja === key || n.refs.some((r) => stations[r].id === key));
    if (!n) throw new Error(`${city.id}-fix.csv: 그림에 없는 역 ${key}`);
    p[n.k] = [+x, +y];
  }

  // 5. 이름 자리 고르기
  const CW = 12.5, TH = 15;
  const boxes = [];
  const segs = E.map((e) => [p[e.a], p[e.b]]);
  const hitSeg = (bx) => { let n = 0; for (const [A, B] of segs) for (let s = 0; s <= 1; s += 0.1) { const x = A[0] + (B[0] - A[0]) * s, y = A[1] + (B[1] - A[1]) * s; if (x > bx[0] && x < bx[2] && y > bx[1] && y < bx[3]) { n++; break; } } return n; };
  const hitBox = (bx) => boxes.reduce((n, o) => n + (bx[0] < o[2] && bx[2] > o[0] && bx[1] < o[3] && bx[3] > o[1] ? 1 : 0), 0);
  const hitNode = (bx, self) => p.reduce((n, q, k) => n + (k !== self && q[0] > bx[0] - 5 && q[0] < bx[2] + 5 && q[1] > bx[1] - 5 && q[1] < bx[3] + 5 ? 1 : 0), 0);
  const DIRS = ['r', 'l', 't', 'b', 'tr', 'br', 'tl', 'bl'];
  const box = (q, w, dir) => {
    const g = 9;
    const x = dir.includes('r') ? q[0] + g : dir.includes('l') ? q[0] - g - w : q[0] - w / 2;
    const y = dir.includes('t') ? q[1] - g - TH : dir.includes('b') ? q[1] + g : q[1] - TH / 2;
    return [x, y, x + w, y + TH];
  };
  const order = nodes.map((n) => n.k).sort((a, b) => nodes[b].lines.length - nodes[a].lines.length);
  for (const k of order) {
    const n = nodes[k], w = n.ko.length * CW + 2;
    let best = null;
    for (const [di, dir] of DIRS.entries()) {
      const bx = box(p[k], w, dir);
      const out = bx[0] < 4 || bx[2] > W - 4 || bx[1] < 4 || bx[3] > H - 4 ? 50 : 0;
      const sc = hitBox(bx) * 20 + hitNode(bx, k) * 8 + hitSeg(bx) * 4 + out + di * 0.3;
      if (!best || sc < best[0]) best = [sc, dir, bx];
    }
    n.label = best[1];
    boxes.push(best[2]);
  }

  // 6. 내보내기
  const keyOf = (n) => stations[n.refs[0]].id;
  const out = {
    id: city.id, ko: city.ko, ja: city.ja, viewBox: [0, 0, W, H], built: meta.version,
    note: '실제 위치에서 자동으로 단순화한 그림입니다. 거리와 방향은 실제와 다릅니다.',
    lines: uniqueLines(city.id, [...new Set(paths.map((r) => r.line))].map((li) => {
      const L = lines[li];
      const o = over.get(li) || {};
      return { id: `${city.id}-${L.code || li}`, nat: li, ko: o.ko || L.ko, ja: L.ja, op: L.opKo, color: o.color || L.color || '#888', code: L.code, cls: L.cls, loop: paths.some((r) => r.line === li && r.path[0] === r.path.at(-1)), paths: paths.filter((r) => r.line === li).map((r) => r.path.map((k) => keyOf(nodes[k]))) };
    })),
    stations: Object.fromEntries(nodes.map((n) => [keyOf(n), { ref: n.refs.map((x) => stations[x].id), ko: n.ko, ja: n.ja, x: p[n.k][0], y: p[n.k][1], label: n.label, major: n.lines.length >= 3 || stations[n.refs[0]].rank <= 1 }])),
    beyond: (city.beyond || []).map((b) => ({ ...b, st: (() => { const n = nodes.find((n) => n.ja === b.at); if (!n) throw new Error(`${city.id}: 방면 안내 역이 그림에 없음 ${b.at}`); return keyOf(n); })() })),
    // 공항: 그림 안의 공항 역 열쇠. 역이 없으면 빌드를 멈춘다 (공항 설계 7-5)
    airports: (city.airports || []).map(({ a, at }) => ({
      a: checkAirport(a, city.id),
      st: at.map((ja) => { const n = nodes.find((x) => x.ja === ja); if (!n) throw new Error(`${city.id}: 공항 역이 그림에 없음 ${a} ${ja}`); return keyOf(n); }),
    })),
    edges: (city.edges || []).map((e) => ({ ...e, a: checkAirport(e.a, city.id) })),
    notes: {}, fares: {}, access: {},
  };
  for (const b of out.beyond) if (b.a) checkAirport(b.a, city.id);
  writeFileSync(P(`app/data/cities/${city.id}.json`), JSON.stringify(out));
  const ids = nodes.flatMap((n) => n.refs.map((x) => stations[x].id));
  console.log(`${city.id}: 노선 ${out.lines.length}, 역 ${nodes.length}, ${(JSON.stringify(out).length / 1024).toFixed(0)}KB`);
  return { id: city.id, ko: city.ko, bbox: city.bbox, refs: ids };
}

const index = { built: meta.version, cities: config.map(build) };
writeFileSync(P('app/data/cities/index.json'), JSON.stringify(index));
