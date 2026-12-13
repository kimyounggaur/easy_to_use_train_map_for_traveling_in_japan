// 경로 계산 (설계 8-7). 점은 (역, 노선) 쌍. 비용은 순서를 매기는 데만 쓰고 화면에 시간으로 보여 주지 않는다.

export const SPEED = { shinkansen: 200, jr: 45, private: 45, subway: 32, monorail: 28, agt: 28, tram: 14, cable: 10 }; // km/h
export const TRANSFER_MIN = 8;
export const WALK_M_PER_MIN = 70;
// 신칸센은 자주 다니지 않고 따로 표를 사야 하므로 탈 때 덧붙이는 값 (분)
export const BOARD_EXTRA = { shinkansen: 12 };

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(k, v) {
    const a = this.a; a.push([k, v]);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
}

// graph: graph.json, lines: 노선 배열 (cls 필요), stations: 역 배열 (ja, lat, lng 필요)
export function buildGraph(graph, lines, stations) {
  const nStations = stations.length;
  const ride = Array.from({ length: nStations }, () => []); // [이웃, 노선, km]
  const linesAt = Array.from({ length: nStations }, () => new Set());
  for (const [a, b, l, km] of graph.edges) {
    ride[a].push([b, l, km]); ride[b].push([a, l, km]);
    linesAt[a].add(l); linesAt[b].add(l);
  }
  const walk = Array.from({ length: nStations }, () => []); // [이웃, 미터]
  for (const [a, b, m] of graph.xfers) { walk[a].push([b, m]); walk[b].push([a, m]); }
  const through = new Map(); // 역 → Set("la,lb")
  for (const [la, lb, s] of graph.through) {
    if (!through.has(s)) through.set(s, new Set());
    through.get(s).add(`${la},${lb}`).add(`${lb},${la}`);
  }
  // 이름이 같고 1.2km 안에 있는 역 묶음은 출발·도착에서 하나로 본다 (회사마다 따로 잡힌 역)
  const byName = new Map();
  stations.forEach((s, i) => { if (!byName.has(s.ja)) byName.set(s.ja, []); byName.get(s.ja).push(i); });
  const twins = (i) => (byName.get(stations[i].ja) || [i]).filter((j) => j === i || near(stations[i], stations[j]) < 1200);
  return { ride, walk, through, linesAt, lines, twins, L: lines.length + 1, n: nStations };
}

function near(a, b) {
  const x = (b.lng - a.lng) * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180) * 111320;
  const y = (b.lat - a.lat) * 110540;
  return Math.hypot(x, y);
}

// opts.noShinkansen, opts.transferMin
export function findRoute(G, from, to, opts = {}) {
  if (from === to) return null;
  const { ride, walk, through, linesAt, lines } = G;
  const L = G.L + 1; // 마지막 칸: 걸어서 막 도착한 상태(또 걷지 않음)
  const xfer = opts.transferMin ?? TRANSFER_MIN;
  const banned = (l) => opts.noShinkansen && lines[l].cls === 'shinkansen';
  const OFF = L - 2; // 열차 밖(역에 서 있음)
  const WK = L - 1;
  const key = (s, l) => s * L + l;
  const dist = new Map();
  const prev = new Map();
  const heap = new Heap();
  const relax = (k, d, p, how) => {
    if (d < (dist.get(k) ?? Infinity)) { dist.set(k, d); prev.set(k, [p, how]); heap.push(d, k); }
  };
  const starts = new Set(G.twins(from));
  const goals = new Set(G.twins(to));
  if ([...starts].some((s) => goals.has(s))) return null;
  for (const s of starts) { const k = key(s, OFF); dist.set(k, 0); heap.push(0, k); }
  let goal = null;
  while (heap.size) {
    const [d, k] = heap.pop();
    if (d > (dist.get(k) ?? Infinity)) continue;
    const s = Math.floor(k / L), l = k % L;
    if (goals.has(s)) { goal = k; break; }
    if (l === OFF || l === WK) {
      const atStart = starts.has(s) && d === 0;
      const fromStartWalk = l === WK && prev.get(k)?.[0] != null && starts.has(Math.floor(prev.get(k)[0] / L)) && dist.get(prev.get(k)[0]) === 0;
      const boardCost = atStart ? 0 : fromStartWalk ? TRANSFER_MIN / 2 : xfer;
      for (const nl of linesAt[s]) if (!banned(nl)) relax(key(s, nl), d + boardCost + (BOARD_EXTRA[lines[nl].cls] || 0), k, 'board');
      if (l === OFF) for (const [n, m] of walk[s]) if (!starts.has(n)) relax(key(n, WK), d + m / WALK_M_PER_MIN, k, 'walk');
    } else {
      for (const [n, nl, km] of ride[s]) if (nl === l) relax(key(n, l), d + (km / (SPEED[lines[l].cls] || 40)) * 60, k, 'ride');
      relax(key(s, OFF), d, k, 'alight');
      const th = through.get(s);
      if (th) for (const nl of linesAt[s]) if (nl !== l && !banned(nl) && th.has(`${l},${nl}`)) relax(key(s, nl), d, k, 'through');
    }
  }
  if (goal == null) return null;
  // 되짚기
  const steps = [];
  for (let k = goal; prev.has(k);) {
    const [p, how] = prev.get(k);
    if (p == null) break;
    steps.push({ from: Math.floor(p / L), to: Math.floor(k / L), line: k % L >= OFF ? null : k % L, how });
    k = p;
  }
  steps.reverse();
  return toLegs(G, steps, dist.get(goal));
}

function toLegs(G, steps, cost) {
  const legs = [];
  for (const st of steps) {
    if (st.how === 'ride') {
      const last = legs[legs.length - 1];
      const km = G.ride[st.from].find(([n, l]) => n === st.to && l === st.line)[2];
      if (last && last.type === 'ride' && last.line === st.line) { last.stations.push(st.to); last.km += km; }
      else legs.push({ type: 'ride', line: st.line, stations: [st.from, st.to], km, through: last?.pendingThrough || false });
    } else if (st.how === 'walk') {
      const m = G.walk[st.from].find(([n]) => n === st.to)[1];
      legs.push({ type: 'walk', from: st.from, to: st.to, m });
    } else if (st.how === 'through') {
      const last = legs[legs.length - 1];
      if (last) last.pendingThrough = true;
    }
  }
  // 직통으로 이어진 다음 구간 표시
  for (let i = 1; i < legs.length; i++) if (legs[i - 1].pendingThrough && legs[i].type === 'ride') legs[i].through = true;
  for (const l of legs) delete l.pendingThrough;
  const rides = legs.filter((l) => l.type === 'ride');
  const transfers = rides.filter((l, i) => i > 0 && !l.through).length;
  return {
    legs,
    transfers,
    stops: rides.reduce((a, l) => a + l.stations.length - 1, 0),
    km: Math.round(rides.reduce((a, l) => a + l.km, 0) * 10) / 10,
    cost,
  };
}

// 빠를 것 같은 길과 덜 갈아타는 길, 최대 2개
export function findRoutes(G, from, to, opts = {}) {
  const fast = findRoute(G, from, to, opts);
  if (!fast) return [];
  const fewer = findRoute(G, from, to, { ...opts, transferMin: 45 });
  if (!fewer || fewer.transfers >= fast.transfers || sameLines(fast, fewer)) return [fast];
  return [fast, fewer];
}

function sameLines(a, b) {
  const f = (r) => r.legs.filter((l) => l.type === 'ride').map((l) => l.line).join(',');
  return f(a) === f(b);
}
