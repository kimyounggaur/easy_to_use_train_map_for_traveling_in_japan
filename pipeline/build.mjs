// 자료 만들기: pipeline/raw/ 의 원천 자료 → app/data/
// 실행: node pipeline/build.mjs   (먼저 node pipeline/01-fetch.mjs)
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { orderLine, toSequences } from './lib/topology.mjs';
import { dist, simplify, mergeLines, tileOf, tileBounds, clipLine, inPolygon, round, lineLength } from './lib/geo.mjs';
import { readCsv, stationKo, lineKo, operatorKo, segmentKo } from './lib/names.mjs';
import { kataToHira } from './lib/kana2hangul.mjs';
import { SOURCES } from './sources.mjs';

const ROOT = new URL('../', import.meta.url);
const P = (p) => new URL(p, ROOT);
const read = (p) => readFileSync(P(p), 'utf8');
const json = (p) => JSON.parse(read(p));
const OUT = 'app/data/';
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const report = { warnings: [], lines: [], names: {} };
const warn = (m) => { report.warnings.push(m); };
const normJa = (s) => s.replace(/ヶ/g, 'ケ').replace(/[〈〉()（）]/g, '');

// ---------- 1. 원천 자료 ----------
const tracksRaw = json('pipeline/raw/railroad_section_detail.geojson');
const stationsRaw = json('pipeline/raw/stations.json');
const land = json('pipeline/raw/japan.geojson');
log('원천 자료', tracksRaw.features.length, '선로 조각,', stationsRaw.length, '역');

const csv = (f) => readCsv(read('pipeline/manual/' + f));
const readings = new Map(csv('readings.csv').map((r) => [r.ja, r.kana]));
const manualLines = new Map(csv('lines.csv').map((r) => [r.key, r]));
const manualOps = new Map(csv('operators.csv').map((r) => [r.ja, r.ko]));
const manualStations = new Map(csv('station-names.csv').map((r) => [r.ja, r.ko]));
const aliases = csv('aliases.csv');
const removeEdges = csv('edges-remove.csv');
const addEdges = csv('edges-add.csv');
const hubs = new Set(csv('hubs.csv').map((r) => r.ja));
const transfersManual = csv('transfers.csv');
const throughManual = csv('through.csv');
const services = csv('services/services.csv');

// 역 이름도 읽기 사전에 (노선 이름 나누기용, 변환 결과가 확실한 것만)
const dict = new Map(readings);
for (const s of stationsRaw) {
  if (!s.name_kana || dict.has(s.name) || !/^[一-鿿ヶケノ]+$/.test(s.name)) continue;
  if (stationKo(s, new Map()).grade === 'a') dict.set(s.name, s.name_kana.replace(/えき$/, ''));
}

// ---------- 2. 노선 ----------
const splitKey = (k) => { const i = k.lastIndexOf(' ('); return [k.slice(0, i), k.slice(i + 2, -1)]; };
const tracksBy = new Map();
const trackCode = new Map();
for (const f of tracksRaw.features) {
  const k = `${f.properties.name} (${f.properties.oper_name})`;
  if (!tracksBy.has(k)) { tracksBy.set(k, []); trackCode.set(k, new Set()); }
  tracksBy.get(k).push(f.geometry.coordinates);
  trackCode.get(k).add(`${f.properties.rr_code}/${f.properties.inst_code}`);
}
const aliasOf = new Map();
for (const a of aliases) { if (!aliasOf.has(a.line)) aliasOf.set(a.line, []); aliasOf.get(a.line).push(a.track_line); }

const lineKeys = [...new Set(stationsRaw.flatMap((s) => s.lines))];
const SUBWAY_OPS = new Set(['東京地下鉄', '東京都', '大阪市高速電気軌道', '名古屋市', '横浜市', '札幌市', '仙台市', '京都市', '神戸市', '福岡市']);
const NOT_SUBWAY = /荒川線|ライナー|ポートタウン|懸垂/;
const CLS = ['shinkansen', 'jr', 'subway', 'private', 'tram', 'monorail', 'agt', 'cable'];

