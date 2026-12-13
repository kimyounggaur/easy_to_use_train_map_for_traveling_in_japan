// 옛 도쿄 앱(index.html)의 날짜별 일정을 "내 여행" 가져오기 파일로 바꾸는 작은 도구. 본인 기기에서만 쓴다.
// 사용: node pipeline/legacy-trip.mjs <옛 index.html 경로> > 내여행.json
// 결과 파일에는 개인 일정이 들어 있으니 저장소에 올리지 않는다.
import { readFileSync } from 'node:fs';
import { FORMAT } from '../app/js/core/trip.js';

if (!process.argv[2]) { console.error('사용: node pipeline/legacy-trip.mjs <옛 index.html 경로> > 내여행.json'); process.exit(1); }
const src = readFileSync(process.argv[2], 'utf8');

// "const NAME=" 뒤의 괄호 한 덩어리를 그대로 잘라 낸다
function block(name) {
  const at = src.indexOf(`const ${name}=`);
  if (at < 0) throw new Error(`${name}을(를) 찾지 못했습니다`);
  let i = src.indexOf('=', at) + 1;
  const open = src[i], close = open === '[' ? ']' : '}';
  let depth = 0, q = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === open) depth++;
    else if (c === close && --depth === 0) return src.slice(i, j + 1);
  }
  throw new Error(`${name} 괄호가 닫히지 않았습니다`);
}
const S = Function(`return ${block('S')}`)();
const DAYS = Function(`return ${block('DAYS')}`)();

const st = JSON.parse(readFileSync(new URL('../app/data/stations.json', import.meta.url)));
const col = Object.fromEntries(st.cols.map((c, i) => [c, i]));
const byJa = new Map();
for (const r of st.rows) { const k = r[col.ja]; if (!byJa.has(k)) byJa.set(k, []); byJa.get(k).push(r); }
// 같은 이름이 여럿이면 도쿄 가운데에서 가장 가까운 역
const near = (k) => {
  const c = byJa.get(k);
  if (!c) return null;
  const d = (r) => (r[col.lat] - 35.68) ** 2 + (r[col.lng] - 139.76) ** 2;
  const r = c.slice().sort((a, b) => d(a) - d(b))[0];
  return { id: r[col.id], ja: r[col.ja], ko: r[col.ko] };
};
const ref = (key) => {
  const s = S[key];
  if (!s) return null;
  return near(s[1]) || { id: '', ja: s[1], ko: s[0] };
};

const days = [{ id: 'inbox', label: '날짜 없음', date: '', items: [] }];
let n = 0;
const miss = new Set();
for (const d of DAYS) {
  const steps = (d.steps || []).filter(Boolean);
  if (!steps.length) continue;
  const items = [];
  for (const s of steps) {
    if (s.a && s.b) {
      const a = ref(s.a), b = ref(s.b);
      if (!a?.id) miss.add(S[s.a]?.[1] || s.a);
      if (!b?.id) miss.add(S[s.b]?.[1] || s.b);
      if (a && b) items.push({ id: `l${n++}`, kind: 'route', from: a, to: b });
      if (s.note) items.push({ id: `l${n++}`, kind: 'note', text: String(s.note), tag: '' });
    } else if (s.w || s.g) {
      items.push({ id: `l${n++}`, kind: 'note', text: String(s.w || s.g), tag: '' });
    }
  }
  days.push({ id: String(d.id).slice(0, 20), label: String(d.tab || d.title || '').slice(0, 40), date: '', items });
}
if (miss.size) console.error('전국 자료에서 찾지 못한 역:', [...miss].join(', '));
console.error(`날 ${days.length - 1}개, 항목 ${days.reduce((k, d) => k + d.items.length, 0)}개`);
process.stdout.write(JSON.stringify({ format: FORMAT, v: 1, exported: new Date().toISOString(), trip: { v: 1, name: '옛 도쿄 앱 일정', updated: new Date().toISOString(), days } }, null, 2));
