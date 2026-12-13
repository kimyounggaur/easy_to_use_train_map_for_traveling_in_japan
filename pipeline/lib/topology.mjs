// 선로 도형에서 역 순서와 이웃 역을 계산 (설계 문서 7-2절 6번)
import { dist, projectToSegment } from './geo.mjs';

const KEY = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
const SNAP_M = 500; // 역을 선로에 내려놓는 최대 거리
const PARALLEL_M = 150; // 가장 가까운 선로보다 이만큼 안쪽이면 나란한 선로에도 올림

/**
 * @param {Array<Array<[number,number]>>} tracks  선로 조각(LineString 좌표 목록)
 * @param {Array<{id:string, pt:[number,number]}>} stations
 * @returns {{edges: Array<[string,string,number,boolean]>, report: object}}
 *   edges: [역 a, 역 b, 거리 km, 선로에서 잰 값인지]
 */
export function orderLine(tracks, stations) {
  // 1. 선로 꼭짓점 그물
  const nodeIdx = new Map();
  const nodes = []; // {p, adj: Map<idx, m>}
  const nodeOf = (p) => {
    const k = KEY(p);
    let i = nodeIdx.get(k);
    if (i === undefined) { i = nodes.length; nodeIdx.set(k, i); nodes.push({ p, adj: new Map(), st: null }); }
    return i;
  };
  const segs = []; // [i, j]
  for (const line of tracks) {
    for (let k = 1; k < line.length; k++) {
      const i = nodeOf(line[k - 1]), j = nodeOf(line[k]);
      if (i === j) continue;
      segs.push([i, j]);
    }
  }
  // 끝점이 다른 조각의 꼭짓점과 아주 가까우면(3m) 잇는다
  const ends = new Set();
  for (const line of tracks) { ends.add(nodeOf(line[0])); ends.add(nodeOf(line[line.length - 1])); }
  const endArr = [...ends];
  for (let a = 0; a < endArr.length; a++) {
    for (let b = a + 1; b < endArr.length; b++) {
      const pa = nodes[endArr[a]].p, pb = nodes[endArr[b]].p;
      if (Math.abs(pa[0] - pb[0]) > 0.0001 || Math.abs(pa[1] - pb[1]) > 0.0001) continue;
      if (dist(pa, pb) <= 3) segs.push([endArr[a], endArr[b]]);
    }
  }

  // 2. 역을 가장 가까운 선분에 내려놓음
  const onSeg = new Map(); // seg index -> [{t, sid}]
  const unplaced = [];
  for (const s of stations) {
    let best = null;
    const cands = [];
    for (let k = 0; k < segs.length; k++) {
      const a = nodes[segs[k][0]].p, b = nodes[segs[k][1]].p;
      // 빠른 거르기 (약 0.01도 ≈ 1km)
      const minx = Math.min(a[0], b[0]) - 0.01, maxx = Math.max(a[0], b[0]) + 0.01;
      const miny = Math.min(a[1], b[1]) - 0.008, maxy = Math.max(a[1], b[1]) + 0.008;
      if (s.pt[0] < minx || s.pt[0] > maxx || s.pt[1] < miny || s.pt[1] > maxy) continue;
      const r = projectToSegment(s.pt, a, b);
      if (r.d <= SNAP_M) cands.push({ k, ...r });
      if (!best || r.d < best.d) best = { k, ...r };
    }
    if (best && best.d <= SNAP_M) {
      // 나란히 달리는 선로(복복선 등)에도 같은 역을 올린다
      for (const c of cands) {
        if (c.d > best.d + PARALLEL_M) continue;
        if (!onSeg.has(c.k)) onSeg.set(c.k, []);
        onSeg.get(c.k).push({ t: c.t, sid: s.id, q: c.q, d: c.d });
      }
    } else unplaced.push(s);
  }

  // 3. 선분을 역 위치에서 쪼개 그물 완성
  const stNode = new Map();
  const link = (i, j) => {
    if (i === j) return;
    const m = dist(nodes[i].p, nodes[j].p);
    const cur = nodes[i].adj.get(j);
    if (cur === undefined || m < cur) { nodes[i].adj.set(j, m); nodes[j].adj.set(i, m); }
  };
  for (let k = 0; k < segs.length; k++) {
    const [i, j] = segs[k];
    const list = onSeg.get(k);
    if (!list) { link(i, j); continue; }
    list.sort((x, y) => x.t - y.t);
    let prev = i;
    for (const it of list) {
      let n = stNode.get(it.sid);
      if (n === undefined) {
        n = nodes.length; nodes.push({ p: it.q, adj: new Map(), st: it.sid }); stNode.set(it.sid, n);
      }
      link(prev, n); prev = n;
    }
    link(prev, j);
  }

  // 4. 역마다 선로를 따라가며 다른 역에 처음 닿는 곳을 이웃으로
  const pair = new Map(); // "a|b" -> m
  const addPair = (a, b, m) => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    const cur = pair.get(key);
    if (cur === undefined || m < cur) pair.set(key, m);
  };
  for (const [sid, start] of stNode) {
    const best = new Map([[start, 0]]);
    const heap = [[0, start]];
    while (heap.length) {
      heap.sort((x, y) => y[0] - x[0]);
      const [d, u] = heap.pop();
      if (d > (best.get(u) ?? Infinity)) continue;
      if (u !== start && nodes[u].st) { addPair(sid, nodes[u].st, d); continue; }
      if (d > 120000) continue;
      for (const [v, w] of nodes[u].adj) {
        const nd = d + w;
        if (nd < (best.get(v) ?? Infinity)) { best.set(v, nd); heap.push([nd, v]); }
      }
    }
  }

  // 5. 삼각형 줄이기: a-c가 a-b-c와 거의 같으면 a-c를 뺌
  const adj = new Map();
  const put = (a, b, m) => { if (!adj.has(a)) adj.set(a, new Map()); adj.get(a).set(b, m); };
  for (const [k, m] of pair) { const [a, b] = k.split('|'); put(a, b, m); put(b, a, m); }
  for (const [k, m] of [...pair]) {
    const [a, c] = k.split('|');
    const na = adj.get(a);
    if (!na) continue;
    for (const [b, m1] of na) {
      if (b === c) continue;
      const m2 = adj.get(b)?.get(c);
      if (m2 !== undefined && m1 + m2 <= m * 1.08) {
        pair.delete(k); adj.get(a).delete(c); adj.get(c).delete(a); break;
      }
    }
  }

  const edges = [...pair].map(([k, m]) => { const [a, b] = k.split('|'); return [a, b, m / 1000, true]; });
  const pos = new Map(stations.map((s) => [s.id, s.pt]));

  // 6. 선로에 못 올린 역: 기존 구간 사이에 끼우거나 가장 가까운 역에 잇기
  const placed = new Set(stNode.keys());
  const queue = [...unplaced];
  while (queue.length) {
    // 이미 놓인 역에 가장 가까운 것부터
    let bi = 0, bd = Infinity;
    for (let i = 0; i < queue.length; i++) {
      for (const p of placed) { const d = dist(queue[i].pt, pos.get(p)); if (d < bd) { bd = d; bi = i; } }
    }
    const u = queue.splice(bi, 1)[0];
    if (!placed.size) { placed.add(u.id); continue; }
    let bestE = -1, bestExtra = Infinity;
    for (let e = 0; e < edges.length; e++) {
      const [a, b] = edges[e];
      const dab = dist(pos.get(a), pos.get(b));
      const extra = dist(pos.get(a), u.pt) + dist(u.pt, pos.get(b)) - dab;
      if (extra < bestExtra && extra <= Math.max(0.15 * dab, 300)) { bestExtra = extra; bestE = e; }
    }
    if (bestE >= 0) {
      const [a, b] = edges[bestE];
      edges.splice(bestE, 1);
      edges.push([a, u.id, (dist(pos.get(a), u.pt) * 1.1) / 1000, false]);
      edges.push([u.id, b, (dist(u.pt, pos.get(b)) * 1.1) / 1000, false]);
    } else {
      // 끝 역(이웃이 하나 이하) 중 가장 가까운 곳에
      const deg = degrees(edges);
      let near = null, nd = Infinity, nearEnd = null, ned = Infinity;
      for (const p of placed) {
        const d = dist(u.pt, pos.get(p));
        if (d < nd) { nd = d; near = p; }
        if ((deg.get(p) || 0) <= 1 && d < ned) { ned = d; nearEnd = p; }
      }
      const to = nearEnd && ned <= nd * 1.5 ? nearEnd : near;
      edges.push([to, u.id, (dist(pos.get(to), u.pt) * 1.15) / 1000, false]);
    }
    placed.add(u.id);
  }

  // 7. 끊어진 덩어리 잇기 (가장 가까운 역끼리, 끝 역 우선)
  let comps = components(stations.map((s) => s.id), edges);
  let joins = 0;
  while (comps.length > 1) {
    const deg = degrees(edges);
    let best = null;
    const A = comps[0];
    for (let c = 1; c < comps.length; c++) {
      for (const a of A) for (const b of comps[c]) {
        let d = dist(pos.get(a), pos.get(b));
        if ((deg.get(a) || 0) > 1) d *= 1.6;
        if ((deg.get(b) || 0) > 1) d *= 1.6;
        if (!best || d < best.d) best = { a, b, d };
      }
    }
    edges.push([best.a, best.b, (dist(pos.get(best.a), pos.get(best.b)) * 1.15) / 1000, false]);
    joins++;
    comps = components(stations.map((s) => s.id), edges);
  }

  return {
    edges,
    report: {
      stations: stations.length,
      snapped: placed.size - unplaced.length,
      unplaced: unplaced.map((s) => s.id),
      joins,
      fallbackEdges: edges.filter((e) => !e[3]).length,
    },
  };
}