function classify(key, stations) {
  const [name, op] = splitKey(key);
  const codes = [...(trackCode.get(key) || [])].concat((aliasOf.get(key) || []).flatMap((a) => [...(trackCode.get(a) || [])]));
  const rr = new Set(codes.map((c) => +c.split('/')[0]));
  const inst = new Set(codes.map((c) => +c.split('/')[1]));
  if (/新幹線/.test(name) || inst.has(1)) return 'shinkansen';
  if (rr.has(13) || /鋼索|ケーブル/.test(name)) return 'cable';
  if (rr.has(17)) return 'cable';
  if (SUBWAY_OPS.has(op) && !NOT_SUBWAY.test(name)) return 'subway';
  if (rr.has(14) || rr.has(15) || rr.has(22) || rr.has(23) || /モノレール/.test(name)) return 'monorail';
  if (rr.has(16) || rr.has(24) || rr.has(25) || /ライナー|新交通|ポートタウン|ゆりかもめ|シーサイド|ガイドウェイ/.test(name)) return 'agt';
  if (/旅客鉄道$/.test(op) || inst.has(2)) return 'jr';
  if (rr.size && [...rr].every((r) => r === 21)) {
    // 궤도법 노선 중 역 간격이 짧은 것만 노면전차로 본다
    return 'tram?';
  }
  if (!rr.size) {
    const types = new Set(stations.flatMap((s) => s.railway_types || []));
    if (types.size === 1 && types.has('軌道')) return 'tram?';
  }
  return 'private';
}

const DEFAULT_COLOR = { shinkansen: '#1A5FB4', jr: '#3A7D44', subway: '#6B5B95', private: '#7A6A53', tram: '#C2185B', monorail: '#00838F', agt: '#00838F', cable: '#8D6E63' };
const OP_PALETTE = ['#2E7D32', '#1565C0', '#AD1457', '#EF6C00', '#6A1B9A', '#00838F', '#5D4037', '#C62828', '#283593', '#558B2F', '#4E342E', '#00695C'];
const hashIdx = (s, n) => parseInt(createHash('md5').update(s).digest('hex').slice(0, 6), 16) % n;

const stationsByLine = new Map(lineKeys.map((k) => [k, []]));
for (const s of stationsRaw) for (const l of s.lines) stationsByLine.get(l).push(s);

const lines = [];
const lineIdx = new Map();
for (const key of lineKeys.sort((a, b) => a.localeCompare(b, 'ja'))) {
  const [name, op] = splitKey(key);
  const sts = stationsByLine.get(key);
  let cls = classify(key, sts);
  const m = manualLines.get(key) || {};
  let ko = m.ko || null, koGrade = m.ko ? 'h' : null;
  if (!ko) {
    const r = lineKo(name, dict);
    if (r.ko) { ko = r.ko; koGrade = r.grade; }
  }
  const opk = operatorKo(op, manualOps, dict);
  if (!ko) {
    // "本線", "1号線"처럼 회사 이름이 있어야 알 수 있는 노선
    const short = (opk.ko || op).replace(/\s*\(.*\)$/, '');
    const suf = name === '本線' ? ' 본선' : name === '支線' ? ' 지선' : name.match(/^(\d+)号線$/) ? ` ${name.match(/^(\d+)/)[1]}호선` : null;
    if (suf) { ko = short + suf; koGrade = 'b'; }
    else { ko = null; koGrade = 'c'; warn(`노선 한국어 이름 못 만듦: ${key}`); }
  }
  lineIdx.set(key, lines.length);
  lines.push({ key, name, op, cls, ko, koGrade, opKo: opk.ko, color: m.color || null, code: m.code || '' });
}
log('노선', lines.length);

// 손으로 정한 노선 키가 실제로 있는지
for (const k of manualLines.keys()) if (!lineIdx.has(k)) warn(`lines.csv의 노선이 자료에 없음: ${k}`);

// ---------- 3. 역 ----------
const stIdx = new Map(stationsRaw.map((s, i) => [s.station_id, i]));
const pos = (s) => [s.lng, s.lat];
const byName = new Map();
for (const s of stationsRaw) { const k = normJa(s.name); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(s); }
const findStation = (name, lineKey) => {
  const c = byName.get(normJa(name)) || [];
  if (lineKey) { const f = c.filter((s) => s.lines.includes(lineKey)); if (f.length) return f; }
  return c;
};

