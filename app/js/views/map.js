// 전국 실제 지도 (설계 8-4, 8-5). 지도 라이브러리는 이 화면에 들어올 때만 불러온다.
import { loadCore, fetchJSON, dataUrl, local } from '../core/store.js';
import { CLASSES, lineColor, isDark, darkSafe } from '../core/classes.js';
import { onThemeChange } from '../core/theme.js';
import { PREF_KO } from '../core/names.js';
import { h, toast } from '../ui/dom.js';
import { go, replace } from '../router.js';
import { kindGroup, termPos, airportValue, segText } from '../core/airports.js';
import { airportPanel, addAirportIcon, ICON_SHAPE_PX } from '../ui/airport.js';

const JAPAN = [[127.4, 25.9], [146.0, 45.7]];
const MAX_BOUNDS = [[118, 20], [156, 50]];
const EMPTY = { type: 'FeatureCollection', features: [] };
const RANK_ZOOM = [0, 5, 6.5, 8, 11]; // 역 점이 보이기 시작하는 확대 단계
const LABEL_ZOOM = [3.5, 5.5, 7, 9.5, 12.5]; // 역 이름
const DETAIL_ZOOM = 8;
// 공항 (공항 설계 7-1): 등급별 아이콘이 보이기 시작하는 확대, 이름이 보이는 확대, 아이콘 크기(px)
const AP_ZOOM = [0, 5, 7];
const AP_LABEL_ZOOM = [3.5, 5.5, 7.5];
const AP_SIZE = [22, 20, 18];
const AP_NONE_SIZE = 14;
const AP_DETAIL_ZOOM = 12; // 터미널 점, 역까지 점선, 공항에 붙은 역 이름
const AP_TAG_ZOOM = 10;
const AP_LAYERS = ['ap-0', 'ap-0m', 'ap-1', 'ap-1m', 'ap-2', 'ap-term'];
const N02_CREDIT = '「国土数値情報（鉄道データ）」（国土交通省）を加工して作成';
const GSI_ATTR = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">지리원 타일(国土地理院)</a>';

let S = null;

const prefs = () => local.get('jrmap.prefs.v1', {});
const setPref = (k, v) => local.set('jrmap.prefs.v1', { ...prefs(), [k]: v });

function palette(dark) {
  return dark
    ? { water: '#0b1620', land: '#1a2229', border: '#2e3943', casing: '#0e1317', ink: '#eef2f5', halo: '#0e1317', st: '#0e1317', sub: '#9aa7b3', sel: '#7aa2ff', walk: '#9aa7b3', ap: '#a9c1ff' }
    : { water: '#d7e6f0', land: '#f7f6f2', border: '#cdc9c0', casing: '#ffffff', ink: '#14191f', halo: '#ffffff', st: '#ffffff', sub: '#5b6673', sel: '#1d4ed8', walk: '#5b6673', ap: '#1c3f8f' };
}

function classIndex(meta) {
  return Object.fromEntries(meta.classes.map((c, i) => [c, i]));
}

function classMatch(meta, f) {
  const e = ['match', ['get', 'c']];
  meta.classes.forEach((c, i) => e.push(i, f(CLASSES[c] || CLASSES.private, c)));
  e.push(f(CLASSES.private, 'private'));
  return e;
}

function lineColorExpr(data, dark) {
  const e = ['match', ['get', 'l']];
  let n = 0;
  data.lines.forEach((l, i) => { if (l.color && !l.service) { e.push(i, dark ? darkSafe(l.color) : l.color); n++; } });
  const byClass = classMatch(data.meta, (c) => (dark ? c.dark : c.color));
  return n ? [...e, byClass] : byClass;
}

function widthExpr(meta, extra = 0) {
  const w = classMatch(meta, (c) => c.width);
  return ['interpolate', ['linear'], ['zoom'], 4, ['+', ['*', w, 0.55], extra], 9, ['+', ['*', w, 1.1], extra], 14, ['+', ['*', w, 2.2], extra]];
}

function stationsFC(data) {
  return {
    type: 'FeatureCollection',
    features: data.stations.map((s) => ({ type: 'Feature', id: s.i, geometry: { type: 'Point', coordinates: [s.lng, s.lat] }, properties: { i: s.i, r: s.rank, ko: s.ko, ja: s.ja, ap: data.apStations?.has(s.i) ? 1 : 0 } })),
  };
}

// 공항 자료원 셋: 공항 점, 터미널 점(위치를 아는 터미널이 둘 이상인 공항만), 터미널에서 역까지 곧은 선
function airportsFC(data) {
  const pts = [], terms = [], links = [];
  const fc = (features) => ({ type: 'FeatureCollection', features });
  for (const a of data.airports || []) {
    const known = a.terms.filter((t) => t.lat != null);
    const mt = known.length > 1 ? 1 : 0;
    pts.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [a.lng, a.lat] }, properties: { k: a.i, t: a.tier, kind: kindGroup(a.kind), ko: a.ko, tag: a.tag, mt } });
    if (mt) for (const t of known) terms.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [t.lng, t.lat] }, properties: { k: a.i, term: t.key, ko: `${a.ko} ${t.ko}` } });
    for (const t of a.terms) {
      const p = termPos(a, t);
      if (!p) continue;
      for (const l of t.links) {
        if (l.mode === 'bus' || l.mode === 'taxi') continue;
        const s = data.stations[l.st];
        if (Math.abs(s.lng - p[0]) + Math.abs(s.lat - p[1]) < 0.0004) continue; // 역이 터미널 바로 아래
        links.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [p, [s.lng, s.lat]] }, properties: { k: a.i, mode: l.mode } });
      }
    }
  }
  return { airports: fc(pts), terms: fc(terms), links: fc(links) };
}

