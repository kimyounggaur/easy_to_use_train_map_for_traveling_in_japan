// 공항 시트와 지도 아이콘 (공항 설계 7-1, 7-2). 전국 지도와 쉬운 노선도가 같이 쓴다.
import { h } from './dom.js';
import { kindLabel, kindGroup, termPos, distKm } from '../core/airports.js';

const ROLE_KO = { near: '가장 빨리 닿는 역', city: '도심 큰 역' };

// 역 하나만 지나는 노선이면 그 노선 이름 (걸어서 가는 역 앞에 붙임)
function soleLine(data, i) {
  const ls = data.stations[i].lines.filter((l) => !data.lines[l].service);
  return ls.length === 1 ? data.lines[ls[0]].ko : '';
}

const stName = (s) => (s.ko.endsWith('역') ? s.ko : `${s.ko}역`);

/**
 * 공항 시트. opts: { onStation(i), onFrom(a), onTo(a), onTrip(a) }
 * 분은 공식 안내에 값이 있을 때만 "약 N분"으로 보인다.
 */
export function airportPanel(data, a, opts = {}) {
  const { stations } = data;
  const label = kindLabel(a.kind);
  const group = kindGroup(a.kind);
  const view = (i) => (opts.onStation ? h('button', { class: 'btn sm', onclick: () => opts.onStation(i) }, '역 보기') : null);
  const multi = a.terms.length > 1;
  const body = [];

  if (group === 'none') {
    body.push(h('p', { class: 'ap-line' }, '이 섬에는 전철이 없습니다.'));
  } else {
    for (const t of a.terms) {
      if (multi) body.push(h('div', { class: 'sec' }, t.ko));
      const rows = [];
      const bus = t.links.filter((l) => l.mode === 'bus');
      const taxi = t.links.filter((l) => l.mode === 'taxi');
      for (const l of t.links) {
        const s = stations[l.st];
        if (l.mode === 'rail') rows.push(row([l.via, stName(s)].filter(Boolean).join(' '), view(l.st)));
        else if (l.mode === 'walk') {
          const line = soleLine(data, l.st);
          rows.push(row(`${[line, stName(s)].filter(Boolean).join(' ')}, 걸어서${l.min != null ? ` 약 ${l.min}분` : ''}`, view(l.st)));
        } else if (l.mode === 'shuttle') rows.push(row(`무료 셔틀버스${l.min != null ? ` 약 ${l.min}분` : ''} → ${stName(s)}`, view(l.st)));
      }
      if (bus.length) {
        rows.push(h('li', { class: 'ap-head' }, '버스로 갈 수 있는 역'));
        const roles = new Set(bus.map((l) => l.role).filter(Boolean));
        for (const l of bus) {
          const role = bus.length > 1 && roles.size > 1 && ROLE_KO[l.role] ? ` (${ROLE_KO[l.role]})` : '';
          rows.push(row(`${stName(stations[l.st])}${role}${l.min != null ? ` 약 ${l.min}분` : ''}`, view(l.st)));
        }
      }
      if (taxi.length) {
        const pos = termPos(a, t) || [a.lng, a.lat];
        const l = taxi[0];
        const s = stations[l.st];
        rows.push(h('li', { class: 'ap-plain' }, '역까지 가는 정기 버스를 찾지 못했습니다.'));
        rows.push(row(`가장 가까운 역: ${stName(s)} (약 ${Math.max(1, Math.round(distKm(pos, [s.lng, s.lat])))} km)`, view(l.st)));
      }
      body.push(h('ul', { class: 'ap-rows' }, rows));
      if (bus.length) body.push(h('p', { class: 'note' }, '운행 시간과 요금은 공항 안내에서 확인하세요.'));
    }
    if (a.note) body.push(h('p', { class: 'note' }, a.note));
  }

  const buttons = h('div', { class: 'row' },
    group !== 'none' && opts.onFrom ? h('button', { class: 'btn primary', onclick: () => opts.onFrom(a) }, '여기서 출발') : null,
    group !== 'none' && opts.onTo ? h('button', { class: 'btn', onclick: () => opts.onTo(a) }, '여기로 도착') : null,
    opts.onTrip ? h('button', { class: 'btn', onclick: () => opts.onTrip(a) }, '내 여행에 담기') : null,
    a.url ? h('a', { class: 'btn', href: a.url, target: '_blank', rel: 'noopener' }, '공항 교통 안내 ↗') : null,
  );

  return [
    h('div', { class: 'st-name' }, h('h2', {}, h('span', { class: 'ap-mark', 'aria-hidden': 'true' }, '✈'), ' ', a.ko), label && group !== 'none' ? h('span', { class: `chip ap-${group}` }, label) : null),
    h('p', { class: 'st-sub' }, h('span', { class: 'jp', lang: 'ja' }, a.ja), a.iata ? ` · ${a.iata}` : '', a.ko2 ? ` · ${a.ko2}` : ''),
    ...body,
    buttons,
    a.checked ? h('p', { class: 'note' }, `확인한 날 ${a.checked}`) : null,
    h('p', { class: 'note' }, '비행기 시간과 항공편은 안내하지 않습니다.'),
  ];
}

