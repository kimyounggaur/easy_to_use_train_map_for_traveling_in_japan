import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => JSON.parse(readFileSync(new URL('../app/data/' + p, import.meta.url)));
const index = read('cities/index.json');
const stations = read('stations.json');
const ids = new Set(stations.rows.map(r => r[0]));

test('도시 목록에 도쿄와 오사카가 있다', () => {
  const list = index.cities.map(c => c.id);
  assert.ok(list.includes('tokyo'));
  assert.ok(list.includes('osaka'));
});

for (const { id } of index.cities) {
  const city = read(`cities/${id}.json`);
  test(`${id}: 모든 경로의 역이 그림에 있고, 모든 역이 전국 자료와 이어진다`, () => {
    for (const l of city.lines) for (const p of l.paths) for (const k of p) assert.ok(city.stations[k], `${l.ja} ${k}`);
    for (const [k, s] of Object.entries(city.stations)) {
      assert.ok(s.ref.length > 0, k);
      for (const r of s.ref) assert.ok(ids.has(r), `${k} → ${r}`);
      assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y), k);
    }
  });
  test(`${id}: 같은 일본어 이름의 역이 한 그림에 두 번 나오지 않는다`, () => {
    const seen = new Set();
    for (const s of Object.values(city.stations)) { assert.ok(!seen.has(s.ja), s.ja); seen.add(s.ja); }
  });
  test(`${id}: 역 점끼리 너무 붙지 않는다`, () => {
    const pts = Object.values(city.stations);
    let close = 0;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++)
      if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < 12) close++;
    assert.ok(close <= 2, `가까운 쌍 ${close}`);
  });
}

test('도쿄: 야마노테선은 30역 순환이다', () => {
  const t = read('cities/tokyo.json');
  const y = t.lines.find(l => l.ja.startsWith('山手線'));
  assert.ok(y && y.loop);
  const names = new Set(y.paths.flat().map(k => t.stations[k].ja));
  assert.equal(names.size, 30);
  for (const n of ['東京', '新宿', '渋谷', '池袋', '上野', '品川', '高輪ゲートウェイ']) assert.ok(names.has(n), n);
});

test('오사카: 오사카 순환선은 순환이고 오사카·덴노지를 지난다', () => {
  const o = read('cities/osaka.json');
  const k = o.lines.find(l => l.ja.startsWith('大阪環状線'));
  assert.ok(k && k.loop);
  const names = new Set(k.paths.flat().map(x => o.stations[x].ja));
  for (const n of ['大阪', '天王寺', '京橋', '鶴橋']) assert.ok(names.has(n), n);
});

// 공항 (공항 설계 7-5)
const apIds = new Set(read('airports.json').rows.map((r) => r[0]));
test('도쿄: 하네다 공항 역 4곳에 비행기, 나리타 방면 화살표 2개', () => {
  const t = read('cities/tokyo.json');
  const hnd = t.airports.find((a) => a.a === 'RJTT');
  assert.equal(hnd.st.length, 4);
  for (const k of hnd.st) assert.match(t.stations[k].ja, /^羽田空港/);
  assert.equal(t.beyond.filter((b) => b.a === 'RJAA').length, 2);
});
test('오사카: 간사이 방면 화살표와 이타미 꼬리표', () => {
  const o = read('cities/osaka.json');
  assert.deepEqual(o.beyond.filter((b) => b.a).map((b) => [b.at, b.a]), [['天王寺', 'RJBB']]);
  assert.deepEqual(o.edges.map((e) => [e.a, e.side]), [['RJOO', 'nw']]);
});
for (const { id } of index.cities) {
  test(`${id}: 그림의 공항은 모두 공항 자료에 있다`, () => {
    const c = read(`cities/${id}.json`);
    for (const a of [...(c.airports || []), ...(c.edges || []), ...c.beyond.filter((b) => b.a)]) assert.ok(apIds.has(a.a), a.a);
  });
}