// ---------- 4. 역 순서와 이웃 (선로 따라) ----------
const edgesOut = []; // [a, b, line, km]
const seqsByLine = [];
for (const L of lines) {
  const sts = stationsByLine.get(L.key);
  let tracks = tracksBy.get(L.key) || [];
  for (const a of aliasOf.get(L.key) || []) tracks = tracks.concat(tracksBy.get(a) || []);
  L.tracks = tracks;
  const items = sts.map((s) => ({ id: s.station_id, pt: pos(s) }));
  const r = orderLine(tracks, items);
  let edges = r.edges;
  for (const rm of removeEdges.filter((x) => x.line === L.key)) {
    const A = new Set(findStation(rm.a, L.key).map((s) => s.station_id));
    const B = new Set(findStation(rm.b, L.key).map((s) => s.station_id));
    const before = edges.length;
    edges = edges.filter(([a, b]) => !((A.has(a) && B.has(b)) || (A.has(b) && B.has(a))));
    if (edges.length === before) warn(`edges-remove: 지울 구간 없음 ${rm.line} ${rm.a}-${rm.b}`);
  }
  // 선로 자료가 새로 깔린 선로보다 오래되어 빠진 이웃 역 관계 (두 역 모두 이 노선 역이어야 한다)
  for (const ad of addEdges.filter((x) => x.line === L.key)) {
    const a = findStation(ad.a, L.key).find((s) => s.lines.includes(L.key)), b = findStation(ad.b, L.key).find((s) => s.lines.includes(L.key));
    if (!a || !b) { warn(`edges-add: 이 노선 역이 아님 ${ad.line} ${ad.a}-${ad.b}`); continue; }
    if (edges.some(([x, y]) => (x === a.station_id && y === b.station_id) || (x === b.station_id && y === a.station_id))) { warn(`edges-add: 이미 있는 구간 ${ad.line} ${ad.a}-${ad.b}`); continue; }
    edges.push([a.station_id, b.station_id, (dist(pos(a), pos(b)) * 1.12) / 1000, false]);
  }
  const pm = new Map(items.map((s) => [s.id, s.pt]));
  const seqs = toSequences(items.map((s) => s.id), edges, pm);
  seqsByLine.push(seqs.map((q) => q.map((id) => stIdx.get(id))));
  for (const [a, b, km, onTrack] of edges) edgesOut.push([stIdx.get(a), stIdx.get(b), lineIdx.get(L.key), Math.max(0.1, round(km, 1)), onTrack ? 1 : 0]);
  // 노선 길이와 평균 역 간격 → 노면전차 판정
  const totalKm = edges.reduce((s, e) => s + e[2], 0);
  if (L.cls === 'tram?') L.cls = sts.length > 1 && totalKm / Math.max(1, edges.length) < 0.9 ? 'tram' : 'private';
  L.km = round(totalKm, 1);
  if (r.report.unplaced.length || r.report.joins || !tracks.length) {
    report.lines.push({ key: L.key, stations: sts.length, tracks: tracks.length, unplaced: r.report.unplaced.length, joins: r.report.joins, fallback: r.report.fallbackEdges });
  }
}
for (const L of lines) {
  if (!L.color) {
    const ops = lines.filter((x) => x.op === L.op);
    L.color = L.cls === 'shinkansen' ? DEFAULT_COLOR.shinkansen
      : ops.length > 1 || L.cls === 'jr' ? OP_PALETTE[hashIdx(L.key, OP_PALETTE.length)] : DEFAULT_COLOR[L.cls];
  }
}
log('이웃 역 구간', edgesOut.length);

