// 공항 자료 만들기 (공항 설계 문서 6-2절): pipeline/manual/airport*.csv + app/data/stations.json → app/data/airports.json
// 실행: node pipeline/airports.mjs   (build.mjs 다음, preview.mjs·city.mjs 앞)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dist, round } from './lib/geo.mjs';
import { readAirportTables, checkAirportTables, ourAirportsJapan, termKind, KIND_ORDER, KNOWN_POS, modeKind } from './lib/airports.mjs';

const ROOT = new URL('../', import.meta.url);
const P = (p) => new URL(p, ROOT);
const read = (p) => readFileSync(P(p), 'utf8');
const decode = ({ cols, rows }) => rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));

// ---------- 1. 읽기 ----------
const tables = readAirportTables((f) => read('pipeline/manual/' + f));
const { airports, terms, access } = tables;
const stations = decode(JSON.parse(read('app/data/stations.json')));
const stById = new Map(stations.map((s) => [s.id, s]));

// ---------- 2. 검사 (오류가 있으면 멈춤) ----------
const { errors, warnings } = checkAirportTables(tables, stById);
if (errors.length) {
  console.error(`공항 표에 문제 ${errors.length}개\n` + errors.join('\n'));
  process.exit(1);
}

// ---------- 3. OurAirports 목록과 대조 (멈추지 않음) ----------
const oaFile = 'pipeline/raw/airports.csv';
const listNotes = [];
let oaById = new Map();
if (existsSync(P(oaFile))) {
  const oa = ourAirportsJapan(read(oaFile));
  oaById = new Map(oa.map((a) => [a.icao, a]));
  const mine = new Set(airports.map((a) => a.icao));
  for (const a of oa) if (!mine.has(a.icao)) listNotes.push(`OurAirports에만 있음 (새 정기편 공항일 수 있음): ${a.icao} ${a.iata} ${a.name}`);
  for (const a of airports) if (!oaById.has(a.icao)) listNotes.push(`airports.csv에만 있음 (정기편이 없어졌을 수 있음): ${a.icao} ${a.ja}`);
} else listNotes.push('pipeline/raw/airports.csv가 없어 정기편 목록을 대조하지 못함 (npm run data:fetch)');

// ---------- 4. 자동 후보 (보고서에만) ----------
const near3 = (lat, lng) => {
  const all = stations.map((s) => ({ s, d: dist([lng, lat], [s.lng, s.lat]) })).sort((a, b) => a.d - b.d);
  const out = [];
  for (const c of all) {
    // 같은 이름 역(1.2km 안)은 하나로 본다
    if (out.some((o) => o.s.ja === c.s.ja && dist([o.s.lng, o.s.lat], [c.s.lng, c.s.lat]) < 1200)) continue;
    out.push(c);
    if (out.length === 3) break;
  }
  return out;
};
const autoKind = (d) => (d <= 700 ? 'rail' : d <= 1500 ? 'walk' : 'bus');
const candRows = [];
const candNoMemo = [];
for (const t of terms) {
  const links = access.filter((x) => x.icao === t.icao && x.term === t.term);
  const n = near3(t.lat, t.lng);
  const auto = autoKind(n[0].d);
  const confirmed = termKind(links);
  const memo = [...new Set([t.memo, ...links.map((x) => x.memo)].filter(Boolean))].join(' / ');
  const diff = auto !== confirmed;
  if (diff && !memo) candNoMemo.push(`${t.icao} ${t.term}`);
  candRows.push([t.icao, t.term, t.src, ...n.flatMap((c) => [c.s.ja, Math.round(c.d)]), auto, confirmed, diff ? 'diff' : '', memo]);
}

// ---------- 5·6. 분류와 결과 파일 ----------
const sortKey = (a) => `${a.tier}|${a.icao}`;
const rows = [];
const kinds = { rail: 0, walk: 0, bus: 0, none: 0 };
for (const a of [...airports].sort((x, y) => sortKey(x).localeCompare(sortKey(y)))) {
  const oa = oaById.get(a.icao);
  let lat = oa?.lat, lng = oa?.lng, kind = 'none', termsOut = [];
  if (!a.island) {
    const ts = terms.filter((t) => t.icao === a.icao);
    const main = ts.find((t) => t.main);
    lat = main.lat; lng = main.lng;
    let best = 3;
    termsOut = ts.map((t) => {
      const links = access.filter((x) => x.icao === a.icao && x.term === t.term);
      best = Math.min(best, KIND_ORDER.indexOf(termKind(links)));
      const known = KNOWN_POS.has(t.src);
      return [t.term, t.ko, known ? t.lat : null, known ? t.lng : null, t.main ? 1 : 0,
        links.map((x) => [x.mode, x.station, x.via, x.min, x.role || null])];
    });
    kind = KIND_ORDER[best];
  }
  if (lat == null) { console.error(`${a.icao}: 위치를 정할 수 없음 (OurAirports 원천 자료가 필요)`); process.exit(1); }
  kinds[kind]++;
  rows.push([a.icao, a.iata, a.ja, a.kana, a.ro, a.ko, a.ko2, round(lat), round(lng), a.tier, kind, a.tag, a.note, a.url, a.checked, termsOut]);
}
const out = {
  cols: ['id', 'iata', 'ja', 'kana', 'ro', 'ko', 'ko2', 'lat', 'lng', 'tier', 'kind', 'tag', 'note', 'url', 'checked', 'terms'],
  rows,
};
const text = JSON.stringify(out);
writeFileSync(P('app/data/airports.json'), text);