// 고른 공항에서 버스·택시로 가는 역까지 곧은 선과 글자
function busFC(a) {
  const { stations } = S.data;
  const features = [];
  for (const t of a.terms) {
    const p = termPos(a, t) || [a.lng, a.lat];
    for (const l of t.links) {
      if (l.mode !== 'bus' && l.mode !== 'taxi') continue;
      const s = stations[l.st];
      features.push({ type: 'Feature', properties: { text: l.mode === 'taxi' ? '택시' : l.min != null ? `버스 약 ${l.min}분` : '버스' }, geometry: { type: 'LineString', coordinates: [p, [s.lng, s.lat]] } });
    }
  }
  return { type: 'FeatureCollection', features };
}

function airportLayer(P, id, filter, tier, maxzoom) {
  const ko = ['get', 'ko'];
  const withTag = ['case', ['==', ['get', 'tag'], ''], ko, ['format', ko, {}, '\n', {}, ['get', 'tag'], { 'font-scale': 0.78 }]];
  const color = ['match', ['get', 'kind'], 'none', P.sub, P.ap];
  return {
    id, type: 'symbol', source: 'airports', minzoom: AP_ZOOM[tier], ...(maxzoom ? { maxzoom } : {}), filter,
    layout: {
      'icon-image': ['match', ['get', 'kind'], 'bus', 'ap-bus', 'ap-full'],
      'icon-size': ['match', ['get', 'kind'], 'none', AP_NONE_SIZE / ICON_SHAPE_PX, AP_SIZE[tier] / ICON_SHAPE_PX],
      'icon-allow-overlap': true,
      'text-field': ['step', ['zoom'], '', AP_LABEL_ZOOM[tier], ko, AP_TAG_ZOOM, withTag],
      'text-font': ['sans-serif'],
      'text-size': [15, 14, 13][tier],
      'text-optional': true,
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
      'text-radial-offset': 1.25,
      'text-justify': 'auto',
      'text-max-width': 12,
      'symbol-sort-key': tier,
    },
    paint: { 'icon-color': color, 'icon-halo-color': P.halo, 'icon-halo-width': 3, 'text-color': color, 'text-halo-color': P.halo, 'text-halo-width': 1.8 },
  };
}