// ---------- 5. 계통(서비스) ----------
const svcOut = [];
for (const sv of services) {
  const names = sv.stations.split('>');
  const ids = [];
  for (const n of names) {
    const c = findStation(n);
    if (!c.length) { warn(`계통 ${sv.id}: 역을 못 찾음 ${n}`); continue; }
    // 이름이 같은 역이 여럿이면 앞 역에 가장 가까운 것
    let best = c[0];
    if (c.length > 1 && ids.length) { const prev = stationsRaw[ids[ids.length - 1]]; best = c.reduce((b, x) => (dist(pos(x), pos(prev)) < dist(pos(b), pos(prev)) ? x : b)); }
    ids.push(stIdx.get(best.station_id));
  }
  const li = lines.length;
  lines.push({ key: `${sv.ja} (계통)`, name: sv.ja, op: '', cls: sv.cls || 'jr', ko: sv.ko, koGrade: 'h', opKo: '', color: sv.color, code: sv.code, service: true, km: 0 });
  lineIdx.set(lines[li].key, li); // through.csv에서 계통을 '이름 (계통)'으로 부를 수 있게
  const seq = sv.loop === '1' ? ids.concat(ids[0]) : ids;
  let km = 0;
  for (let i = 1; i < seq.length; i++) {
    const d = (dist(pos(stationsRaw[seq[i - 1]]), pos(stationsRaw[seq[i]])) * 1.12) / 1000;
    km += d;
    edgesOut.push([seq[i - 1], seq[i], li, Math.max(0.1, round(d, 1)), 0]);
  }
  lines[li].km = round(km, 1);
  seqsByLine.push([seq]);
  svcOut.push({ id: sv.id, line: li });
}

// ---------- 6. 역 정보와 등급 ----------
const prefFeatures = land.features.map((f) => ({ name: f.properties.nam_ja, geom: f.geometry, bbox: bboxOf(f.geometry) }));
function bboxOf(g) {
  let w = 180, s = 90, e = -180, n = -90;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const p of polys) for (const [x, y] of p[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return [w, s, e, n];
}
function prefOf(pt) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < prefFeatures.length; i++) {
    const f = prefFeatures[i];
    const [w, s, e, n] = f.bbox;
    if (pt[0] >= w && pt[0] <= e && pt[1] >= s && pt[1] <= n && inPolygon(pt, f.geom)) return i;
  }
  // 바닷가 역 등 윤곽 밖: 가장 가까운 상자
  for (let i = 0; i < prefFeatures.length; i++) {
    const [w, s, e, n] = prefFeatures[i].bbox;
    const d = Math.hypot(Math.max(w - pt[0], 0, pt[0] - e), Math.max(s - pt[1], 0, pt[1] - n));
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

const stLines = stationsRaw.map(() => new Set());
for (const [a, b, l] of edgesOut) { stLines[a].add(l); stLines[b].add(l); }
for (const L of lines) if (!L.service) for (const s of stationsByLine.get(L.key)) stLines[stIdx.get(s.station_id)].add(lineIdx.get(L.key));

const gradeCount = { a: 0, b: 0, c: 0, h: 0 };
// 같은 이름 역이 여럿이면 노선이 가장 많은 역(신칸센 우선) 근처 1.5km 안만 '가장 큰 역'으로 친다
const hubKeep = new Set();
{
  const real = (i) => [...stLines[i]].filter((l) => !lines[l].service);
  const score = (i) => real(i).length + (real(i).some((l) => lines[l].cls === 'shinkansen') ? 100 : 0) + (real(i).some((l) => /旅客鉄道/.test(lines[l].op)) ? 10 : 0);
  const byJa = new Map();
  stationsRaw.forEach((s, i) => { if (hubs.has(s.name)) { if (!byJa.has(s.name)) byJa.set(s.name, []); byJa.get(s.name).push(i); } });
  for (const idx of byJa.values()) {
    const best = idx.reduce((a, b) => (score(b) > score(a) ? b : a));
    const B = stationsRaw[best];
    for (const i of idx) { const s = stationsRaw[i]; const dy = (s.lat - B.lat) * 111, dx = (s.lng - B.lng) * 91; if (Math.hypot(dx, dy) <= 1.5) hubKeep.add(i); }
  }
}
const stationsOut = stationsRaw.map((s, i) => {
  const nm = stationKo(s, manualStations);
  gradeCount[nm.grade]++;
  const ls = [...stLines[i]].filter((l) => !lines[l].service);
  const shin = ls.some((l) => lines[l].cls === 'shinkansen');
  const rank = hubKeep.has(i) ? 0 : shin ? 1 : ls.length >= 3 ? 2 : ls.length === 2 ? 3 : 4;
  return { i, id: s.station_id, ja: s.name, ko: nm.ko, lat: round(s.lat, 5), lng: round(s.lng, 5), rank, lines: [...stLines[i]].sort((a, b) => a - b), grade: nm.grade, src: nm.src, pref: prefOf(pos(s)), kana: s.name_kana ? kataToHira(s.name_kana.normalize('NFKC')) : '', romaji: s.name_romaji || '' };
});
// 읽기가 없는 역: 같은 이름의 다른 역 읽기, 그다음 낱말 나누기
{
  const known = new Map();
  for (const o of stationsOut) if (o.src !== 'none' && !known.has(o.ja)) known.set(o.ja, o.ko);
  const left = [];
  for (const o of stationsOut) {
    if (o.src !== 'none') continue;
    const core = o.ja.replace(/[（(][^）)]*[）)]/g, '').replace(/[･・]/g, '・');
    let ko = known.get(o.ja) || known.get(core);
    if (!ko) ko = core.split('・').map((p) => known.get(p) || segmentKo(p, dict)).every(Boolean) ? core.split('・').map((p) => known.get(p) || segmentKo(p, dict)).join('·') : null;
    if (ko) { o.ko = ko; o.src = 'segment'; } else left.push(o.ja);
  }
  if (left.length) warn(`읽기를 못 찾은 역 ${left.length}개 (station-names.csv에 적어 주세요): ${left.join(', ')}`);
}
report.names = gradeCount;
for (const h of hubs) if (!byName.has(normJa(h))) warn(`hubs.csv의 역이 자료에 없음: ${h}`);
log('역 이름 등급', JSON.stringify(gradeCount));

