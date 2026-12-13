import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../app/js/core/trip.js';

const tokyo = { id: '003766', ja: '東京', ko: '도쿄' };
const shinjuku = { id: '003700', ja: '新宿', ko: '신주쿠' };
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('빈 상태에서 만들고, 저장했다 다시 읽어도 남아 있다', () => {
  const store = mem();
  const t = T.load(store);
  assert.equal(t.days.length, 1);
  assert.ok(T.addStation(t, tokyo));
  assert.ok(!T.addStation(t, tokyo), '같은 역은 두 번 담지 않음');
  assert.ok(T.addRoute(t, shinjuku, tokyo));
  const d1 = T.addDay(t, '1일차', '2027-01-05');
  assert.ok(T.addNote(t, '  센소지 둘러보기  ', '', d1));
  T.rename(t, '도쿄 나들이');
  assert.ok(T.save(t, store));
  const back = T.load(store);
  assert.equal(back.name, '도쿄 나들이');
  assert.equal(back.days.length, 2);
  assert.equal(back.days[0].items.length, 2);
  assert.equal(back.days[1].date, '2027-01-05');
  assert.equal(back.days[1].items[0].text, '센소지 둘러보기');
});

test('옮기기, 순서 바꾸기, 날 지우기', () => {
  const t = T.empty();
  T.addStation(t, tokyo); T.addStation(t, shinjuku);
  const [a, b] = t.days[0].items.map((x) => x.id);
  assert.ok(T.moveItem(t, b, -1));
  assert.deepEqual(t.days[0].items.map((x) => x.id), [b, a]);
  assert.ok(!T.moveItem(t, b, -1), '맨 위에서 더 못 올림');
  const d = T.addDay(t, '');
  assert.equal(t.days[1].label, '1일차');
  assert.ok(T.moveToDay(t, a, d));
  assert.equal(t.days[1].items.length, 1);
  assert.ok(!T.removeDay(t, T.INBOX), '날짜 없음 칸은 못 지움');
  assert.ok(T.removeDay(t, d));
  assert.equal(t.days.length, 1);
  assert.equal(t.days[0].items.length, 2, '지운 날의 항목은 날짜 없음으로');
  assert.ok(T.removeItem(t, a));
  assert.equal(t.days[0].items.length, 1);
});

test('파일로 내보내고 다시 가져온다', () => {
  const t = T.empty('여행');
  T.addStation(t, tokyo);
  const d = T.addDay(t, '둘째 날', '2027-01-06');
  T.addRoute(t, shinjuku, tokyo, d);
  const text = T.toFile(t);
  const { trip, unresolved } = T.fromFile(text);
  assert.deepEqual(unresolved, []);
  assert.equal(trip.name, '여행');
  assert.equal(trip.days[1].label, '둘째 날');
  assert.equal(trip.days[1].items[0].to.ja, '東京');
});

test('가져오기는 모르는 칸과 이상한 값을 버리고, 없어진 역 ID는 이름으로 다시 잇는다', () => {
  const evil = JSON.stringify({ format: 'jrmap-trip', v: 1, trip: {
    name: 'x'.repeat(500), hack: 1,
    days: [
      { id: 'inbox', items: [{ kind: 'station', st: { id: '999999', ja: '東京', ko: '도쿄' }, onclick: 'alert(1)' }, { kind: 'script', text: 'no' }] },
      { id: 'd1', label: '<b>1</b>', date: 'not-a-date', items: [{ kind: 'note', text: '' }, { kind: 'note', text: '메모', tag: 't' }] },
    ] } });
  const byId = new Map([[tokyo.id, tokyo]]);
  const byJa = new Map([['東京', [tokyo]]]);
  const { trip } = T.fromFile(evil, { byId, byJa });
  assert.equal(trip.name.length, 60);
  assert.equal(trip.hack, undefined);
  assert.equal(trip.days[0].items.length, 1);
  assert.equal(trip.days[0].items[0].st.id, tokyo.id);
  assert.equal(trip.days[0].items[0].onclick, undefined);
  assert.equal(trip.days[1].date, '');
  assert.equal(trip.days[1].items.length, 1);
  assert.throws(() => T.fromFile('{"format":"other"}'), /내 여행 파일이 아닙니다/);
  assert.throws(() => T.fromFile('not json'), /JSON/);
});

test('읽을 수 없는 저장값이면 빈 여행으로 시작한다', () => {
  const store = mem();
  store.setItem(T.KEY, '{broken');
  assert.equal(T.load(store).days.length, 1);
});
