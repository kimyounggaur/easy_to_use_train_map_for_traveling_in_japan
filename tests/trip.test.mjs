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

// 공항 (공항 설계 7-6, 10-2의 13·14)
const fuk = { id: 'RJFF', ja: '福岡空港', ko: '후쿠오카공항' };
const hakata = { id: '009033', ja: '博多', ko: '하카타' };
test('공항 항목과 a: 경로가 파일로 나갔다 그대로 돌아온다 (2판)', () => {
  const t = T.empty('공항');
  assert.ok(T.addAirport(t, fuk));
  assert.ok(!T.addAirport(t, fuk), '같은 날 같은 공항은 한 번만');
  assert.ok(!T.addAirport(t, { id: 'nope', ja: 'x', ko: 'x' }), 'ICAO가 아니면 넣지 않음');
  assert.ok(T.addRoute(t, { id: 'a:RJFF', ja: fuk.ja, ko: fuk.ko, t: 'I' }, hakata));
  assert.ok(T.addRoute(t, { id: 'a:RJFF', ja: fuk.ja, ko: fuk.ko, t: 'D' }, hakata), '다른 터미널은 다른 경로');
  assert.ok(!T.addRoute(t, { id: 'a:RJFF', ja: fuk.ja, ko: fuk.ko, t: 'I' }, hakata));
  const text = T.toFile(t);
  assert.equal(JSON.parse(text).v, 2);
  const apById = new Map([[fuk.id, fuk]]);
  const { trip, unresolved } = T.fromFile(text, { byId: new Map([[hakata.id, hakata]]), byJa: new Map(), apById });
  assert.deepEqual(unresolved, []);
  assert.deepEqual(trip.days[0].items.map((x) => x.kind), ['airport', 'route', 'route']);
  assert.deepEqual(trip.days[0].items[0].ap, fuk);
  assert.deepEqual(trip.days[0].items[1].from, { id: 'a:RJFF', ja: fuk.ja, ko: fuk.ko, t: 'I' });
  assert.equal(trip.days[0].items[1].to.id, hakata.id);
  assert.deepEqual(T.fromFile(text).trip.days, trip.days, '공항 자료 없이 읽어도 같음');
});

test('1판 파일은 그대로 열리고, 모르는 판은 안내한다', () => {
  const v1 = JSON.stringify({ format: 'jrmap-trip', v: 1, trip: { name: '옛 여행', days: [{ id: 'inbox', items: [{ kind: 'station', st: tokyo }, { kind: 'route', from: shinjuku, to: tokyo }] }] } });
  const { trip } = T.fromFile(v1);
  assert.equal(trip.days[0].items.length, 2);
  assert.equal(trip.days[0].items[1].from.t, undefined, '역 끝점에는 터미널 칸이 없다');
  assert.throws(() => T.fromFile(JSON.stringify({ format: 'jrmap-trip', v: 3, trip: {} })), /모르는 판/);
});

test('공항 ICAO가 바뀌면 일본어 이름으로 다시 잇고, 그래도 없으면 찾지 못한 항목에 올린다', () => {
  const file = JSON.stringify({ format: 'jrmap-trip', v: 2, trip: { days: [{ id: 'inbox', items: [
    { kind: 'airport', ap: { id: 'ZZZZ', ja: '福岡空港', ko: '후쿠오카공항' } },
    { kind: 'airport', ap: { id: 'RJXX', ja: '없는空港', ko: '없는공항' } },
    { kind: 'route', from: { id: 'a:ZZZZ', ja: '福岡空港', ko: '후쿠오카공항', t: 'I' }, to: hakata },
    { kind: 'airport', ap: { id: '<script>', ja: '', ko: '' } },
    { kind: 'station', st: { id: 'a:RJFF', ja: 'x', ko: 'x' } },
  ] }] } });
  const { trip, unresolved } = T.fromFile(file, { byId: new Map([[hakata.id, hakata]]), byJa: new Map(), apById: new Map([[fuk.id, fuk]]) });
  const items = trip.days[0].items;
  assert.deepEqual(items.map((x) => x.kind), ['airport', 'airport', 'route']);
  assert.equal(items[0].ap.id, 'RJFF');
  assert.equal(items[2].from.id, 'a:RJFF');
  assert.equal(items[2].from.t, 'I');
  assert.deepEqual(unresolved, ['없는공항']);
});
