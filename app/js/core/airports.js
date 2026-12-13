// 공항 자료와 공항을 끝점으로 하는 경로 (공항 설계 7-4). 경로 계산 코드(graph.js)는 그대로 쓴다.
import { findRoutes, SPEED, TRANSFER_MIN, WALK_M_PER_MIN, BOARD_EXTRA } from './graph.js';

const KIND_LABEL = { rail: '전철 직결', walk: '전철 직결', bus: '버스 연결', none: '전철 없음' };
export const kindLabel = (kind) => KIND_LABEL[kind] || '';
// 공항 분류를 두 갈래로: 직결(rail, walk), 버스(bus), 없음(none)
export const kindGroup = (kind) => (kind === 'rail' || kind === 'walk' ? 'rail' : kind);
export const MODE_KO = { rail: '전철', walk: '걸어서', shuttle: '무료 셔틀버스', bus: '버스', taxi: '택시' };
export const TERM_ORDER = ['I', 'D', '1', '2', '3', 'M'];

const MAX_CANDIDATES = 3; // 공항 한쪽 후보 역 수 (공항에서 가까운 순)
const BUS_WAIT = 10; // 버스 기다림 (분). 버스보다 철도를 앞세우기 위한 값
const ROAD_KMH = 30;
const SHUTTLE_DEFAULT = 10;

/** airports.json 풀기. byId: 역 ID → 역 (store가 만든 것) */
export function decodeAirports(json, byId) {
  if (!json?.rows) return [];
  const c = Object.fromEntries(json.cols.map((k, i) => [k, i]));
  return json.rows.map((r, i) => {
    const a = {
      i, id: r[c.id], iata: r[c.iata] || '', ja: r[c.ja], kana: r[c.kana] || '', ro: r[c.ro] || '', ko: r[c.ko], ko2: r[c.ko2] || '',
      lat: r[c.lat], lng: r[c.lng], tier: r[c.tier], kind: r[c.kind], tag: r[c.tag] || '', note: r[c.note] || '', url: r[c.url] || '', checked: r[c.checked] || '',
    };
    a.terms = (r[c.terms] || []).map(([key, ko, lat, lng, main, links]) => ({
      key, ko, lat, lng, main: !!main,
      links: links.map(([mode, sid, via, min, role]) => ({ mode, sid, st: byId.get(sid)?.i ?? -1, via: via || '', min: min ?? null, role: role || '' })).filter((l) => l.st >= 0),
    }));
    a.terms.sort((x, y) => TERM_ORDER.indexOf(x.key) - TERM_ORDER.indexOf(y.key));
    return a;
  });
}

/** 공항에 붙은 역 (rail, walk, shuttle로 이어진 역) */
export function airportStations(airports) {
  const set = new Set();
  for (const a of airports) for (const t of a.terms) for (const l of t.links) if (l.mode === 'rail' || l.mode === 'walk' || l.mode === 'shuttle') set.add(l.st);
  return set;
}

// 처음 고르는 터미널: 국제선이 있으면 국제선, 아니면 main
export function defaultTerm(a) {
  return a.terms.find((t) => t.key === 'I') || a.terms.find((t) => t.main) || a.terms[0] || null;
}

// 터미널 위치. 모르면 (기준점만 있는 터미널) 터미널이 하나일 때만 공항 점을 쓴다
export function termPos(a, t) {
  if (t && t.lat != null) return [t.lng, t.lat];
  if (!t || a.terms.length <= 1) return [a.lng, a.lat];
  return null;
}

export const airportValue = (a) => `a:${a.id}`;

/** 주소 값(`a:RJFF` 또는 역 ID)을 끝점으로. term: 터미널 키 (없으면 처음 고르는 터미널) */
export function endpoint(data, value, term) {
  if (!value) return null;
  if (value.startsWith('a:')) {
    const ap = data.apById?.get(value.slice(2));
    if (!ap) return null;
    const t = ap.terms.find((x) => x.key === term) || defaultTerm(ap);
    return { type: 'airport', id: value, ap, term: t, ko: ap.ko, ja: ap.ja };
  }
  const st = data.byId.get(value);
  return st ? { type: 'station', id: value, st, ko: st.ko, ja: st.ja } : null;
}