function row(text, btn) {
  return h('li', {}, h('span', { class: 'ap-dot', 'aria-hidden': 'true' }), h('span', { class: 'ap-t' }, text), btn);
}

// ---------- 지도 아이콘 (캔버스로 그려 SDF로 넣는다. 색은 층에서 바꾼다) ----------
const ICON_PX = 48; // 그림 크기 (화면 픽셀 비율 2로 넣어 24px)
const PAD = 8; // 둘레 (테두리가 들어갈 자리)
const SDF_R = 8;
export const ICON_SHAPE_PX = (ICON_PX - PAD * 2) / 2; // 아이콘 크기 1일 때 비행기가 차지하는 화면 크기 (16px)

// 비행기 윤곽 (24칸 안, 위를 향함). 그릴 때 45도 돌려 오른쪽 위를 향하게
const PLANE = [[12, 1.5], [13.3, 3.2], [13.3, 9], [21.5, 13.6], [21.5, 15.8], [13.3, 13.3], [13.3, 18.6], [15.8, 20.4], [15.8, 22], [12, 21], [8.2, 22], [8.2, 20.4], [10.7, 18.6], [10.7, 13.3], [2.5, 15.8], [2.5, 13.6], [10.7, 9], [10.7, 3.2]];

function planePath(ctx) {
  ctx.beginPath();
  PLANE.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

const DRAW = {
  'ap-full': (ctx) => {
    ctx.save(); ctx.translate(12, 12); ctx.rotate(Math.PI / 4); ctx.translate(-12, -12);
    planePath(ctx); ctx.fill(); ctx.restore();
  },
  'ap-bus': (ctx) => {
    ctx.save(); ctx.translate(12, 12); ctx.rotate(Math.PI / 4); ctx.translate(-12, -12);
    planePath(ctx); ctx.lineWidth = 1.7; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore();
    // 오른쪽 아래 작은 버스
    ctx.save();
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(13.5, 14.5, 10, 7.5, 1.6) : ctx.rect(13.5, 14.5, 10, 7.5); ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillRect(15, 16, 7, 2.4); // 창
    ctx.beginPath(); ctx.arc(16.3, 22, 1.2, 0, Math.PI * 2); ctx.arc(20.7, 22, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },
};

function sdfImage(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = ICON_PX;
  const ctx = c.getContext('2d');
  const k = (ICON_PX - PAD * 2) / 24;
  ctx.translate(PAD, PAD); ctx.scale(k, k);
  ctx.fillStyle = ctx.strokeStyle = '#000';
  draw(ctx);
  const src = ctx.getImageData(0, 0, ICON_PX, ICON_PX).data;
  const N = ICON_PX * ICON_PX;
  const inside = new Uint8Array(N);
  for (let p = 0; p < N; p++) inside[p] = src[p * 4 + 3] > 127 ? 1 : 0;
  // 경계 점 (옆 칸과 안팎이 다른 점)
  const edges = [];
  for (let y = 0; y < ICON_PX; y++) for (let x = 0; x < ICON_PX; x++) {
    const p = y * ICON_PX + x;
    const v = inside[p];
    if ((x > 0 && inside[p - 1] !== v) || (x < ICON_PX - 1 && inside[p + 1] !== v) || (y > 0 && inside[p - ICON_PX] !== v) || (y < ICON_PX - 1 && inside[p + ICON_PX] !== v)) edges.push([x, y, v]);
  }
  const out = new Uint8ClampedArray(N * 4);
  for (let y = 0; y < ICON_PX; y++) for (let x = 0; x < ICON_PX; x++) {
    const p = y * ICON_PX + x;
    const v = inside[p];
    let best = Infinity;
    for (const [ex, ey, ev] of edges) if (ev !== v) { const d = (ex - x) ** 2 + (ey - y) ** 2; if (d < best) best = d; }
    const d = Math.sqrt(best) - 0.5;
    const sd = v ? -d : d;
    out[p * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, 0.75 - sd / SDF_R)));
  }
  return { width: ICON_PX, height: ICON_PX, data: out };
}

const cache = {};
export const AIRPORT_ICONS = Object.keys(DRAW);
/** 지도에 아이콘을 넣는다 (없을 때만). styleimagemissing에서도 부른다 */
export function addAirportIcon(map, id) {
  if (!DRAW[id] || map.hasImage(id)) return;
  cache[id] ||= sdfImage(DRAW[id]);
  map.addImage(id, cache[id], { sdf: true, pixelRatio: 2 });
}
