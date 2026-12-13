// 첫 화면에 쓰는 가벼운 일본 그림(SVG)을 만든다. 지도 라이브러리 없이 바로 뜬다.
// 입력: app/data/geo/land.geojson, app/data/geo/trunk.geojson  출력: app/data/preview.svg
import { readFileSync, writeFileSync } from 'node:fs';

const P = (f) => new URL('../' + f, import.meta.url);
const land = JSON.parse(readFileSync(P('app/data/geo/land.geojson'), 'utf8'));
const trunk = JSON.parse(readFileSync(P('app/data/geo/trunk.geojson'), 'utf8'));
const meta = JSON.parse(readFileSync(P('app/data/meta.json'), 'utf8'));

// 오키나와는 왼쪽 위 상자에 따로 넣는다(일반 일본 지도의 관례)
const MAIN = { w: 127.5, e: 146.2, s: 30.8, n: 45.6 };
const OKI = { w: 126.6, e: 128.4, s: 25.9, n: 26.95 };
const W = 600, H = 640, K = Math.cos((38 * Math.PI) / 180);
const sc = Math.min(W / ((MAIN.e - MAIN.w) * K), H / (MAIN.n - MAIN.s));
const prj = ([x, y]) => {
  if (x < 129 && y < 27.5) { // 오키나와 본섬 → 왼쪽 위 상자
    const s2 = sc * 0.9;
    return [20 + (x - OKI.w) * K * s2, 30 + (OKI.n - y) * s2];
  }
  return [(x - MAIN.w) * K * sc, (MAIN.n - y) * sc];
};
const inMain = ([x, y]) => (x >= MAIN.w && y >= MAIN.s) || (x >= OKI.w && x <= OKI.e && y >= OKI.s && y <= OKI.n);

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = out[out.length - 1], [bx, by] = pts[i];
    if (Math.hypot(bx - ax, by - ay) >= tol) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}
const path = (pts, close) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') + (close ? 'Z' : '');
function area(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; } return Math.abs(a / 2); }

const landD = [];
for (const f of land.features) {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of polys) {
    const ring = poly[0];
    if (!ring.some(inMain)) continue;
    const pts = simplify(ring.map(prj), 2.2);
    if (pts.length < 4 || area(pts) < 6) continue;
    landD.push(path(pts, true));
  }
}
const cls = meta.classes;
const shin = [], jr = [];
for (const f of trunk.features) {
  const c = cls[f.properties.c];
  if (c !== 'shinkansen' && c !== 'jr') continue;
  const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const ln of lines) {
    if (!ln.some(inMain)) continue;
    const pts = simplify(ln.map(prj), c === 'shinkansen' ? 1.5 : 3);
    if (pts.length < 2) continue;
    (c === 'shinkansen' ? shin : jr).push(path(pts));
  }
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="일본 전체 철도 지도 미리보기">
<rect x="8" y="14" width="150" height="80" rx="6" fill="none" stroke="var(--line,#ccc)" stroke-dasharray="4 4"/>
<path d="${landD.join('')}" fill="var(--land,#e9e6df)" stroke="var(--line,#cfc9bd)" stroke-width="0.8"/>
<path d="${jr.join('')}" fill="none" stroke="var(--cls-jr,#3a9d5d)" stroke-width="1" stroke-opacity="0.55" stroke-linecap="round"/>
<path d="${shin.join('')}" fill="none" stroke="var(--cls-shinkansen,#1A5FB4)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;
writeFileSync(P('app/data/preview.svg'), svg);
console.log(`preview.svg ${(svg.length / 1024).toFixed(0)}KB (육지 ${landD.length}, 신칸센 ${shin.length}, JR ${jr.length})`);