export function distKm(a, b) {
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180) * 111.32;
  const y = (b[1] - a[1]) * 110.54;
  return Math.hypot(x, y);
}

/** 공항 구간에 더할 분 (순위에만 씀, 화면에는 보이지 않음) */
export function addMinutes(data, ap, t, l) {
  const s = data.stations[l.st];
  const road = () => (distKm(termPos(ap, t) || [ap.lng, ap.lat], [s.lng, s.lat]) / ROAD_KMH) * 60;
  switch (l.mode) {
    case 'rail': return 0;
    case 'walk': return l.min ?? 10;
    case 'shuttle': return l.min ?? SHUTTLE_DEFAULT;
    case 'bus': return (l.min ?? road()) + BUS_WAIT;
    default: return road() + BUS_WAIT; // taxi
  }
}

/** 끝점의 후보 역: [{ st, add, seg }]. seg는 공항 구간 (역이면 null) */
export function candidates(data, ep) {
  if (!ep) return [];
  if (ep.type === 'station') return [{ st: ep.st.i, add: 0, seg: null }];
  const { ap, term } = ep;
  if (!term) return [];
  const pos = termPos(ap, term) || [ap.lng, ap.lat];
  return term.links
    .map((l) => ({ st: l.st, add: addMinutes(data, ap, term, l), seg: { ...l, ap, term }, d: distKm(pos, [data.stations[l.st].lng, data.stations[l.st].lat]) }))
    .sort((x, y) => x.d - y.d)
    .slice(0, MAX_CANDIDATES)
    .map(({ d, ...c }) => c);
}

// 철도 구간을 같은 잣대(분)로 어림. graph.js의 비용과 같은 계산 (갈아타기는 기본 8분)
export function railMinutes(G, r) {
  if (!r) return 0;
  let m = 0;
  for (const leg of r.legs) {
    if (leg.type === 'ride') { const cls = G.lines[leg.line].cls; m += (leg.km / (SPEED[cls] || 40)) * 60 + (BOARD_EXTRA[cls] || 0); }
    else m += leg.m / WALK_M_PER_MIN;
  }
  return m + r.transfers * TRANSFER_MIN;
}

const railKey = (r) => (r ? r.legs.filter((l) => l.type === 'ride').map((l) => l.line).join(',') : '');

/**
 * 공항을 끝점으로 받는 경로 계산 (설계 7-4).
 * 돌려주는 값: { status, routes, diffTerm }
 *   status: ok | same (같은 역) | sameAirport | island | none
 *   routes: [{ pre, rail, post, transfers, stops, km, score }] 많아야 2개. rail은 findRoutes의 결과 (출발역과 도착역이 같으면 null)
 */
export function bestRoutes(G, data, from, to, opts = {}) {
  if (from.type === 'airport' && to.type === 'airport' && from.ap === to.ap) return { status: 'sameAirport', routes: [], diffTerm: from.term !== to.term };
  if ((from.type === 'airport' && !from.term) || (to.type === 'airport' && !to.term)) return { status: 'island', routes: [] };
  // 역과 역 사이는 지금 앱과 똑같이
  if (from.type === 'station' && to.type === 'station') {
    const rs = findRoutes(G, from.st.i, to.st.i, opts);
    if (!rs.length) return { status: G.twins(from.st.i).includes(to.st.i) ? 'same' : 'none', routes: [] };
    return { status: 'ok', routes: rs.map((r) => wrap(null, r, null, r.cost)) };
  }
  const A = candidates(data, from);
  const B = candidates(data, to);
  const all = [];
  for (const a of A) for (const b of B) {
    if (G.twins(a.st).includes(b.st)) { all.push({ ...wrap(a.seg, null, b.seg, a.add + b.add), fast: true }); continue; }
    const rs = findRoutes(airportOnly(G, from, to, A, B, a, b), a.st, b.st, opts);
    rs.forEach((r, n) => all.push({ ...wrap(a.seg, r, b.seg, a.add + railMinutes(G, r) + b.add), fast: n === 0 }));
  }
  if (!all.length) return { status: 'none', routes: [] };
  const fasts = all.filter((x) => x.fast).sort((x, y) => x.score - y.score);
  const first = fasts[0];
  // 둘째 길: 이어지는 역(또는 공항 구간)이 다르거나, 같은 역이면 덜 갈아타는 길 가운데 가장 좋은 것
  const sameEnds = (x) => x.pre?.st === first.pre?.st && x.post?.st === first.post?.st && x.pre?.mode === first.pre?.mode && x.post?.mode === first.post?.mode;
  const second = all
    .filter((x) => x !== first && (sameEnds(x) ? x.transfers < first.transfers && railKey(x.rail) !== railKey(first.rail) : true))
    .sort((x, y) => x.score - y.score)[0];
  return { status: 'ok', routes: second ? [first, second] : [first] };
}

