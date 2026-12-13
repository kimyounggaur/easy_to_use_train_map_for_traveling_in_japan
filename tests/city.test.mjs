import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beyondSpot, beyondText, textWidth } from '../app/js/core/citymap.js';

const read = p => JSON.parse(readFileSync(new URL('../app/data/' + p, import.meta.url)));
const index = read('cities/index.json');
const stations = read('stations.json');
const ids = new Set(stations.rows.map(r => r[0]));

test('도시 목록에 열 도시가 있다', () => {
  const list = index.cities.map(c => c.id);
  for (const id of ['tokyo', 'osaka', 'fukuoka', 'kyoto', 'sapporo', 'nagoya', 'yokohama', 'kobe', 'hiroshima', 'naha']) assert.ok(list.includes(id), id);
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

const jaOf = (c, l) => new Set(l.paths.flat().map((k) => c.stations[k].ja));

test('나고야: 메이조선은 한 고리로 그리고, 메이코선은 따로, 주부공항 방면 안내가 있다', () => {
  const n = read('cities/nagoya.json');
  const meijo = n.lines.filter((l) => l.ko === '메이조선');
  assert.equal(meijo.length, 1);
  const names = jaOf(n, meijo[0]);
  for (const x of ['栄', '大曽根', '金山', '八事', 'ナゴヤドーム前矢田']) assert.ok(names.has(x), x);
  assert.ok(n.lines.some((l) => l.ko === '메이코선' && jaOf(n, l).has('名古屋港')));
  // 쓰루마이선은 끝역 가미오타이까지
  assert.ok(jaOf(n, n.lines.find((l) => l.ko === '쓰루마이선')).has('上小田井'));
  assert.deepEqual(n.beyond.filter((b) => b.a).map((b) => [b.at, b.a]), [['神宮前', 'RJGG']]);
  // 줄 id는 한 그림 안에서 겹치지 않는다
  assert.equal(new Set(n.lines.map((l) => l.id)).size, n.lines.length);
});

test('요코하마: 게이큐 구묘지와 지하철 구묘지는 떨어진 두 역이고, 하네다 방면 안내가 있다', () => {
  const y = read('cities/yokohama.json');
  const g = Object.values(y.stations).filter((s) => s.ja === '弘明寺');
  assert.deepEqual(g.map((s) => s.ko).sort(), ['구묘지 (게이큐)', '구묘지 (지하철)']);
  assert.deepEqual(y.beyond.filter((b) => b.a).map((b) => [b.at, b.a]), [['横浜', 'RJTT']]);
  for (const ja of ['新横浜', '横浜', 'みなとみらい', '元町・中華街', '関内', '桜木町']) assert.ok(Object.values(y.stations).some((s) => s.ja === ja), ja);
});

test('고베: 포트라이너가 고베공항에 닿고, JR 산노미야는 이름으로 구별한다', () => {
  const k = read('cities/kobe.json');
  assert.deepEqual(k.airports.find((a) => a.a === 'RJBE').st.map((x) => k.stations[x].ja), ['神戸空港']);
  assert.equal(Object.values(k.stations).find((s) => s.ja === '三ノ宮').ko, '산노미야 (JR)');
  assert.equal(Object.values(k.stations).find((s) => s.ja === '三宮').ko, '산노미야');
  assert.deepEqual(k.edges.map((e) => [e.a, e.side]), [['RJOO', 'ne']]);
});

test('히로시마: 노면전차 히로시마역 정류장은 에키마에오하시를 건너는 새 길로 이어진다', () => {
  const h = read('cities/hiroshima.json');
  const tram = h.lines.filter((l) => l.ko.startsWith('히로덴'));
  assert.equal(tram.length, 8);
  const hon = h.lines.find((l) => l.ko === '히로덴 본선');
  const ekimae = h.lines.find((l) => l.ko === '히로덴 에키마에오하시선');
  // 2025년 8월부터 본선은 이나리마치에서 바로 히로시마역으로 (마토바초 경유는 없어짐)
  const pairs = (l) => l.paths.flatMap((p) => p.slice(1).map((k, i) => [h.stations[p[i]].ja, h.stations[k].ja].sort().join('-')));
  assert.ok(pairs(hon).includes(['広島駅', '稲荷町'].sort().join('-')));
  assert.ok(!pairs(hon).includes(['広島駅', '的場町'].sort().join('-')));
  assert.deepEqual([...jaOf(h, ekimae)], ['広島駅', '稲荷町', '松川町', '比治山下']);
  assert.deepEqual(h.beyond.filter((b) => b.a).map((b) => [b.at, b.a]), [['広島', 'RJOA']]);
  assert.equal(Object.values(h.stations).find((s) => s.ja === '広島').ko, '히로시마 (JR)');
  assert.equal(Object.values(h.stations).find((s) => s.ja === '広島駅').ko, '히로시마역');
});

test('나하: 유이레일 한 노선 19역이고, 나하공항 역에 비행기가 붙는다', () => {
  const n = read('cities/naha.json');
  assert.equal(n.lines.length, 1);
  assert.equal(jaOf(n, n.lines[0]).size, 19);
  assert.deepEqual(n.airports.find((a) => a.a === 'ROAH').st.map((x) => n.stations[x].ja), ['那覇空港']);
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