function buildStyle(data, dark, bgOn) {
  const P = palette(dark);
  const meta = data.meta;
  const ci = classIndex(meta);
  const sub = ci.subway ?? -1;
  const layers = [
    { id: 'water', type: 'background', paint: { 'background-color': P.water } },
    { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': P.land } },
    { id: 'gsi', type: 'raster', source: 'gsi', minzoom: 5, layout: { visibility: bgOn ? 'visible' : 'none' }, paint: { 'raster-opacity': dark ? 0.35 : 0.9 } },
    { id: 'pref', type: 'line', source: 'land', paint: { 'line-color': P.border, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.4, 10, 1] } },
  ];
  for (const [src, minzoom, maxzoom, colors] of [['trunk', 0, DETAIL_ZOOM, classMatch(meta, (c) => (dark ? c.dark : c.color))], ['detail', DETAIL_ZOOM, 24, lineColorExpr(data, dark)]]) {
    const z = { minzoom, maxzoom };
    layers.push(
      { id: `${src}-case`, type: 'line', source: src, ...z, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': P.casing, 'line-width': widthExpr(meta, 2.2), 'line-opacity': 0.9 } },
      { id: `${src}-line`, type: 'line', source: src, ...z, filter: ['!=', ['get', 'c'], sub], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colors, 'line-width': widthExpr(meta) } },
      { id: `${src}-sub`, type: 'line', source: src, ...z, filter: ['==', ['get', 'c'], sub], layout: { 'line-join': 'round' }, paint: { 'line-color': colors, 'line-width': widthExpr(meta), 'line-dasharray': [2, 1] } },
      { id: `${src}-hl`, type: 'line', source: src, ...z, filter: ['==', ['get', 'l'], -1], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colors, 'line-width': widthExpr(meta, 3.5) } },
    );
  }
  layers.push(
    { id: 'hlseq', type: 'line', source: 'hlseq', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 3, 12, 7], 'line-opacity': 0.85 } },
    { id: 'route-case', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'ride'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': P.casing, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 7, 12, 12] } },
    { id: 'route-line', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'ride'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 4.5, 12, 8] } },
    { id: 'route-walk', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'walk'], paint: { 'line-color': P.walk, 'line-width': 3, 'line-dasharray': [1, 1.2] } },
    // 공항에서 역까지: 셔틀·버스·택시는 긴 점선 (실제 도로가 아님)
    { id: 'route-road', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'road'], paint: { 'line-color': P.walk, 'line-width': 3, 'line-dasharray': [4, 2.5] } },
    { id: 'ap-walk', type: 'line', source: 'ap-links', minzoom: AP_DETAIL_ZOOM, paint: { 'line-color': P.ap, 'line-width': 2, 'line-dasharray': [1.2, 1.4] } },
    { id: 'ap-bus', type: 'line', source: 'ap-sel', paint: { 'line-color': P.ap, 'line-width': 2.5, 'line-dasharray': [4, 2.5] } },
  );
  // 역 점: 등급마다 따로 (확대 단계별로 보임)
  for (let r = 4; r >= 0; r--) {
    layers.push({
      id: `st-${r}`, type: 'circle', source: 'stations', minzoom: RANK_ZOOM[r], filter: ['==', ['get', 'r'], r],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 2 + (4 - r) * 0.5, 10, 3 + (4 - r) * 0.5, 15, 6 + (4 - r) * 0.5],
        'circle-color': P.st, 'circle-stroke-color': P.ink, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 4, 1, 12, 1.8],
      },
    });
  }
  layers.push(
    { id: 'route-stop', type: 'circle', source: 'route', filter: ['==', ['get', 'k'], 'stop'], paint: { 'circle-radius': 7, 'circle-color': P.st, 'circle-stroke-color': P.ink, 'circle-stroke-width': 3 } },
    { id: 'sel', type: 'circle', source: 'stations', filter: ['==', ['get', 'i'], -1], paint: { 'circle-radius': 9, 'circle-color': P.st, 'circle-stroke-color': P.sel, 'circle-stroke-width': 4 } },
    { id: 'me', type: 'circle', source: 'me', paint: { 'circle-radius': 7, 'circle-color': '#2563eb', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } },
  );
  for (let r = 4; r >= 0; r--) {
    layers.push({
      id: `lb-${r}`, type: 'symbol', source: 'stations', minzoom: LABEL_ZOOM[r], filter: ['all', ['==', ['get', 'r'], r], ['!=', ['get', 'ap'], 1]],
      layout: {
        'text-field': ['step', ['zoom'], ['get', 'ko'], 13, ['format', ['get', 'ko'], {}, '\n', {}, ['get', 'ja'], { 'font-scale': 0.8 }]],
        'text-font': ['sans-serif'],
        'text-size': [14, 13.5, 13, 12, 12][r],
        'text-variable-anchor': ['top', 'bottom', 'right', 'left'],
        'text-radial-offset': 0.7,
        'text-justify': 'auto',
        'symbol-sort-key': r,
        'text-max-width': 12,
      },
      paint: { 'text-color': P.ink, 'text-halo-color': P.halo, 'text-halo-width': 1.6 },
    });
  }
  // 공항에 붙은 역의 이름은 확대 12부터만 (공항 이름과 겹치지 않게)
  layers.push(
    {
      id: 'lb-ap', type: 'symbol', source: 'stations', minzoom: AP_DETAIL_ZOOM, filter: ['==', ['get', 'ap'], 1],
      layout: { 'text-field': ['step', ['zoom'], ['get', 'ko'], 13, ['format', ['get', 'ko'], {}, '\n', {}, ['get', 'ja'], { 'font-scale': 0.8 }]], 'text-font': ['sans-serif'], 'text-size': 13, 'text-variable-anchor': ['top', 'bottom', 'right', 'left'], 'text-radial-offset': 0.7, 'text-justify': 'auto', 'text-max-width': 12 },
      paint: { 'text-color': P.ink, 'text-halo-color': P.halo, 'text-halo-width': 1.6 },
    },
    { id: 'ap-bus-lb', type: 'symbol', source: 'ap-sel', layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'text'], 'text-font': ['sans-serif'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': P.ap, 'text-halo-color': P.halo, 'text-halo-width': 2 } },
    { id: 'ap-hl', type: 'circle', source: 'airports', filter: ['==', ['get', 'k'], -1], paint: { 'circle-radius': 17, 'circle-color': P.st, 'circle-opacity': 0.6, 'circle-stroke-color': P.sel, 'circle-stroke-width': 3.5 } },
    {
      id: 'ap-term', type: 'symbol', source: 'terms', minzoom: AP_DETAIL_ZOOM,
      layout: { 'icon-image': 'ap-full', 'icon-size': 14 / ICON_SHAPE_PX, 'icon-allow-overlap': true, 'text-field': ['get', 'ko'], 'text-font': ['sans-serif'], 'text-size': 14, 'text-optional': true, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1, 'text-justify': 'auto', 'text-max-width': 10 },
      paint: { 'icon-color': P.ap, 'icon-halo-color': P.halo, 'icon-halo-width': 3, 'text-color': P.ap, 'text-halo-color': P.halo, 'text-halo-width': 1.8 },
    },
    // 위에 있는 층이 먼저 자리를 잡는다: 0등급이 맨 위. 터미널 점을 그리는 공항(mt)은 확대 12부터 공항 아이콘을 숨긴다
    airportLayer(P, 'ap-2', ['==', ['get', 't'], 2], 2),
    airportLayer(P, 'ap-1m', ['all', ['==', ['get', 't'], 1], ['==', ['get', 'mt'], 1]], 1, AP_DETAIL_ZOOM),
    airportLayer(P, 'ap-1', ['all', ['==', ['get', 't'], 1], ['!=', ['get', 'mt'], 1]], 1),
    airportLayer(P, 'ap-0m', ['all', ['==', ['get', 't'], 0], ['==', ['get', 'mt'], 1]], 0, AP_DETAIL_ZOOM),
    airportLayer(P, 'ap-0', ['all', ['==', ['get', 't'], 0], ['!=', ['get', 'mt'], 1]], 0),
  );
  layers.push({
    id: 'route-label', type: 'symbol', source: 'route', filter: ['==', ['get', 'k'], 'stop'],
    layout: { 'text-field': ['get', 'name'], 'text-font': ['sans-serif'], 'text-size': 15, 'text-variable-anchor': ['top', 'bottom', 'right', 'left'], 'text-radial-offset': 0.9, 'text-allow-overlap': true },
    paint: { 'text-color': P.ink, 'text-halo-color': P.halo, 'text-halo-width': 2 },
  });
  return {
    version: 8,
    sources: {
      land: { type: 'geojson', data: dataUrl('geo/land.geojson'), attribution: '바탕 윤곽: 出典 地球地図日本' },
      gsi: { type: 'raster', tiles: ['https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png'], tileSize: 256, minzoom: 5, maxzoom: 18, attribution: GSI_ATTR },
      trunk: { type: 'geojson', data: dataUrl('geo/trunk.geojson'), attribution: `노선·역: ${N02_CREDIT}` },
      detail: { type: 'geojson', data: S.detail.fc },
      stations: { type: 'geojson', data: S.stationsFC },
      hlseq: { type: 'geojson', data: EMPTY },
      route: { type: 'geojson', data: S.routeFC || EMPTY },
      me: { type: 'geojson', data: EMPTY },
      airports: { type: 'geojson', data: S.apFC.airports, attribution: '공항 위치: OurAirports (공개 도메인), 공항 교통 안내: 각 공항 공식 안내' },
      terms: { type: 'geojson', data: S.apFC.terms },
      'ap-links': { type: 'geojson', data: S.apFC.links },
      'ap-sel': { type: 'geojson', data: S.apSel || EMPTY },
    },
    layers,
  };
}

