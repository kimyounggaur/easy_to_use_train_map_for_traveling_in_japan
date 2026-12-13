// 검색 정규화: 한국어 표기 흔들림, 일본어, 로마자
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normKo, normJa, normRo, buildIndex, searchIndex } from '../app/js/core/names.js';

test('한국어 표기 흔들림을 같게 본다', () => {
  assert.equal(normKo('츠키지'), normKo('쓰키지'));
  assert.equal(normKo('신쥬쿠'), normKo('신주쿠'));
  assert.equal(normKo('토쿄역'), normKo('도쿄'));
  assert.equal(normKo('오오사카'), normKo('오사카'));
  assert.equal(normKo('시부야 역'), normKo('시부야'));
});
test('일본어: 가타카나, 駅, 전각', () => {
  assert.equal(normJa('シンジュク'), normJa('しんじゅく'));
  assert.equal(normJa('新宿駅'), normJa('新宿'));
});
test('로마자: 장음, sh/shi', () => {
  assert.equal(normRo('Tōkyō'), normRo('tokyo'));
  assert.equal(normRo('Shinjuku'), normRo('sinjuku'));
  assert.equal(normRo('Ōsaka eki'), normRo('osaka'));
});

const D = (f) => JSON.parse(readFileSync(new URL('../app/data/' + f, import.meta.url), 'utf8'));
const dec = ({ cols, rows }) => rows.map((r, i) => Object.assign(Object.fromEntries(cols.map((c, j) => [c, r[j]])), { i }));
const stations = dec(D('stations.json'));
const lines = dec(D('lines.json'));
const search = D('search.json').rows;
const idx = buildIndex({ stations, lines, search });

for (const [q, ja] of [['신주쿠', '新宿'], ['쓰키지', '築地'], ['츠키지', '築地'], ['kyoto', '京都'], ['しぶや', '渋谷'], ['新大阪', '新大阪'], ['하카타', '博多']]) {
  test(`"${q}" 검색 첫 결과는 ${ja}`, () => {
    const r = searchIndex(idx, q).filter((it) => it.t === 's');
    assert.ok(r.length, '결과 없음');
    assert.equal(stations[r[0].i].ja, ja);
  });
}

// 공항 검색 (공항 설계 10-2의 12)
import { withAirports } from '../app/js/core/store.js';
const apData = withAirports({ stations, lines, search, byId: new Map(stations.map((s) => [s.id, s])) }, D('airports.json'));
const apIdx = buildIndex(apData);
const first = (q) => searchIndex(apIdx, q)[0];
for (const [q, ko] of [['하네다', '하네다공항'], ['HND', '하네다공항'], ['hnd', '하네다공항'], ['羽田', '하네다공항'], ['이타미', '이타미공항'], ['오사카 국제공항', '이타미공항'], ['후쿠오카공항', '후쿠오카공항'], ['FUK', '후쿠오카공항']]) {
  test(`"${q}" 검색 첫 결과는 공항 ${ko}`, () => {
    const it = first(q);
    assert.equal(it.t, 'a');
    assert.equal(apData.airports[it.i].ko, ko);
  });
}
test('"공항"으로 찾으면 큰 공항이 먼저, 공항은 5개까지', () => {
  const r = searchIndex(apIdx, '공항');
  const aps = r.filter((it) => it.t === 'a');
  assert.equal(aps.length, 5);
  for (const it of aps) assert.equal(apData.airports[it.i].tier, 0);
  assert.equal(r[0].t, 'a');
});
test('"고쿠코엔"은 역이 먼저 나온다', () => {
  const it = first('고쿠코엔');
  assert.equal(it.t, 's');
  assert.equal(stations[it.i].ja, '航空公園');
});
test('공항이 없는 자료로도 검색 색인이 만들어진다', () => {
  assert.ok(buildIndex({ stations, lines, search }).every((it) => it.t !== 'a'));
});