// 공항 끝점에서는 고른 후보 역에서 바로 타고 나가는 길만 본다 (graph.js는 고치지 않고 그래프 사본에서 막는다).
// 1) 같은 공항의 다른 역으로 걸어가거나 그 역에서 갈아타는 길은 빼고 본다. 그 길은 다른 후보로 따로 센다.
// 2) 같은 터미널에 철도 후보가 둘 이상이면 (하네다 제1·제2터미널: 게이큐와 모노레일) 다른 후보만 지나는 노선은 쓰지 않는다.
//    그래야 둘째 길로 "모노레일로 가는 길"이 갈려 나온다.
const AT_AIRPORT = (m) => m === 'rail' || m === 'walk' || m === 'shuttle';
function airportOnly(G, from, to, A, B, a, b) {
  const block = new Set();
  const ban = new Set();
  const side = (ep, C, c) => {
    if (ep.type !== 'airport') return;
    const own = new Set(G.twins(c.st));
    for (const t of ep.ap.terms) for (const l of t.links) if (AT_AIRPORT(l.mode)) for (const s of G.twins(l.st)) if (!own.has(s)) block.add(s);
    if (!AT_AIRPORT(c.seg.mode)) return;
    const mine = new Set([...own].flatMap((s) => [...G.linesAt[s]]));
    for (const o of C) if (o !== c && AT_AIRPORT(o.seg.mode)) for (const s of G.twins(o.st)) for (const l of G.linesAt[s]) if (!mine.has(l)) ban.add(l);
  };
  side(from, A, a); side(to, B, b);
  if (!block.size && !ban.size) return G;
  const walk = G.walk.slice();
  const linesAt = G.linesAt.slice();
  for (const l of ban) for (const seq of G.lines[l].seqs || []) for (const s of seq) if (linesAt[s] === G.linesAt[s]) linesAt[s] = new Set([...G.linesAt[s]].filter((x) => !ban.has(x)));
  for (const s of block) { linesAt[s] = new Set(); walk[s] = []; }
  for (const s of G.twins(a.st)) walk[s] = walk[s].filter(([n]) => !block.has(n));
  return { ...G, walk, linesAt };
}

function wrap(pre, rail, post, score) {
  return {
    pre, rail, post, score,
    transfers: rail?.transfers ?? 0,
    stops: rail?.stops ?? 0,
    km: rail?.km ?? 0,
    // 지도에 그릴 때 쓰는 철도 구간 (지금 drawRoute가 읽는 모양)
    legs: rail?.legs ?? [],
  };
}

/** 공항 구간 한 줄 글귀: "무료 셔틀버스 · 약 10분 (공항 안내 기준)" */
export function segText(seg) {
  if (!seg) return '';
  const min = seg.min != null ? `약 ${seg.min}분` : null;
  switch (seg.mode) {
    case 'rail': return '';
    case 'walk': return `걸어서 · ${min || '시간 확인 못 함'}${min ? ' (공항 안내 기준)' : ''}`;
    case 'shuttle': return `무료 셔틀버스 · ${min ? `${min} (공항 안내 기준)` : '시간 확인 못 함'}`;
    case 'bus': return min ? `버스 · ${min} (공항 안내 기준)` : '버스 시간 확인 못 함';
    default: return '택시 (역까지 가는 정기 버스를 찾지 못했습니다)';
  }
}