// ---------- 시트 ----------
function makeSheet(root) {
  const body = h('div', { class: 'body' });
  const handle = h('button', { class: 'handle', 'aria-label': '시트 크게·작게', onclick: () => el.classList.toggle('tall') });
  const close = h('button', { class: 'x', 'aria-label': '닫기', onclick: () => { closeSheet(); clearSelection(); replace(S.mode === 'route' ? 'route' : 'map', S.mode === 'route' ? S.routeQuery : null); } }, '×');
  const el = h('aside', { class: 'sheet', hidden: true, 'aria-label': '자세히' }, h('div', { class: 'grip' }, handle, close), body);
  root.append(el);
  return { el, body };
}

function openSheet(nodes, { tall = false } = {}) {
  S.sheet.body.replaceChildren(...nodes.flat().filter((n) => n != null && n !== false)); // null을 넣으면 "null" 글자가 찍힌다
  S.sheet.body.scrollTop = 0;
  S.sheet.el.hidden = false;
  S.sheet.el.classList.toggle('tall', tall);
}

function closeSheet() {
  S.sheet.el.hidden = true;
}

const wide = () => matchMedia('(min-width: 980px)').matches;
function viewPadding() {
  if (S.sheet.el.hidden) return { top: 20, bottom: 20, left: 20, right: 20 };
  return wide() ? { top: 50, bottom: 50, left: 430, right: 90 } : { top: 40, bottom: Math.round(innerHeight * 0.5), left: 30, right: 60 };
}

// ---------- 선택 ----------
function clearSelection() {
  if (!S.map) return;
  S.map.setFilter('sel', ['==', ['get', 'i'], -1]);
  for (const src of ['trunk', 'detail']) S.map.setFilter(`${src}-hl`, ['==', ['get', 'l'], -1]);
  S.map.getSource('hlseq')?.setData(EMPTY);
  airportMarks(null);
  dimLines(null);
  S.selected = null;
}

// 고른 공항의 지도 표시: 강조 원과 버스 점선
function airportMarks(k) {
  S.apSel = k == null ? null : busFC(S.data.airports[k]);
  if (!S.map) return;
  S.map.setFilter('ap-hl', ['==', ['get', 'k'], k ?? -1]);
  S.map.getSource('ap-sel')?.setData(S.apSel || EMPTY);
}

function dimLines(l) {
  for (const src of ['trunk', 'detail']) for (const k of ['line', 'sub']) {
    S.map.setPaintProperty(`${src}-${k}`, 'line-opacity', l == null ? 1 : ['case', ['==', ['get', 'l'], l], 1, 0.3]);
  }
}

function stationLines(s) {
  const { lines } = S.data;
  // 계통(서비스)이 있으면 그것을 먼저
  return [...s.lines].sort((a, b) => (lines[b].service - lines[a].service) || (lines[a].cls === 'shinkansen' ? -1 : 0) - (lines[b].cls === 'shinkansen' ? -1 : 0));
}

function gradeChip(s) {
  if (s.grade === 'h' || s.rank <= 2) return null; // 사람이 확인한 이름
  return h('span', { class: `chip${s.grade === 'c' ? ' warn' : ''}`, title: '일본어 읽기에서 자동으로 만든 이름입니다' }, s.grade === 'c' ? '자동 변환 · 불확실' : '자동 변환');
}

export function stationPanel(i) {
  const { stations, lines, search, meta } = S.data;
  const s = stations[i];
  const [kana, ro] = search[i] || [];
  const dark = isDark();
  const walks = (S.graph?.xfers || []).filter(([a, b]) => a === i || b === i).map(([a, b, m]) => [a === i ? b : a, m]);
  const pref = PREF_KO[meta.prefs?.[s.pref]];
  const city = S.cities?.find((c) => c.refs?.includes(s.id));
  return [
    h('div', { class: 'st-name' }, h('h2', {}, s.ko), gradeChip(s)),
    h('p', { class: 'st-sub' }, h('span', { class: 'jp', lang: 'ja' }, [s.ja, kana && kana !== s.ja ? kana : null].filter(Boolean).join(' · ')), ro ? ` · ${ro.replace(/^./, (c) => c.toUpperCase())}` : '', pref ? ` · ${pref}` : ''),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => go('route', { ...S.routeQuery, from: s.id, ft: null, ...(S.routeQuery?.to === s.id ? { to: null, tt: null } : {}) }) }, '여기서 출발'),
      h('button', { class: 'btn', onclick: () => go('route', { ...S.routeQuery, to: s.id, tt: null, ...(S.routeQuery?.from === s.id ? { from: null, ft: null } : {}) }) }, '여기로 도착'),
      h('button', { class: 'btn', onclick: () => addToTrip(s) }, '내 여행에 담기'),
      city ? h('a', { class: 'btn', href: `#/city/${city.id}?s=${s.id}` }, `${city.ko} 쉬운 노선도`) : null,
    ),
    h('div', { class: 'sec' }, '지나는 노선'),
    h('ul', { class: 'list' }, stationLines(s).map((l) => h('li', {}, h('button', { onclick: () => selectLine(l, { fit: true, push: true }) },
      h('span', { class: 'dot', '--c': lineColor(lines[l], dark) }),
      h('span', {}, lines[l].ko),
      h('span', { class: 'm' }, lines[l].opKo || (lines[l].service ? '운행 계통' : ''))))),
    ),
    walks.length ? h('div', { class: 'sec' }, '걸어서 갈아타기') : null,
    walks.length ? h('ul', { class: 'list' }, walks.map(([o, m]) => h('li', {}, h('button', { onclick: () => selectStation(o, { fly: true, push: true }) }, h('span', {}, stations[o].ko), h('span', { class: 'm' }, `${stations[o].lines.slice(0, 2).map((l) => lines[l].ko).join(', ')} · 약 ${Math.round(m / 10) * 10}m`))))) : null,
    h('p', { class: 'note' }, '운임, 엘리베이터 같은 역 안내는 확인한 역에만 나옵니다. 이 역은 아직 확인한 안내가 없습니다.'),
  ];
}