// ---------- 7. 갈아타기 (걸어서) ----------
const xfers = new Map(); // "a|b" -> m
const addX = (a, b, m) => { if (a === b) return; const k = a < b ? `${a}|${b}` : `${b}|${a}`; if (!xfers.has(k) || xfers.get(k) > m) xfers.set(k, Math.round(m)); };
// 격자로 가까운 역 찾기
const grid = new Map();
const gk = (lng, lat) => `${Math.floor(lng / 0.01)},${Math.floor(lat / 0.01)}`;
stationsOut.forEach((s) => { const k = gk(s.lng, s.lat); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); });
for (const s of stationsOut) {
  const gx = Math.floor(s.lng / 0.01), gy = Math.floor(s.lat / 0.01);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    for (const t of grid.get(`${gx + dx},${gy + dy}`) || []) {
      if (t.i <= s.i) continue;
      const d = dist([s.lng, s.lat], [t.lng, t.lat]);
      const same = normJa(s.ja) === normJa(t.ja);
      if ((same && d <= 1000) || d <= 300) addX(s.i, t.i, d * 1.2);
    }
  }
}
for (const t of transfersManual) {
  const A = findStation(t.a), B = findStation(t.b);
  if (!A.length || !B.length) { warn(`transfers.csv: 역을 못 찾음 ${t.a} / ${t.b}`); continue; }
  for (const a of A) for (const b of B) {
    const d = dist(pos(a), pos(b));
    if (d < 2000) addX(stIdx.get(a.station_id), stIdx.get(b.station_id), Number(t.meters) || d * 1.2);
  }
}
log('걸어서 갈아타기', xfers.size);

// ---------- 8. 직통 ----------
const through = [];
for (const t of throughManual) {
  const la = lineIdx.get(t.line_a), lb = lineIdx.get(t.line_b);
  if (la === undefined || lb === undefined) { warn(`through.csv: 노선 없음 ${t.line_a} / ${t.line_b}`); continue; }
  const c = findStation(t.station).filter((s) => stLines[stIdx.get(s.station_id)].has(la) && stLines[stIdx.get(s.station_id)].has(lb));
  if (!c.length) { warn(`through.csv: 두 노선이 만나는 역 없음 ${t.station}`); continue; }
  through.push([la, lb, stIdx.get(c[0].station_id)]);
}

