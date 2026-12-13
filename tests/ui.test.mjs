// 공항 화면 시험: 브라우저 없이 가짜 DOM에 그려 글과 버튼만 본다 (모양과 지도는 보지 않음).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakedom.mjs';

installFakeDom();
const { loadCore } = await import('../app/js/core/store.js');
const { renderRoute } = await import('../app/js/views/route.js');
const { airportPanel } = await import('../app/js/ui/airport.js');
const data = await loadCore();

const flat = (e) => [e, ...e.children.flatMap(flat)];
const has = (e, c) => (e.className || '').split(' ').includes(c);
const find = (nodes, c) => nodes.filter(Boolean).flatMap(flat).filter((e) => has(e, c));
const text = (e) => e.textContent.replace(/\s+/g, ' ').trim();
const noop = () => {};
const panel = (icao) => [airportPanel(data, data.apById.get(icao), { onStation: noop, onFrom: noop, onTo: noop, onTrip: noop })].flat();
const route = (q) => renderRoute(data, q, { draw: noop });
const all = (nodes) => nodes.filter(Boolean).map(text).join('\n');

test('공항 시트: 후쿠오카공항은 터미널마다 가는 길이 나온다', () => {
  const s = all(panel('RJFF'));
  assert.match(s, /후쿠오카공항/);
  assert.match(s, /전철 직결/);
  assert.match(s, /국제선 터미널/);
  assert.match(s, /무료 셔틀버스/);
  assert.match(s, /구코선|공항선/);
});

test('공항 시트: 섬 공항은 전철이 없다고 말한다', () => {
  assert.match(all(panel('ROMY')), /전철이 없습니다/);
});

test('경로: 후쿠오카공항 국제선 → 하카타는 셔틀버스 줄이 붙고 터미널 단추가 눌려 있다', async () => {
  const nodes = await route({ from: 'a:RJFF', ft: 'I', to: '009033' });
  const seg = find(nodes, 'ap-seg');
  assert.ok(seg.length >= 1);
  assert.match(text(seg[0]), /셔틀버스/);
  const pressed = find(nodes, 'chip').filter((b) => b.attrs['aria-pressed'] === 'true').map(text);
  assert.deepEqual(pressed, ['국제선 터미널']);
  assert.match(text(find(nodes, 'disclaimer')[0]), /공항 버스와 셔틀의 분/);
});

test('경로: 같은 공항의 다른 터미널이면 계산하지 않고 공항 안내를 보라고 한다', async () => {
  const nodes = await route({ from: 'a:RJTT', ft: '1', to: 'a:RJTT', tt: '3' });
  const s = all(nodes);
  assert.match(s, /같은 공항입니다/);
  assert.match(s, /공항 안의 안내/);
  assert.equal(find(nodes, 'rt-legs').length, 0);
});

test('경로: 섬 공항에서는 전철이 없다고 말한다', async () => {
  const s = all(await route({ from: 'a:ROMY', to: '009033' }));
  assert.match(s, /섬에는 전철이 없습니다/);
});

test('경로: 역과 역 사이에는 공항 줄도 공항 안내 문장도 없다', async () => {
  const nodes = await route({ from: '009033', to: '009785' });
  assert.equal(find(nodes, 'ap-seg').length, 0);
  assert.doesNotMatch(text(find(nodes, 'disclaimer')[0]), /공항 버스/);
});