export function linePanel(l) {
  const { stations, lines, meta } = S.data;
  const L = lines[l];
  const dark = isDark();
  const color = lineColor(L, dark);
  return [
    h('div', { class: 'st-name' }, h('span', { class: 'dot', '--c': color, style: { width: '16px', height: '16px' } }), h('h2', {}, L.ko)),
    h('p', { class: 'st-sub' }, h('span', { class: 'jp', lang: 'ja' }, L.ja), L.opKo ? ` · ${L.opKo}` : '', ` · ${CLASSES[L.cls]?.ko || ''}`, L.km ? ` · 약 ${Math.round(L.km)}km` : ''),
    L.service
      ? h('p', { class: 'note' }, '여행자가 흔히 부르는 운행 계통입니다. 여러 정식 노선을 이어 달립니다.')
      : h('p', { class: 'note' }, '정식 노선 이름 기준입니다. 실제 열차는 다른 노선으로 이어 달리기도 합니다.'),
    ...L.seqs.map((seq, n) => [
      L.seqs.length > 1 ? h('div', { class: 'sec' }, `구간 ${n + 1}`) : h('div', { class: 'sec' }, `역 ${seq.length}개`),
      h('ol', { class: 'seq', '--c': color }, seq.map((i) => h('li', {}, h('button', { onclick: () => selectStation(i, { fly: true, push: true }) }, stations[i].ko, h('span', { class: 'm jp', lang: 'ja' }, stations[i].ja))))),
    ]),
    h('p', { class: 'note' }, `자료 기준: ${meta.sources?.[0]?.credit || ''}`),
  ];
}

export function selectStation(i, { fly = false, push = false } = {}) {
  const s = S.data.stations[i];
  if (!s) return;
  clearSelection();
  S.selected = { s: i };
  S.map?.setFilter('sel', ['==', ['get', 'i'], i]);
  openSheet(stationPanel(i));
  if (push) replace(S.mode === 'route' ? 'route' : 'map', S.mode === 'route' ? S.routeQuery : { s: s.id });
  if (fly && S.map) {
    const z = Math.max(S.map.getZoom(), s.rank <= 1 ? 11 : 12.5);
    S.map.easeTo({ center: [s.lng, s.lat], zoom: z, padding: viewPadding(), duration: reduceMotion() ? 0 : 700 });
  }
}

export function selectAirport(k, { fly = false, push = false } = {}) {
  const a = S.data.airports[k];
  if (!a) return;
  clearSelection();
  S.selected = { a: k };
  airportMarks(k);
  const v = airportValue(a);
  const q = S.routeQuery || {};
  openSheet(airportPanel(S.data, a, {
    onStation: (i) => selectStation(i, { fly: true, push: true }),
    onFrom: () => go('route', { ...q, from: v, ft: null, ...(q.to === v ? { to: null, tt: null } : {}) }),
    onTo: () => go('route', { ...q, to: v, tt: null, ...(q.from === v ? { from: null, ft: null } : {}) }),
    onTrip: () => addAirportToTrip(a),
  }));
  if (push) replace(S.mode === 'route' ? 'route' : 'map', S.mode === 'route' ? S.routeQuery : { a: a.id });
  if (fly && S.map) {
    const pts = [[a.lng, a.lat], ...(S.apSel?.features || []).map((f) => f.geometry.coordinates[1])];
    if (pts.length > 1) S.map.fitBounds(bounds(pts), { padding: viewPadding(), maxZoom: 12, duration: reduceMotion() ? 0 : 700 });
    else S.map.easeTo({ center: [a.lng, a.lat], zoom: Math.max(S.map.getZoom(), a.kind === 'none' ? 10 : 11), padding: viewPadding(), duration: reduceMotion() ? 0 : 700 });
  }
}

const bounds = (cs) => cs.reduce((b, c) => [[Math.min(b[0][0], c[0]), Math.min(b[0][1], c[1])], [Math.max(b[1][0], c[0]), Math.max(b[1][1], c[1])]], [[180, 90], [-180, -90]]);

function seqFeatures(l) {
  const { stations, lines } = S.data;
  const L = lines[l];
  return {
    type: 'FeatureCollection',
    features: L.seqs.map((seq) => ({ type: 'Feature', properties: { color: lineColor(L, isDark()) }, geometry: { type: 'LineString', coordinates: seq.map((i) => [stations[i].lng, stations[i].lat]) } })),
  };
}

