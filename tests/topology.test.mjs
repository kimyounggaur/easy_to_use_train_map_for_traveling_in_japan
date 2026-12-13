import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderLine, toSequences } from '../pipeline/lib/topology.mjs';

test('곧은 선로 위 역 4개는 차례대로 이어짐', () => {
  const track = [[[139.0, 35.0], [139.01, 35.0], [139.02, 35.0], [139.03, 35.0]]];
  const st = [['a', 139.0], ['c', 139.02], ['b', 139.01], ['d', 139.03]].map(([id, x]) => ({ id, pt: [x, 35.0001] }));
  const r = orderLine(track, st);
  const pos = new Map(st.map((s) => [s.id, s.pt]));
  const seq = toSequences(st.map((s) => s.id), r.edges, pos)[0];
  assert.deepEqual(seq.join('') === 'abcd' ? seq : seq.reverse(), ['a', 'b', 'c', 'd']);
  assert.equal(r.edges.length, 3);
});

test('선로가 없는 역은 가까운 구간 사이에 끼움', () => {
  const track = [[[139.0, 35.0], [139.01, 35.0]]];
  const st = [{ id: 'a', pt: [139.0, 35.0] }, { id: 'b', pt: [139.01, 35.0] }, { id: 'c', pt: [139.02, 35.0] }];
  const r = orderLine(track, st);
  const ids = r.edges.map(([a, b]) => [a, b].sort().join('')).sort();
  assert.deepEqual(ids, ['ab', 'bc']);
});
