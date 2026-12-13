// 도시별 쉬운 노선도를 그릴 때 쓰는 계산 (DOM 없음). views/city.js와 시험이 같이 쓴다
// 같은 구간을 여러 노선이 지나면 나란히 벌려 그린다
export function lineGeometry(city) {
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
export function labelBox(o) {
  const lb = LABEL_BOX[o.label] || LABEL_BOX.r;
  const w = o.ko.length * 12.5;
  const x0 = o.x + lb[0] + (lb[2] < 0 ? -w : lb[2] === 0 ? -w / 2 : 0);
  return [x0, o.y + lb[1], x0 + w, o.y + lb[3]];
}
export function planeSpot(city, st, taken = []) {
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

// 그림 밖으로 이어지는 곳 안내 글. 역 아래(아래가 모자라면 위)에 두고, 한 역에 여럿이면 줄을 바꿔 쌓고,
// 글 폭을 어림해 그림 밖으로 나가지 않게 왼쪽 끝 자리를 정한다 (text-anchor start). b.align으로 왼쪽·오른쪽에, b.above로 역 위에 둘 수 있다
export const beyondText = (b) => `→ ${b.a ? '✈ ' : ''}${b.text}`;
export const textWidth = (t, size = 11) => [...t].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e7f ? size : size * 0.6), 0);
export function beyondSpot(city, b, all = city.beyond || []) {
  const [, , W, H] = city.viewBox;
  const st = city.stations[b.st];
  const same = all.filter((o) => o.st === b.st);
  const n = same.indexOf(b), LH = 15;
  const w = textWidth(beyondText(b));
  const below = !b.above && st.y + 34 + LH * (same.length - 1) <= H - 6;
  const y = below ? st.y + 34 + LH * n : st.y - 24 - LH * n;
  // align: 'left'이면 역 왼쪽으로, 'right'이면 오른쪽으로 (역 옆을 지나는 선을 피할 때). 없으면 가운데
  const x0 = b.align === 'left' ? st.x - w + 4 : b.align === 'right' ? st.x - 4 : st.x - w / 2;
  const x = Math.max(6, Math.min(W - 6 - w, x0 + (b.dx || 0)));
  return [Math.round(x), Math.round(y + (b.dy || 0))];
}