export function selectLine(l, { fit = false, push = false } = {}) {
  const L = S.data.lines[l];
  if (!L) return;
  clearSelection();
  S.selected = { l };
  if (S.map) {
    if (L.service) S.map.getSource('hlseq').setData(seqFeatures(l));
    else {
      for (const src of ['trunk', 'detail']) S.map.setFilter(`${src}-hl`, ['==', ['get', 'l'], l]);
      dimLines(l);
    }
  }
  openSheet(linePanel(l));
  if (push) replace('map', { l });
  if (fit && S.map) {
    const pts = L.seqs.flat().map((i) => S.data.stations[i]);
    if (pts.length) {
      const b = pts.reduce((a, s) => [[Math.min(a[0][0], s.lng), Math.min(a[0][1], s.lat)], [Math.max(a[1][0], s.lng), Math.max(a[1][1], s.lat)]], [[180, 90], [-180, -90]]);
      S.map.fitBounds(b, { padding: viewPadding(), maxZoom: 13, duration: reduceMotion() ? 0 : 700 });
    }
  }
}

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- 세부 노선 조각 (확대 8 이상) ----------
function tileRange(b) {
  const n = 2 ** 7;
  const x = (lng) => Math.floor(((lng + 180) / 360) * n);
  const y = (lat) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n); };
  return [x(b.getWest()), x(b.getEast()), y(b.getNorth()), y(b.getSouth())];
}

async function loadCells() {
  const map = S.map;
  if (!map || map.getZoom() < DETAIL_ZOOM - 0.6) return;
  const [x0, x1, y0, y1] = tileRange(map.getBounds());
  const want = S.data.meta.cells.filter((c) => {
    const [x, y] = c.split('-').map(Number);
    return x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1 && !S.detail.loaded.has(c);
  });
  if (!want.length) return;
  want.forEach((c) => S.detail.loaded.add(c));
  const got = await Promise.allSettled(want.map((c) => fetchJSON(`geo/z7-${c}.geojson`)));
  got.forEach((g, n) => {
    if (g.status === 'fulfilled') S.detail.fc.features.push(...g.value.features);
    else S.detail.loaded.delete(want[n]);
  });
  map.getSource('detail')?.setData(S.detail.fc);
}

// ---------- 도구 ----------
function makeTools(root) {
  const bgBtn = h('button', { class: 'txt', 'aria-pressed': String(bgOn()), title: '배경 지도 켜기·끄기', onclick: () => {
    const on = !bgOn();
    setPref('bg', on);
    bgBtn.setAttribute('aria-pressed', String(on));
    S.map?.setLayoutProperty('gsi', 'visibility', on ? 'visible' : 'none');
  } }, '배경');
  const legend = h('div', { class: 'legend', hidden: true, role: 'dialog', 'aria-label': '범례' });
  const lgBtn = h('button', { class: 'txt', 'aria-expanded': 'false', title: '범례', onclick: () => {
    legend.hidden = !legend.hidden;
    lgBtn.setAttribute('aria-expanded', String(!legend.hidden));
    if (!legend.hidden) fillLegend(legend);
  } }, '범례');
  const tools = h('div', { class: 'maptools' },
    h('button', { 'aria-label': '확대', onclick: () => S.map?.zoomIn() }, '+'),
    h('button', { 'aria-label': '축소', onclick: () => S.map?.zoomOut() }, '−'),
    h('button', { class: 'txt', title: '일본 전체 보기', onclick: () => S.map?.fitBounds(JAPAN, { padding: 20 }) }, '전국'),
    bgBtn, lgBtn,
    h('button', { class: 'txt', title: '내 위치', 'aria-label': '내 위치 보기', onclick: locate }, '위치'),
  );
  const cityHint = h('div', { class: 'cityhint', hidden: true });
  root.append(tools, legend, cityHint);
  S.cityHint = cityHint;
  S.legend = legend;
  S.bgBtn = bgBtn;
}

function fillLegend(el) {
  const dark = isDark();
  el.replaceChildren(
    h('ul', {}, Object.entries(CLASSES).filter(([k]) => k !== 'agt').map(([k, c]) => h('li', {}, h('span', { class: `sw${c.dash ? ' dash' : ''}`, '--c': dark ? c.dark : c.color, style: { borderTopWidth: `${Math.max(3, c.width * 1.4)}px` } }), k === 'monorail' ? '모노레일·신교통' : c.ko))),
    h('p', {}, '멀리서는 종류별 색, 가까이 확대하면 노선마다 정해진 색으로 보입니다. 지하철은 점선입니다.'),
    S.data.airports?.length ? h('ul', { class: 'ap-legend' },
      h('li', {}, h('span', { class: 'ap-ic full' }, '✈'), '전철 직결'),
      h('li', {}, h('span', { class: 'ap-ic bus' }, '✈'), '버스 연결'),
      h('li', {}, h('span', { class: 'ap-ic none' }, '✈'), '철도 없는 섬')) : null,
    S.data.airports?.length ? h('p', {}, '공항에서 역까지 점선은 실제 도로가 아닙니다.') : null,
  );
}

const bgOn = () => prefs().bg ?? !isDark(); // 결정 4: 기본 켬, 다크 모드에서는 끔

function locate() {
  if (!navigator.geolocation) { toast('이 기기에서는 위치를 쓸 수 없습니다'); return; }
  navigator.geolocation.getCurrentPosition((p) => {
    const c = [p.coords.longitude, p.coords.latitude];
    S.map.getSource('me').setData({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: {} });
    if (c[0] < 122 || c[0] > 154 || c[1] < 20 || c[1] > 46) { toast('지금 위치가 일본 밖입니다'); return; }
    S.map.easeTo({ center: c, zoom: Math.max(S.map.getZoom(), 13) });
  }, () => toast('위치를 가져오지 못했습니다'), { enableHighAccuracy: true, timeout: 10000 });
}