function degrees(edges) {
  const d = new Map();
  for (const [a, b] of edges) { d.set(a, (d.get(a) || 0) + 1); d.set(b, (d.get(b) || 0) + 1); }
  return d;
}

export function components(ids, edges) {
  const parent = new Map(ids.map((i) => [i, i]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  for (const [a, b] of edges) { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); }
  const g = new Map();
  for (const i of ids) { const r = find(i); if (!g.has(r)) g.set(r, []); g.get(r).push(i); }
  return [...g.values()].sort((a, b) => b.length - a.length);
}

/**
 * 이웃 목록을 순서 있는 줄(seqs)로 풀기. 갈라지는 노선은 여러 줄, 순환은 처음 역을 끝에 다시 넣음
 */
export function toSequences(ids, edges, pos) {
  const adj = new Map(ids.map((i) => [i, new Set()]));
  for (const [a, b] of edges) { adj.get(a).add(b); adj.get(b).add(a); }
  const used = new Set();
  const ek = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const free = (u) => [...adj.get(u)].filter((v) => !used.has(ek(u, v)));
  const seqs = [];
  const walk = (start) => {
    const seq = [start];
    let prev = null, u = start;
    for (;;) {
      const cand = free(u);
      if (!cand.length) break;
      let v = cand[0];
      if (cand.length > 1 && prev) {
        // 진행 방향과 가장 덜 꺾이는 쪽
        const dir = ang(pos.get(prev), pos.get(u));
        v = cand.reduce((b, c) => (turn(dir, ang(pos.get(u), pos.get(c))) < turn(dir, ang(pos.get(u), pos.get(b))) ? c : b));
      }
      used.add(ek(u, v)); seq.push(v); prev = u; u = v;
    }
    return seq;
  };
  const totalEdges = edges.length;
  // 가장 긴 줄기부터: 끝 역들 중 서로 가장 먼 쌍의 한쪽에서 시작
  while (used.size < totalEdges) {
    const ends = ids.filter((i) => free(i).length === 1);
    let start;
    if (ends.length) {
      start = ends.reduce((best, e) => (farthest(e) > farthest(best) ? e : best), ends[0]);
    } else start = ids.find((i) => free(i).length > 0);
    const s = walk(start);
    if (s.length > 1) seqs.push(s);
    else break;
  }
  if (!seqs.length && ids.length) seqs.push([ids[0]]);
  seqs.sort((a, b) => b.length - a.length);
  return seqs;

  function farthest(e) {
    let m = 0; const p = pos.get(e);
    for (const i of ids) m = Math.max(m, Math.abs(pos.get(i)[0] - p[0]) + Math.abs(pos.get(i)[1] - p[1]));
    return m;
  }
}

const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const turn = (a, b) => { let d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
