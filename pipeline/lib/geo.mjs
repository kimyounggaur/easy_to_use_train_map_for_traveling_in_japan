// 지리 계산 도구 (가공용)
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;

/** 두 점 [lng,lat] 사이 거리(m) */
export function dist(a, b) {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** 좁은 범위용 평면 좌표(m). 기준 위도로 경도를 줄임 */
export function planar(lat0) {
  const kx = (Math.cos(rad(lat0)) * Math.PI * R) / 180;
  const ky = (Math.PI * R) / 180;
  return { x: (p) => p[0] * kx, y: (p) => p[1] * ky, kx, ky };
}

/** 점 p를 선분 a-b에 내린 위치. t(0~1)와 거리(m) */
export function projectToSegment(p, a, b) {
  const pl = planar((a[1] + b[1]) / 2);
  const ax = a[0] * pl.kx, ay = a[1] * pl.ky;
  const bx = b[0] * pl.kx, by = b[1] * pl.ky;
  const px = p[0] * pl.kx, py = p[1] * pl.ky;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx, qy = ay + t * dy;
  return { t, d: Math.hypot(px - qx, py - qy), q: [qx / pl.kx, qy / pl.ky] };
}

/** 선 길이(m) */
export function lineLength(coords) {
  let s = 0;
  for (let i = 1; i < coords.length; i++) s += dist(coords[i - 1], coords[i]);
  return s;
}

/** 더글러스-포이커 단순화. tol은 m */
export function simplify(coords, tol) {
  if (coords.length <= 2) return coords.slice();
  const keep = new Uint8Array(coords.length);
  keep[0] = keep[coords.length - 1] = 1;
  const stack = [[0, coords.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let maxD = -1, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = projectToSegment(coords[i], coords[s], coords[e]).d;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return coords.filter((_, i) => keep[i]);
}

/** 웹 지도 타일 번호 */
export function tileOf(lng, lat, z) {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2) * n);
  return [x, y];
}

/** 타일의 경계 [west, south, east, north] */
export function tileBounds(x, y, z) {
  const n = 2 ** z;
  const lng = (x) => (x / n) * 360 - 180;
  const lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return [lng(x), lat(y + 1), lng(x + 1), lat(y)];
}

/** 선을 사각형으로 자름 (리앙-바스키). 결과는 선 조각들의 배열 */
export function clipLine(coords, [w, s, e, n]) {
  const parts = [];
  let cur = null;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i];
    const seg = clipSeg(a, b, w, s, e, n);
    if (!seg) { if (cur) { parts.push(cur); cur = null; } continue; }
    const [p, q] = seg;
    if (!cur) cur = [p];
    else if (cur[cur.length - 1][0] !== p[0] || cur[cur.length - 1][1] !== p[1]) { parts.push(cur); cur = [p]; }
    cur.push(q);
    if (q[0] !== b[0] || q[1] !== b[1]) { parts.push(cur); cur = null; }
  }
  if (cur) parts.push(cur);
  return parts.filter((p) => p.length >= 2);
}

function clipSeg(a, b, w, s, e, n) {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const ps = [-dx, dx, -dy, dy];
  const qs = [a[0] - w, e - a[0], a[1] - s, n - a[1]];
  for (let i = 0; i < 4; i++) {
    if (ps[i] === 0) { if (qs[i] < 0) return null; continue; }
    const t = qs[i] / ps[i];
    if (ps[i] < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
    else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  const p = t0 === 0 ? a : [a[0] + t0 * dx, a[1] + t0 * dy];
  const q = t1 === 1 ? b : [a[0] + t1 * dx, a[1] + t1 * dy];
  return [p, q];
}

/** 점이 다각형(GeoJSON Polygon/MultiPolygon 좌표) 안에 있는지 */
export function inPolygon(pt, geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  for (const poly of polys) {
    let inside = false;
    for (let r = 0; r < poly.length; r++) {
      const ring = poly[r];
      let c = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
      }
      if (r === 0) inside = c; else if (c) inside = false;
    }
    if (inside) return true;
  }
  return false;
}

export const round = (v, d = 5) => Math.round(v * 10 ** d) / 10 ** d;

/** 끝점이 맞닿은 선 조각을 이어 긴 선으로 (갈림길에서는 끊음) */
export function mergeLines(pieces) {
  const key = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  const ends = new Map();
  const add = (k, i) => { if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); };
  pieces.forEach((c, i) => { add(key(c[0]), i); add(key(c[c.length - 1]), i); });
  const used = new Uint8Array(pieces.length);
  const out = [];
  const nextAt = (k, self) => {
    const l = ends.get(k);
    if (!l || l.length !== 2) return -1; // 끝이거나 갈림길
    const o = l[0] === self ? l[1] : l[0];
    return used[o] || o === self ? -1 : o;
  };
  for (let i = 0; i < pieces.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    let line = pieces[i].slice();
    // 뒤로 잇기
    for (let cur = i;;) {
      const k = key(line[line.length - 1]);
      const o = nextAt(k, cur);
      if (o < 0) break;
      used[o] = 1;
      const c = pieces[o];
      line = line.concat((key(c[0]) === k ? c : c.slice().reverse()).slice(1));
      cur = o;
    }
    // 앞으로 잇기
    for (let cur = i;;) {
      const k = key(line[0]);
      const o = nextAt(k, cur);
      if (o < 0) break;
      used[o] = 1;
      const c = pieces[o];
      line = (key(c[c.length - 1]) === k ? c : c.slice().reverse()).slice(0, -1).concat(line);
      cur = o;
    }
    out.push(line);
  }
  return out;
}