// ---------- 9. 지도 도형 ----------
mkdirSync(P(OUT + 'geo'), { recursive: true });
for (const f of readdirSync(P(OUT + 'geo'))) if (/^z7-/.test(f)) rmSync(P(OUT + 'geo/' + f));
const clsCode = (c) => CLS.indexOf(c);
const trunkF = [];
const cells = new Map();
let detailPts = 0;
for (const L of lines) {
  if (L.service) continue;
  const li = lineIdx.get(L.key);
  let pieces = L.tracks.length ? mergeLines(L.tracks) : [];
  if (!pieces.length) {
    // 선로 자료에 없는 노선: 역 순서대로 직선
    pieces = seqsByLine[li].map((q) => q.map((i) => [stationsRaw[i].lng, stationsRaw[i].lat]));
  } else {
    // 선로가 일부만 있는 노선(2024년 이후 개업 구간 등): 선로 없이 이은 구간을 직선으로 더함
    for (const e of edgesOut) if (e[2] === li && !e[4] && e[3] > 0.3) {
      const a = stationsRaw[e[0]], b = stationsRaw[e[1]];
      pieces.push([[a.lng, a.lat], [b.lng, b.lat]]);
    }
  }
  const props = { l: li, c: clsCode(L.cls) };
  // 멀리 볼 때: 신칸센·JR·큰 사철만, 크게 단순화
  const trunkLine = L.cls === 'shinkansen' || L.cls === 'jr' || (L.km > 15 && L.cls !== 'tram' && L.cls !== 'cable');
  if (trunkLine) {
    const tol = L.cls === 'shinkansen' ? 250 : 500;
    for (const c of pieces) {
      const s = simplify(c, tol);
      if (lineLength(s) < 300 && L.cls !== 'shinkansen') continue;
      trunkF.push({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: s.map(([x, y]) => [round(x, 4), round(y, 4)]) } });
    }
  }
  // 가까이 볼 때: z7 격자 칸마다
  for (const c of pieces) {
    const s = simplify(c, 8);
    const tiles = new Set(s.map(([x, y]) => tileOf(x, y, 7).join('-')));
    for (const t of tiles) {
      const [x, y] = t.split('-').map(Number);
      for (const part of clipLine(s, tileBounds(x, y, 7))) {
        if (part.length < 2) continue;
        if (!cells.has(t)) cells.set(t, []);
        cells.get(t).push({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: part.map(([px, py]) => [round(px, 5), round(py, 5)]) } });
        detailPts += part.length;
      }
    }
  }
}
// 신칸센이 위에 그려지도록 순서
const order = (f) => [4, 7, 6, 5, 3, 2, 1, 0].indexOf(f.properties.c);
trunkF.sort((a, b) => order(a) - order(b));
const writeJson = (p, o) => { const s = JSON.stringify(o); writeFileSync(P(OUT + p), s); return s.length; };
const sizes = {};
sizes['geo/trunk.geojson'] = writeJson('geo/trunk.geojson', { type: 'FeatureCollection', features: trunkF });
let cellBytes = 0;
for (const [t, fs] of cells) {
  fs.sort((a, b) => order(a) - order(b));
  cellBytes += writeJson(`geo/z7-${t}.geojson`, { type: 'FeatureCollection', features: fs });
}
sizes['geo/z7-*.geojson'] = cellBytes;
log('지도 도형: 큰 선', trunkF.length, '칸', cells.size, '점', detailPts);

// 육지
const landOut = land.features.map((f, i) => {
  const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
    .map((p) => [simplify(p[0], 400).map(([x, y]) => [round(x, 3), round(y, 3)])])
    .filter((p) => p[0].length >= 4);
  return { type: 'Feature', properties: { p: i }, geometry: { type: 'MultiPolygon', coordinates: polys } };
});
sizes['geo/land.geojson'] = writeJson('geo/land.geojson', { type: 'FeatureCollection', features: landOut });

