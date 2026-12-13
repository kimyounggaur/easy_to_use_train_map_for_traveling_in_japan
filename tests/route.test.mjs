// 실제 자료로 경로 찾기를 시험한다. 시간표가 없으므로 "말이 되는 길인지"만 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGraph, findRoutes } from '../app/js/core/graph.js';

const D = (f) => JSON.parse(readFileSync(new URL('../app/data/' + f, import.meta.url), 'utf8'));
const dec = ({ cols, rows }) => rows.map((r, i) => Object.assign(Object.fromEntries(cols.map((c, j) => [c, r[j]])), { i }));
const stations = dec(D('stations.json'));
const lines = dec(D('lines.json'));
const G = buildGraph(D('graph.json'), lines, stations);

// 같은 이름 역이 여럿이면 [위도, 경도]에 가장 가까운 역
function st(ja, near) {
  const c = stations.filter((s) => s.ja === ja);
  assert.ok(c.length, `역 없음: ${ja}`);
  if (!near) { assert.equal(c.length, 1, `같은 이름 역이 여럿: ${ja}`); return c[0].i; }
  c.sort((a, b) => ((a.lat - near[0]) ** 2 + (a.lng - near[1]) ** 2) - ((b.lat - near[0]) ** 2 + (b.lng - near[1]) ** 2));
  return c[0].i;
}
const TOKYO = [35.68, 139.76], OSAKA = [34.70, 135.50], KYOTO = [35.0, 135.76], NAGOYA = [35.17, 136.9];
const lineNames = (r) => r.legs.filter((l) => l.type === 'ride').map((l) => lines[l.line].ja);

// [출발, 출발 근처, 도착, 도착 근처, 가장 덜 갈아타는 길의 갈아타기 최대, 거리 범위 km, 꼭 지나야 할 노선(하나라도)]
const CASES = [
  ['東京', TOKYO, '新大阪', OSAKA, 0, [500, 580], ['東海道新幹線']],
  ['新大阪', OSAKA, '鹿児島中央', null, 0, [800, 950], ['九州新幹線']],
  ['東京', TOKYO, '金沢', null, 0, [420, 500], ['北陸新幹線']],
  ['東京', TOKYO, '新潟', null, 0, [280, 340], ['上越新幹線']],
  ['東京', TOKYO, '新函館北斗', null, 0, [820, 900], ['北海道新幹線']],
  ['札幌', null, '博多', null, 6, [1900, 2600], ['東海道新幹線']],
  ['仙台', null, '盛岡', null, 0, [150, 200], ['東北新幹線']],
  ['熊本', null, '鹿児島中央', null, 0, [150, 200], ['九州新幹線']],
  ['博多', null, '長崎', [32.75, 129.87], 1, [120, 170], ['長崎線', '西九州新幹線']],
  ['広島', null, '宮島口', null, 0, [15, 30], ['山陽線']],
  ['岡山', null, '高松', [34.35, 134.05], 0, [60, 85], ['本四備讃線']],
  ['高松', [34.35, 134.05], '松山', [33.84, 132.75], 0, [180, 210], ['予讃線']],
  ['金沢', null, '富山', null, 0, [55, 70], ['北陸新幹線', 'IRいしかわ鉄道線']],
  ['新宿', null, '渋谷', null, 0, [3, 6], ['山手線']],
  ['上野', null, '成田空港', null, 0, [55, 80], ['本線', '成田空港線']],
  ['新宿', null, '成田空港', null, 2, [60, 90], null],
  ['品川', null, '羽田空港第3ターミナル', null, 0, [8, 16], ['空港線']],
  ['東京', TOKYO, '舞浜', null, 0, [10, 16], ['京葉線']],
  ['新宿', null, '箱根湯本', null, 0, [80, 95], ['小田原線']],
  ['横浜', null, '鎌倉', null, 1, [20, 30], null],
  ['東京', TOKYO, '日光', null, 2, [120, 170], null],
  ['大阪', OSAKA, '京都', KYOTO, 0, [35, 50], ['東海道線']],
  ['京都', KYOTO, '関西空港', null, 1, [85, 110], ['関西空港線', '空港線']],
  ['三ノ宮', null, '関西空港', null, 2, [60, 100], null],
  ['名古屋', NAGOYA, '中部国際空港', null, 1, [30, 50], ['空港線']],
  ['長野', null, '松本', null, 0, [55, 75], null],
  ['福岡空港', null, '博多', null, 0, [2, 5], ['1号線(空港線)']],
  ['那覇空港', null, '首里', null, 0, [10, 16], null],
  // 쉬운 노선도 5도시 (나고야·요코하마·고베·히로시마)
  ['名古屋', NAGOYA, '金城ふ頭', null, 0, [12, 18], ['西名古屋港線']],
  ['新横浜', null, '関内', null, 0, [8, 12], ['3号線']],
  ['三ノ宮', null, '神戸空港', null, 0, [6, 11], ['ポートアイランド線']],
  ['広島駅', null, '原爆ドーム前', null, 0, [1.5, 4], ['本線']],
  // 노면전차는 노선 이름이 바뀌어도 갈아타지 않는다 (through.csv)
  ['広島駅', null, '広島港（宇品）', null, 0, [4, 8], null],
  ['横川駅', null, '江波', null, 0, [3, 6], ['江波線']],
  ['仙台', null, '山形', null, 1, [55, 120], null],
  ['札幌', null, '函館', null, 1, [250, 330], null],
];

for (const [a, an, b, bn, maxXfer, [kmLo, kmHi], must] of CASES) {
  test(`${a} → ${b}`, () => {
    const rs = findRoutes(G, st(a, an), st(b, bn));
    assert.ok(rs.length >= 1, '길이 없음');
    const fewest = Math.min(...rs.map((r) => r.transfers));
    assert.ok(fewest <= maxXfer, `갈아타기 ${fewest}번 (최대 ${maxXfer})`);
    for (const r of rs) {
      assert.ok(r.km >= kmLo && r.km <= kmHi, `거리 ${r.km}km (${kmLo}~${kmHi})`);
      // 걷기가 두 번 이어지지 않는다
      r.legs.forEach((l, i) => assert.ok(!(l.type === 'walk' && r.legs[i + 1]?.type === 'walk'), '걷기 두 번 연속'));
    }
    if (must) assert.ok(rs.some((r) => lineNames(r).some((n) => must.includes(n))), `${must.join('/')} 를 지나지 않음: ` + rs.map((r) => lineNames(r).join('>')).join(' | '));
  });
}

test('바다 건너는 길은 없다고 말한다 (나하공항 → 도쿄)', () => {
  assert.equal(findRoutes(G, st('那覇空港'), st('東京', TOKYO)).length, 0);
});

test('신칸센 빼고 찾기', () => {
  const rs = findRoutes(G, st('東京', TOKYO), st('新大阪', OSAKA), { noShinkansen: true });
  assert.ok(rs.length >= 1);
  for (const r of rs) assert.ok(r.legs.every((l) => l.type !== 'ride' || lines[l.line].cls !== 'shinkansen'));
});

test('같은 이름 큰 역은 하나만 크게 보인다', () => {
  const nag = stations.filter((s) => s.ja === '長崎');
  assert.equal(nag.filter((s) => s.rank === 0).length, 1);
  assert.ok(nag.find((s) => s.rank === 0).lat < 33);
});

test('계산이 빠르다 (가장 먼 길도 2초 안)', () => {
  const t = performance.now();
  findRoutes(G, st('札幌'), st('鹿児島中央'));
  assert.ok(performance.now() - t < 2000);
});