// ---------- 7. meta.json ----------
const metaP = 'app/data/meta.json';
const meta = JSON.parse(read(metaP));
const lastChecked = airports.map((a) => a.checked).sort().at(-1);
meta.asOf.airports = `${lastChecked.slice(0, 7)} 확인`;
meta.counts.airports = { airports: airports.length, islands: airports.filter((a) => a.island).length, rail: kinds.rail + kinds.walk, bus: kinds.bus };
writeFileSync(P(metaP), JSON.stringify(meta));

// ---------- 8. 보고서 ----------
mkdirSync(P('pipeline/reports'), { recursive: true });
writeFileSync(P('pipeline/reports/airport-candidates.csv'),
  'icao,term,pos_src,st1,m1,st2,m2,st3,m3,auto,confirmed,diff,memo\n' + candRows.map((r) => r.join(',')).join('\n') + '\n');
// 버스 공항의 터미널 700m 안에 있는 역 (새로 생긴 역일 수 있음)
const busNear = [];
for (const t of terms) {
  const links = access.filter((x) => x.icao === t.icao && x.term === t.term);
  if (termKind(links) !== 'bus' || !KNOWN_POS.has(t.src)) continue;
  for (const c of near3(t.lat, t.lng)) if (c.d <= 700) busNear.push(`${t.icao} ${t.term}: ${c.s.ja} ${Math.round(c.d)}m`);
}
const oldRows = access.filter((x) => (Date.now() - new Date(x.checked)) / 864e5 > 365).map((x) => `${x.icao} ${x.term} ${x.station_ja} (${x.checked})`);
const md = [
  `# 공항 자료 보고서 (${new Date().toISOString().slice(0, 10)})`, '',
  `- 공항 ${airports.length}곳 (철도 없는 섬 ${kinds.none}), 전철 직결 ${kinds.rail + kinds.walk} (걸어서 ${kinds.walk}), 버스 연결 ${kinds.bus}`,
  `- 터미널 ${terms.length}개 (위치 출처: ${Object.entries(terms.reduce((m, t) => ((m[t.src] = (m[t.src] || 0) + 1), m), {})).map(([k, v]) => `${k} ${v}`).join(', ')}), 연결 줄 ${access.length}개`,
  `- airports.json ${(text.length / 1024).toFixed(1)} KB`, '',
  '## 정기편 공항 목록 대조 (OurAirports)', '', ...(listNotes.length ? listNotes.map((m) => `- ${m}`) : ['- 차이 없음']), '',
  '## 자동 후보와 확정 분류가 다른데 메모가 없는 터미널', '', ...(candNoMemo.length ? candNoMemo.map((m) => `- ${m}`) : ['- 없음 (자세한 것은 airport-candidates.csv)']), '',
  '## 버스 공항 터미널 700m 안의 역', '', ...(busNear.length ? busNear.map((m) => `- ${m}`) : ['- 없음 (위치를 아는 터미널만 셈)']), '',
  '## 확인한 지 1년이 넘은 연결 줄', '', ...(oldRows.length ? oldRows.map((m) => `- ${m}`) : ['- 없음']), '',
  '## 경고', '', ...(warnings.length ? warnings.map((m) => `- ${m}`) : ['- 없음']), '',
];
writeFileSync(P('pipeline/reports/airport-report.md'), md.join('\n'));
console.log(`공항 ${airports.length}곳 → app/data/airports.json ${(text.length / 1024).toFixed(1)}KB (직결 ${kinds.rail + kinds.walk}, 버스 ${kinds.bus}, 섬 ${kinds.none})`);
if (warnings.length) console.log(`공항 경고 ${warnings.length}개 (pipeline/reports/airport-report.md)`);
if (candNoMemo.length) console.log(`자동 후보와 다른데 메모가 없는 터미널 ${candNoMemo.length}개`);
