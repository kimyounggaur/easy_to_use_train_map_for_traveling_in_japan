// 만든 자료 점검: node pipeline/validate.mjs
import { readFileSync, statSync } from 'node:fs';
import { readAirportTables, checkAirportTables } from './lib/airports.mjs';
const D = new URL('../app/data/', import.meta.url);
const j = (p) => JSON.parse(readFileSync(new URL(p, D), 'utf8'));
const errors = [], notes = [];
const st = j('stations.json'), ln = j('lines.json'), g = j('graph.json'), meta = j('meta.json'), sr = j('search.json');
const S = st.rows.length, L = ln.rows.length;
if (sr.rows.length !== S) errors.push('search.json 줄 수가 역 수와 다름');
for (const r of st.rows) {
  if (!r[2]) errors.push(`한국어 이름 없음: ${r[1]}`);
  else if (/[\u3040-\u30ff\u3400-\u9fff]/.test(r[2])) errors.push(`한국어 이름에 일본 글자가 남음: ${r[1]} → ${r[2]}`);
  if (!(r[3] > 20 && r[3] < 46 && r[4] > 122 && r[4] < 154)) errors.push(`좌표가 일본 밖: ${r[1]}`);
  for (const l of r[6]) if (l < 0 || l >= L) errors.push(`없는 노선 번호: ${r[1]}`);
}
for (const r of ln.rows) if (/[\u3040-\u30ff\u3400-\u9fff]/.test(r[1])) errors.push(`노선 한국어 이름에 일본 글자가 남음: ${r[0]} → ${r[1]}`);
for (const [a, b, l, km] of g.edges) {
  if (a >= S || b >= S || l >= L) errors.push('graph 번호 범위 밖');
  if (!(km > 0 && km < 400)) errors.push(`이상한 거리 ${km} (${st.rows[a][1]}-${st.rows[b][1]})`);
}
// 노선마다 하나로 이어져 있는지
const lineComp = new Map();
for (const [a, b, l] of g.edges) { if (!lineComp.has(l)) lineComp.set(l, []); lineComp.get(l).push([a, b]); }
for (const [l, es] of lineComp) {
  const p = new Map(); const f = (x) => { while (p.get(x) !== x) x = p.get(x); return x; };
  for (const [a, b] of es) { if (!p.has(a)) p.set(a, a); if (!p.has(b)) p.set(b, b); p.set(f(a), f(b)); }
  const roots = new Set([...p.keys()].map(f));
  if (roots.size > 1) errors.push(`노선이 끊김: ${ln.rows[l][0]} (${roots.size}덩어리)`);
}
for (const c of meta.cells) statSync(new URL(`geo/z7-${c}.geojson`, D));
for (const f of ['geo/trunk.geojson', 'geo/land.geojson']) {
  const kb = statSync(new URL(f, D)).size / 1024;
  if (kb > 600) notes.push(`${f}가 큼: ${kb.toFixed(0)}KB`);
}
// 공항 (공항 설계 문서 6-3절)
{
  const M = new URL('./manual/', import.meta.url);
  const tables = readAirportTables((f) => readFileSync(new URL(f, M), 'utf8'));
  const byId = new Map(st.rows.map((r) => [r[0], { id: r[0], ja: r[1], lat: r[3], lng: r[4], grade: r[7] }]));
  const { errors: ae, warnings: aw } = checkAirportTables(tables, byId);
  errors.push(...ae);
  for (const w of aw) notes.push('공항 경고: ' + w);
  const ap = j('airports.json');
  if (ap.rows.length !== tables.airports.length) errors.push(`airports.json 공항 수(${ap.rows.length})가 airports.csv(${tables.airports.length})와 다름 (npm run data:build)`);
  const I = (c) => ap.cols.indexOf(c);
  for (const r of ap.rows) for (const t of r[I('terms')]) for (const l of t[5]) if (!byId.has(l[1])) errors.push(`airports.json의 역 ID가 없음: ${r[0]} ${l[1]}`);
  const kb = statSync(new URL('airports.json', D)).size / 1024;
  if (kb > 50) notes.push(`공항 경고: 검사 12 airports.json이 50KB를 넘음 (${kb.toFixed(0)}KB)`);
  notes.push(`공항 ${ap.rows.length}곳, airports.json ${kb.toFixed(1)}KB, 공항 경고 ${aw.length}개`);
}
const grade = meta.names;
notes.push(`역 ${S}, 노선 ${L}, 이름 등급 ${JSON.stringify(grade)}`);
console.log(notes.join('\n'));
if (errors.length) { console.error(`문제 ${errors.length}개\n` + errors.slice(0, 30).join('\n')); process.exit(1); }
console.log('점검 통과');
