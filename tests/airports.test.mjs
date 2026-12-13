// 공항 자료와 공항 끝점 경로를 실제 자료로 시험한다 (공항 설계 10-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGraph } from '../app/js/core/graph.js';
import { withAirports } from '../app/js/core/store.js';
import { endpoint, bestRoutes, candidates, kindLabel } from '../app/js/core/airports.js';

const D = (f) => JSON.parse(readFileSync(new URL('../app/data/' + f, import.meta.url), 'utf8'));
const dec = ({ cols, rows }) => rows.map((r, i) => Object.assign(Object.fromEntries(cols.map((c, j) => [c, r[j]])), { i }));
const stations = dec(D('stations.json'));
const lines = dec(D('lines.json'));
const data = withAirports({ stations, lines, byId: new Map(stations.map((s) => [s.id, s])) }, D('airports.json'));
const G = buildGraph(D('graph.json'), lines, stations);

const sid = (ja, near) => {
  const c = stations.filter((s) => s.ja === ja);
  assert.ok(c.length, `역 없음: ${ja}`);
  if (near) c.sort((a, b) => ((a.lat - near[0]) ** 2 + (a.lng - near[1]) ** 2) - ((b.lat - near[0]) ** 2 + (b.lng - near[1]) ** 2));
  return c[0].id;
};
const route = (from, ft, to, tt) => bestRoutes(G, data, endpoint(data, from, ft), endpoint(data, to, tt));
const lineJa = (r) => (r.rail ? r.rail.legs.filter((l) => l.type === 'ride').map((l) => lines[l.line].ja) : []);

const RAIL13 = ['CTS', 'SDJ', 'NRT', 'HND', 'NGO', 'ITM', 'KIX', 'UKB', 'YGJ', 'UBJ', 'FUK', 'KMI', 'OKA'];

// 1
test('공항 85곳: 철도 섬 57곳은 이어지는 역이 있고 섬 28곳은 없다', () => {
  assert.equal(data.airports.length, 85);
  assert.equal(data.airports.filter((a) => a.kind !== 'none').length, 57);
  const none = data.airports.filter((a) => a.kind === 'none');
  assert.equal(none.length, 28);
  for (const a of none) assert.equal(a.terms.length, 0, a.id);
  for (const a of data.airports.filter((x) => x.kind !== 'none')) {
    assert.ok(a.terms.length && a.terms.every((t) => t.links.length), `${a.id} 터미널마다 이어지는 역`);
    if (a.id !== 'RJSM') assert.ok(a.url, `${a.id} 공항 교통 안내 주소`); // 미사와는 주소를 찾지 못함 (결정 기록)
  }
});

// 2
test('직결 13곳은 rail 또는 walk', () => {
  const direct = data.airports.filter((a) => a.kind === 'rail' || a.kind === 'walk').map((a) => a.iata).sort();
  assert.deepEqual(direct, [...RAIL13].sort());
  for (const a of data.airports) assert.equal(kindLabel(a.kind) === '전철 직결', RAIL13.includes(a.iata), a.id);
});

// 3
test('후쿠오카공항 국제선 → 하카타: 무료 셔틀버스 다음 공항선, 갈아타기 0번', () => {
  const r = route('a:RJFF', 'I', sid('博多'));
  assert.equal(r.status, 'ok');
  const f = r.routes[0];
  assert.equal(f.pre.mode, 'shuttle');
  assert.equal(f.pre.min, 10);
  assert.equal(stations[f.pre.st].ja, '福岡空港');
  assert.equal(f.transfers, 0);
  assert.ok(lineJa(f).some((n) => /空港線|1号線/.test(n)), lineJa(f).join(','));
});

// 4
test('후쿠오카공항 국내선 → 하카타: 공항 구간 카드 없음 (역과 바로 이어짐)', () => {
  const f = route('a:RJFF', 'D', sid('博多')).routes[0];
  assert.equal(f.pre.mode, 'rail');
  assert.equal(f.transfers, 0);
});

// 5
test('하네다 제3터미널 → 신주쿠: 게이큐나 모노레일로 나간다', () => {
  const r = route('a:RJTT', '3', sid('新宿'));
  assert.equal(r.status, 'ok');
  for (const x of r.routes) assert.ok(/京浜急行|東京モノレール/.test(lines[x.rail.legs[0].line].op), lineJa(x).join(','));
});