// ---------- 10. 앱 자료 파일 ----------
sizes['stations.json'] = writeJson('stations.json', {
  cols: ['id', 'ja', 'ko', 'lat', 'lng', 'rank', 'lines', 'grade', 'pref'],
  rows: stationsOut.map((s) => [s.id, s.ja, s.ko, s.lat, s.lng, s.rank, s.lines, s.grade, s.pref]),
});
sizes['lines.json'] = writeJson('lines.json', {
  cols: ['ja', 'ko', 'op', 'opKo', 'cls', 'color', 'code', 'km', 'seqs', 'service'],
  rows: lines.map((L, i) => [L.name, L.ko, L.op, L.opKo, L.cls, L.color, L.code, L.km, seqsByLine[i], L.service ? 1 : 0]),
});
sizes['graph.json'] = writeJson('graph.json', {
  edges: edgesOut.map(([a, b, l, km]) => [a, b, l, km]),
  xfers: [...xfers].map(([k, m]) => { const [a, b] = k.split('|').map(Number); return [a, b, m]; }),
  through,
});
sizes['search.json'] = writeJson('search.json', { rows: stationsOut.map((s) => [s.kana, s.romaji.toLowerCase()]) });
const meta = {
  version: new Date().toISOString().slice(0, 10),
  asOf: { stations: '2025년판', tracks: '2023년판' }, // 국토수치정보 철도 데이터(N02) 판
  built: new Date().toISOString(),
  counts: { stations: stationsOut.length, lines: lines.filter((l) => !l.service).length, services: svcOut.length, edges: edgesOut.length, xfers: xfers.size },
  prefs: prefFeatures.map((f) => f.name),
  classes: CLS,
  services: svcOut,
  cells: [...cells.keys()],
  names: gradeCount,
  sources: SOURCES.filter((s) => !s.official).map(({ id, what, license, credit, url }) => ({ id, what, license, credit, url })),
};
sizes['meta.json'] = writeJson('meta.json', meta);

// ---------- 11. 보고서 ----------
mkdirSync(P('pipeline/reports'), { recursive: true });
const rank02c = stationsOut.filter((s) => s.rank <= 2 && s.grade === 'c');
const md = [
  `# 자료 만들기 보고서 (${meta.version})`, '',
  `- 역 ${meta.counts.stations}개, 노선 ${meta.counts.lines}개, 계통 ${meta.counts.services}개, 이웃 구간 ${meta.counts.edges}개, 걸어서 갈아타기 ${meta.counts.xfers}개`,
  `- 역 이름 등급: 가(두 읽기 일치) ${gradeCount.a}, 나(읽기 하나) ${gradeCount.b}, 다(확인 필요) ${gradeCount.c}, 손으로 정함 ${gradeCount.h}`,
  `- 표시 등급 0~2 역 중 '다' 등급: ${rank02c.length}개`, '',
  '## 파일 크기', '', ...Object.entries(sizes).map(([k, v]) => `- ${k}: ${(v / 1024).toFixed(0)} KB`), '',
  '## 선로와 역을 바로 잇지 못한 노선', '', '| 노선 | 역 | 선로 조각 | 선로에 못 올린 역 | 직선으로 이은 덩어리 |', '|---|---|---|---|---|',
  ...report.lines.map((l) => `| ${l.key} | ${l.stations} | ${l.tracks} | ${l.unplaced} | ${l.joins} |`), '',
  '## 경고', '', ...report.warnings.map((w) => `- ${w}`), '',
  '## 표시 등급 0~2 중 확인이 필요한 이름', '', ...rank02c.map((s) => `- ${s.ja} → ${s.ko} (${s.src})`), '',
];
writeFileSync(P('pipeline/reports/build-report.md'), md.join('\n'));
writeFileSync(P('pipeline/reports/names-review.csv'), 'id,ja,ko,grade,src,rank\n' + stationsOut.filter((s) => s.grade !== 'a').sort((a, b) => a.rank - b.rank).map((s) => [s.id, s.ja, s.ko, s.grade, s.src, s.rank].join(',')).join('\n') + '\n');
log('끝.', Object.entries(sizes).map(([k, v]) => `${k} ${(v / 1024).toFixed(0)}KB`).join(', '));
if (report.warnings.length) log('경고', report.warnings.length, '개 (pipeline/reports/build-report.md)');