function updateCityHint() {
  if (!S.cities?.length || !S.map) return;
  const z = S.map.getZoom();
  const c = S.map.getCenter();
  const city = z >= 9 && S.cities.find((x) => c.lng >= x.bbox[0] && c.lng <= x.bbox[2] && c.lat >= x.bbox[1] && c.lat <= x.bbox[3]);
  S.cityHint.hidden = !city;
  if (city && S.cityHint.dataset.id !== city.id) {
    S.cityHint.dataset.id = city.id;
    S.cityHint.replaceChildren(h('a', { class: 'btn primary', href: `#/city/${city.id}` }, `${city.ko} 쉬운 노선도 보기`));
  }
}

// ---------- 시작 ----------
async function init(root) {
  if (S) return S.ready;
  S = { root, detail: { fc: { type: 'FeatureCollection', features: [] }, loaded: new Set() }, mode: 'map', routeQuery: {} };
  S.sheet = makeSheet(root);
  S.ready = (async () => {
    S.data = await loadCore();
    S.stationsFC = stationsFC(S.data);
    S.apFC = airportsFC(S.data);
    fetchJSON('graph.json').then((g) => { S.graph = g; }).catch(() => {});
    fetchJSON('cities/index.json').then((c) => { S.cities = c.cities; updateCityHint(); }).catch(() => { S.cities = []; });
    let ml;
    try {
      ml = await import('../vendor/maplibre-gl/maplibre-gl.mjs');
      if (!document.querySelector('link[data-ml]')) document.head.append(h('link', { rel: 'stylesheet', href: new URL('../vendor/maplibre-gl/maplibre-gl.css', import.meta.url).href, 'data-ml': '' }));
    } catch (e) {
      console.error(e);
      return mapFailed(root);
    }
    makeTools(root);
    const saved = local.get('jrmap.view.v1', null);
    let map;
    try {
      map = new ml.Map({
        container: root.querySelector('#map'),
        style: buildStyle(S.data, isDark(), bgOn()),
        bounds: saved ? undefined : JAPAN,
        center: saved?.c, zoom: saved?.z,
        fitBoundsOptions: { padding: 20 },
        maxBounds: MAX_BOUNDS,
        minZoom: 3.5,
        maxZoom: 17,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: false,
        localIdeographFontFamily: 'sans-serif',
      });
    } catch (e) {
      console.error(e);
      return mapFailed(root);
    }
    map.touchZoomRotate.disableRotation();
    map.addControl(new ml.AttributionControl({ compact: true }), wide() ? 'bottom-right' : 'top-left');
    S.map = map;
    // 공항 아이콘은 코드로 그려 넣는다. 스타일을 다시 넣으면 빠지므로 빠질 때마다 다시
    map.on('styleimagemissing', (e) => { try { addAirportIcon(map, e.id); } catch (err) { console.warn('공항 아이콘', err); } });
    map.on('error', (e) => console.warn('지도', e.error?.message || e));
    map.on('moveend', () => {
      const c = map.getCenter();
      local.set('jrmap.view.v1', { c: [+c.lng.toFixed(4), +c.lat.toFixed(4)], z: +map.getZoom().toFixed(2) });
      loadCells();
      updateCityHint();
    });
    map.on('click', onClick);
    map.on('mousemove', (e) => {
      const f = map.queryRenderedFeatures(box(e.point, 8), { layers: clickLayers() });
      map.getCanvas().style.cursor = f.length ? 'pointer' : '';
    });
    onThemeChange(restyle);
    await new Promise((r) => (map.loaded() ? r() : map.once('load', r)));
    loadCells();
  })();
  return S.ready;
}

function restyle() {
  if (S?.legend && !S.legend.hidden) fillLegend(S.legend);
  S?.bgBtn?.setAttribute('aria-pressed', String(bgOn()));
  if (!S?.map) return;
  const sel = S.selected;
  // 그려 둔 경로의 노선색도 새 모드에 맞춘다
  if (S.routeFC) for (const f of S.routeFC.features) if (f.properties.k === 'ride') f.properties.color = lineColor(S.data.lines[f.properties.line], isDark());
  S.map.setStyle(buildStyle(S.data, isDark(), bgOn()));
  S.map.once('styledata', () => {
    if (sel?.s != null) S.map.setFilter('sel', ['==', ['get', 'i'], sel.s]);
    if (sel?.l != null) selectLine(sel.l);
    if (sel?.a != null) airportMarks(sel.a);
  });
}

function mapFailed(root) {
  S.map = null;
  root.querySelector('#map').replaceChildren(h('div', { class: 'mapfail' }, h('div', {},
    h('p', {}, '이 기기에서는 지도를 그릴 수 없습니다 (WebGL을 쓸 수 없음).'),
    h('p', {}, '위쪽 찾기와 경로 찾기는 그대로 쓸 수 있습니다. 역과 노선은 목록으로 보여 드립니다.'))));
}

const box = (p, r) => [[p.x - r, p.y - r], [p.x + r, p.y + r]];
const clickLayers = () => [...AP_LAYERS, 'st-0', 'st-1', 'st-2', 'st-3', 'st-4', 'trunk-line', 'trunk-sub', 'detail-line', 'detail-sub', 'route-stop'].filter((id) => S.map.getLayer(id));
const nearest = (fs, e, get) => fs.map((f) => { const p = S.map.project(f.geometry.coordinates); return [Math.hypot(p.x - e.point.x, p.y - e.point.y), get(f)]; }).sort((a, b) => a[0] - b[0])[0][1];