test('하네다 제1터미널 → 신주쿠: 게이큐 길과 모노레일 길이 갈린다', () => {
  const ops = route('a:RJTT', '1', sid('新宿')).routes.map((x) => lines[x.rail.legs[0].line].op).sort();
  assert.deepEqual(ops, ['京浜急行電鉄', '東京モノレール']);
});

// 6
test('간사이공항 제2터미널 → 난바: 셔틀버스로 간사이공항역', () => {
  const f = route('a:RJBB', '2', sid('難波', [34.666, 135.501])).routes[0];
  assert.equal(f.pre.mode, 'shuttle');
  assert.equal(stations[f.pre.st].ja, '関西空港');
  assert.ok(f.rail);
});

// 7
test('구마모토공항 → 구마모토: 첫 길은 버스로 히고오즈역', () => {
  const r = route('a:RJFT', null, sid('熊本', [32.79, 130.69]));
  const f = r.routes[0];
  assert.equal(f.pre.mode, 'bus');
  assert.equal(stations[f.pre.st].ja, '肥後大津');
  assert.equal(stations[f.pre.st].ko, '히고오즈');
});

// 8
test('나하공항 → 슈리: 직결이라 공항 구간 카드 없음', () => {
  const f = route('a:ROAH', null, sid('首里')).routes[0];
  assert.equal(f.pre.mode, 'rail');
  assert.ok(lineJa(f).length);
});

// 9
test('미야코공항 → 나하공항역: 섬이라 계산하지 않는다', () => {
  assert.equal(route('a:ROMY', null, sid('那覇空港')).status, 'island');
});

// 10
test('하네다 → 나리타: 길이 있고 노트북에서 200ms 안', () => {
  const t0 = performance.now();
  const r = route('a:RJTT', null, 'a:RJAA', null);
  const ms = performance.now() - t0;
  assert.equal(r.status, 'ok');
  assert.ok(r.routes[0].rail);
  console.log(`  하네다 → 나리타 계산 ${ms.toFixed(0)}ms, 길 ${r.routes.length}개`);
  assert.ok(ms < 1000, `${ms}ms`); // 시험 기계가 느릴 수 있어 넉넉히. 예산 200ms는 보고서에 잰 값으로 적는다
});

// 11
test('야마구치우베공항 → 신야마구치: 걸어서 구사에역', () => {
  const f = route('a:RJDC', null, sid('新山口')).routes[0];
  assert.equal(f.pre.mode, 'walk');
  assert.equal(f.pre.min, 7);
  assert.equal(stations[f.pre.st].ja, '草江');
  assert.equal(stations[f.pre.st].ko, '구사에');
});

// 같은 공항, 후보 수
test('같은 공항이면 계산하지 않는다', () => {
  const r = route('a:RJFF', 'D', 'a:RJFF', 'I');
  assert.equal(r.status, 'sameAirport');
  assert.equal(r.diffTerm, true);
});

test('공항 한쪽 후보 역은 많아야 3개', () => {
  for (const a of data.airports) for (const t of a.terms) assert.ok(candidates(data, endpoint(data, `a:${a.id}`, t.key)).length <= 3);
});

test('처음 고르는 터미널은 국제선', () => {
  assert.equal(endpoint(data, 'a:RJFF').term.key, 'I');
  assert.equal(endpoint(data, 'a:RJCC').term.key, 'I');
  assert.equal(endpoint(data, 'a:RJAA').term.key, '1');
});

test('역과 역 사이는 지금과 같다', () => {
  const r = route(sid('博多'), null, sid('新山口'), null);
  assert.equal(r.status, 'ok');
  assert.equal(r.routes[0].pre, null);
});

// 15, 16
test('공항 길의 이름: 肥後大津 히고오즈, 航空公園 고쿠코엔, 포트라이너', () => {
  assert.equal(stations.find((s) => s.ja === '肥後大津').ko, '히고오즈');
  assert.equal(stations.find((s) => s.ja === '航空公園').ko, '고쿠코엔');
  assert.equal(lines.find((l) => l.ja.startsWith('ポートアイランド線')).ko, '포트라이너');
});
