import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beyondSpot, beyondText, textWidth } from '../app/js/core/citymap.js';

const read = p => JSON.parse(readFileSync(new URL('../app/data/' + p, import.meta.url)));
const index = read('cities/index.json');
const stations = read('stations.json');
const ids = new Set(stations.rows.map(r => r[0]));

test('도시 목록에 다섯 도시가 있다', () => {
  const list = index.cities.map(c => c.id);
  for (const id of ['tokyo', 'osaka', 'fukuoka', 'kyoto', 'sapporo']) assert.ok(list.includes(id), id);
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
  test(`${id}: 같은 한국어 이름의 역이 한 그림에 두 번 나오지 않는다`, () => {
    // 일본어 이름이 같아도 떨어진 두 역(교토 嵐山)은 한국어 이름을 달리 붙인다
    const seen = new Set();
    for (const s of Object.values(city.stations)) { assert.ok(!seen.has(s.ko), `${s.ja} ${s.ko}`); seen.add(s.ko); }
  });
  test(`${id}: 방면 안내 글은 그림 안에 들어온다`, () => {
    const [, , W, H] = city.viewBox;
    for (const b of city.beyond || []) {
      const [x, y] = beyondSpot(city, b);
      assert.ok(x >= 0 && x + textWidth(beyondText(b)) <= W, `${b.text} x=${x}`);
      assert.ok(y >= 11 && y <= H, `${b.text} y=${y}`);
    }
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

test('후쿠오카: 공항선이 하카타·덴진을 지나 후쿠오카공항에 닿고, 공항 역에 비행기가 붙는다', () => {
  const f = read('cities/fukuoka.json');
  assert.deepEqual(f.lines.map((l) => l.ja), ['1号線(空港線)', '2号線(箱崎線)', '3号線(七隈線)', '天神大牟田線', '鹿児島線']);
  const kuko = f.lines[0];
  const names = new Set(kuko.paths.flat().map((k) => f.stations[k].ja));
  for (const n of ['福岡空港', '博多', '天神', '姪浜']) assert.ok(names.has(n), n);
  const ap = f.airports.find((a) => a.a === 'RJFF');
  assert.deepEqual(ap.st.map((k) => f.stations[k].ja), ['福岡空港']);
  // 七隈線은 하카타까지 이어진다 (2023년 연장)
  const nanakuma = new Set(f.lines[2].paths.flat().map((k) => f.stations[k].ja));
  for (const n of ['博多', '天神南', '橋本']) assert.ok(nanakuma.has(n), n);
});

test('교토: 란덴 嵐山와 한큐 嵐山는 떨어진 두 역이다', () => {
  const k = read('cities/kyoto.json');
  const arashi = Object.values(k.stations).filter((s) => s.ja === '嵐山');
  assert.equal(arashi.length, 2);
  assert.deepEqual(arashi.map((s) => s.ko).sort(), ['아라시야마 (란덴)', '아라시야마 (한큐)']);
  assert.notDeepEqual(arashi[0].ref, arashi[1].ref);
  assert.deepEqual(k.beyond.filter((b) => b.a).map((b) => [b.at, b.a]), [['京都', 'RJBB']]);
  for (const ja of ['京都', '祇園四条', '伏見稲荷', '嵯峨嵐山', '出町柳', '北野白梅町']) assert.ok(Object.values(k.stations).some((s) => s.ja === ja), ja);
});

test('삿포로: 노면전차는 24역 순환이고, 신치토세·오카다마 방면 안내가 있다', () => {
  const s = read('cities/sapporo.json');
  const tram = s.lines.find((l) => l.ja.startsWith('札幌市電'));
  assert.ok(tram && tram.loop);
  const names = new Set(tram.paths.flat().map((k) => s.stations[k].ja));
  assert.equal(names.size, 24);
  for (const n of ['すすきの', '西4丁目', 'ロープウェイ入口', '狸小路']) assert.ok(names.has(n), n);
  assert.deepEqual(s.beyond.filter((b) => b.a).map((b) => [b.at, b.a]), [['新札幌', 'RJCC'], ['栄町', 'RJCO']]);
  // JR 삿포로와 지하철 さっぽろ는 따로 그리고 이름으로 구별한다
  const jr = Object.values(s.stations).find((x) => x.ja === '札幌');
  const sub = Object.values(s.stations).find((x) => x.ja === 'さっぽろ');
  assert.equal(jr.ko, '삿포로 (JR)');
  assert.equal(sub.ko, '삿포로');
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