function onClick(e) {
  const map = S.map;
  // 공항을 먼저 (12px 상자)
  const ap = map.queryRenderedFeatures(box(e.point, 12), { layers: AP_LAYERS.filter((id) => map.getLayer(id)) });
  if (ap.length) { selectAirport(nearest(ap, e, (f) => f.properties.k), { push: true }); return; }
  const st = map.queryRenderedFeatures(box(e.point, 10), { layers: ['st-0', 'st-1', 'st-2', 'st-3', 'st-4'].filter((id) => map.getLayer(id)) });
  if (st.length) {
    // 누른 곳에서 가장 가까운 역
    const best = st.map((f) => { const p = map.project(f.geometry.coordinates); return [Math.hypot(p.x - e.point.x, p.y - e.point.y), f.properties.i]; }).sort((a, b) => a[0] - b[0])[0][1];
    selectStation(best, { push: true });
    return;
  }
  const ln = map.queryRenderedFeatures(box(e.point, 6), { layers: ['trunk-line', 'trunk-sub', 'detail-line', 'detail-sub'].filter((id) => map.getLayer(id)) });
  if (ln.length) { selectLine(ln[0].properties.l, { push: true }); return; }
  if (S.mode === 'route') return; // 경로 화면에서는 빈 곳을 눌러도 결과를 닫지 않음
  closeSheet();
  clearSelection();
  replace('map');
}

function addAirportToTrip(a) {
  import('./trip.js').then((m) => m.addAirport(a)).then((ok) => toast(ok ? `${a.ko}을 내 여행에 담았습니다` : '이미 담긴 공항입니다')).catch(() => toast('내 여행에 담지 못했습니다'));
}

function addToTrip(s) {
  import('./trip.js').then((m) => m.addStation(s)).then((ok) => ok && toast(`${s.ko}역을 내 여행에 담았습니다`)).catch(() => toast('내 여행에 담지 못했습니다'));
}

// ---------- 라우터에서 부르는 곳 ----------
export async function showMap(root, { s, l, a } = {}) {
  await init(root);
  S.mode = 'map';
  S.routeFC = null;
  S.map?.getSource('route')?.setData(EMPTY);
  if (a && S.data.apById?.has(a)) selectAirport(S.data.apById.get(a).i, { fly: true });
  else if (s && S.data.byId.has(s)) selectStation(S.data.byId.get(s).i, { fly: true });
  else if (l != null && S.data.lines[+l]) selectLine(+l, { fit: true });
  else { closeSheet(); clearSelection(); }
}

export async function showRoute(root, params) {
  await init(root);
  S.mode = 'route';
  S.routeQuery = { from: params.from, to: params.to, ft: params.ft || null, tt: params.tt || null, ns: params.ns ? '1' : null };
  clearSelection();
  const { renderRoute } = await import('./route.js');
  let first = null;
  let opened = false;
  const nodes = await renderRoute(S.data, params, { draw: (r) => { if (opened) drawRoute(r); else first = r; } });
  openSheet(nodes, { tall: !params.from || !params.to });
  opened = true;
  drawRoute(first);
}

export function drawRoute(result) {
  const { stations, lines } = S.data;
  const feats = [];
  if (result) {
    const dark = isDark();
    const pt = (i) => [stations[i].lng, stations[i].lat];
    for (const leg of result.legs) {
      if (leg.type === 'ride') feats.push({ type: 'Feature', properties: { k: 'ride', line: leg.line, color: lineColor(lines[leg.line], dark) }, geometry: { type: 'LineString', coordinates: leg.stations.map(pt) } });
      else feats.push({ type: 'Feature', properties: { k: 'walk' }, geometry: { type: 'LineString', coordinates: [pt(leg.from), pt(leg.to)] } });
    }
    const stops = new Set();
    result.legs.forEach((leg) => { const a = leg.type === 'ride' ? leg.stations[0] : leg.from; const b = leg.type === 'ride' ? leg.stations.at(-1) : leg.to; stops.add(a).add(b); });
    // 공항 구간: 걸어서는 걷기 점선, 셔틀·버스·택시는 긴 점선. 터미널 점도 찍는다
    for (const seg of [result.pre, result.post]) {
      if (!seg) continue;
      stops.add(seg.st);
      const p = termPos(seg.ap, seg.term);
      if (!p) continue;
      const multi = seg.ap.terms.length > 1;
      feats.push({ type: 'Feature', properties: { k: 'stop', name: `✈ ${seg.ap.ko}${multi ? ` ${seg.term.ko}` : ''}`, title: segText(seg) }, geometry: { type: 'Point', coordinates: p } });
      if (seg.mode !== 'rail') feats.push({ type: 'Feature', properties: { k: seg.mode === 'walk' ? 'walk' : 'road' }, geometry: { type: 'LineString', coordinates: [p, pt(seg.st)] } });
    }
    for (const i of stops) feats.push({ type: 'Feature', properties: { k: 'stop', name: stations[i].ko }, geometry: { type: 'Point', coordinates: pt(i) } });
  }
  S.routeFC = { type: 'FeatureCollection', features: feats };
  if (!S.map) return;
  S.map.getSource('route')?.setData(S.routeFC);
  if (feats.length) {
    const cs = feats.flatMap((f) => (f.geometry.type === 'Point' ? [f.geometry.coordinates] : f.geometry.coordinates));
    S.map.fitBounds(bounds(cs), { padding: viewPadding(), maxZoom: 13, duration: reduceMotion() ? 0 : 700 });
  }
}
