// 공항 표 읽기와 검사 (공항 설계 문서 5-3, 6-3절). airports.mjs와 validate.mjs가 같이 쓴다.
import { readCsv } from './names.mjs';
import { dist } from './geo.mjs';

export const MODES = ['rail', 'walk', 'shuttle', 'bus', 'taxi'];
export const TERM_KEYS = ['1', '2', '3', 'D', 'I', 'M'];
export const TERM_SRC = ['c28', 'hand', 'station', 'oa'];
/** 터미널 위치를 믿을 수 있는 출처 (검사 5를 오류로 보는 출처) */
export const KNOWN_POS = new Set(['c28', 'hand', 'station']);
/** 연결 수단 → 터미널 분류 (3-2, 3-3절). 숫자가 작을수록 좋다 */
export const KIND_ORDER = ['rail', 'walk', 'bus', 'none'];
export const modeKind = (m) => (m === 'rail' ? 'rail' : m === 'walk' ? 'walk' : 'bus');

/** 따옴표가 있는 CSV 한 줄 나누기 (OurAirports 원천 자료용) */
export function parseCsvLine(l) {
  const out = []; let c = '', q = false;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (q) { if (ch === '"') { if (l[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { out.push(c); c = ''; }
    else c += ch;
  }
  out.push(c);
  return out;
}

/** OurAirports airports.csv → 일본 정기편 공항 */
export function ourAirportsJapan(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const head = parseCsvLine(lines.shift());
  const ix = (n) => head.indexOf(n);
  const out = [];
  for (const l of lines) {
    const r = parseCsvLine(l);
    if (r[ix('iso_country')] !== 'JP' || r[ix('scheduled_service')] !== 'yes') continue;
    out.push({ icao: r[ix('ident')], iata: r[ix('iata_code')], name: r[ix('name')], lat: +r[ix('latitude_deg')], lng: +r[ix('longitude_deg')] });
  }
  return out;
}

/** 표 3개 읽기. read(이름) → 글 */
export function readAirportTables(read) {
  const airports = readCsv(read('airports.csv')).map((r) => ({ ...r, tier: Number(r.tier), island: r.island === '1' }));
  const terms = readCsv(read('airport-terminals.csv')).map((r) => ({ ...r, lat: Number(r.lat), lng: Number(r.lng), main: r.main === '1' }));
  const access = readCsv(read('airport-access.csv')).map((r) => ({ ...r, min: r.min === '' ? null : Number(r.min) }));
  return { airports, terms, access };
}

const monthsBetween = (a, b) => (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + (b.getDate() < a.getDate() ? -1 : 0);

/**
 * 6-3절 검사 1~11.
 * @param stations Map(id → {id, ja, lat, lng, grade})
 * @returns {{errors:string[], warnings:string[]}}
 */
export function checkAirportTables({ airports, terms, access }, stations, today = new Date()) {
  const errors = [], warnings = [];
  const E = (m) => errors.push(m), W = (m) => warnings.push(m);
  const ap = new Map();
  const iatas = new Set();
  for (const a of airports) {
    if (!/^R[JO][A-Z]{2}$/.test(a.icao)) E(`ICAO 모양이 이상함: ${a.icao}`);
    if (ap.has(a.icao)) E(`검사 1: ICAO가 겹침 ${a.icao}`);
    ap.set(a.icao, a);
    if (a.iata) { if (iatas.has(a.iata)) E(`검사 1: IATA가 겹침 ${a.iata}`); iatas.add(a.iata); }
    for (const k of ['ja', 'kana', 'ro', 'ko', 'checked']) if (!a[k]) E(`${a.icao}: ${k} 칸이 비었음`);
    if (!/^[぀-ゟ]+$/.test(a.kana)) E(`${a.icao}: kana는 히라가나만 (${a.kana})`);
    if (!(a.tier >= 0 && a.tier <= 2 && Number.isInteger(a.tier))) E(`검사 9: ${a.icao} tier는 0~2`);
    if ([...a.tag].length > 12) E(`검사 9: ${a.icao} tag가 12자를 넘음`);
    if ([...a.note].length > 60) E(`검사 9: ${a.icao} note가 60자를 넘음`);
    if (a.island && (a.tag || a.note)) E(`${a.icao}: 섬 공항에는 tag·note를 쓰지 않음`);
    if (!a.island && !a.url) W(`${a.icao}: 공항 교통 안내 주소(url)가 비었음`);
    if (a.url && !/^https:\/\//.test(a.url)) E(`${a.icao}: url은 https로`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.checked)) E(`${a.icao}: checked 날짜 모양`);
    else if (monthsBetween(new Date(a.checked), today) > 13) W(`검사 11: ${a.icao} 확인한 지 13개월이 넘음 (${a.checked})`);
  }
  const termOf = new Map();
  for (const t of terms) {
    const a = ap.get(t.icao);
    if (!a) { E(`터미널 표에 없는 공항: ${t.icao}`); continue; }
    if (a.island) E(`${t.icao}: 섬 공항에는 터미널 줄을 넣지 않음`);
    if (!TERM_KEYS.includes(t.term)) E(`${t.icao}: 터미널 열쇠 ${t.term}`);
    if (!TERM_SRC.includes(t.src)) E(`${t.icao} ${t.term}: src는 ${TERM_SRC.join('·')}`);
    if (!(t.lat > 20 && t.lat < 46 && t.lng > 122 && t.lng < 154)) E(`${t.icao} ${t.term}: 좌표가 일본 밖`);
    if (!t.ko || !t.ja) E(`${t.icao} ${t.term}: 이름이 비었음`);
    const k = `${t.icao}|${t.term}`;
    if (termOf.has(k)) E(`터미널이 겹침: ${k}`);
    termOf.set(k, t);
  }
  for (const a of airports) {
    if (a.island) continue;
    const ts = terms.filter((t) => t.icao === a.icao);
    if (!ts.length) E(`검사 2: ${a.icao} 터미널이 없음`);
    const mains = ts.filter((t) => t.main).length;
    if (ts.length && mains !== 1) E(`검사 2: ${a.icao} main=1 터미널이 ${mains}개`);
    if (ts.length === 1 && ts[0].term !== 'M') W(`${a.icao}: 터미널이 하나면 열쇠 M을 권함`);
    for (const t of ts) if (!access.some((x) => x.icao === a.icao && x.term === t.term)) E(`검사 3: ${a.icao} ${t.term} 터미널에 연결 줄이 없음`);
  }
  const busBy = new Map();
  for (const x of access) {
    const a = ap.get(x.icao);
    const id = `${x.icao} ${x.term} ${x.station_ja}`;
    if (!a) { E(`연결 표에 없는 공항: ${x.icao}`); continue; }
    if (a.island) { E(`검사 8: 섬 공항 ${x.icao}에 연결 줄이 있음`); continue; }
    const t = termOf.get(`${x.icao}|${x.term}`);
    if (!t) E(`${id}: 터미널 표에 없는 터미널`);
    if (!MODES.includes(x.mode)) E(`${id}: mode ${x.mode}`);
    if (!x.via) E(`${id}: via가 비었음`);
    if (!x.checked) E(`${id}: checked가 비었음`);
    if (!x.src) W(`${id}: 출처 주소가 비었음`);
    else if (!/^https:\/\//.test(x.src)) E(`${id}: 출처는 https 주소로`);
    if (x.min !== null && !(x.min > 0 && x.min < 200)) E(`${id}: min ${x.min}`);
    const s = stations.get(x.station);
    if (!s) E(`검사 4: ${id} 역 ID ${x.station}이 역 자료에 없음`);
    else if (s.ja !== x.station_ja) E(`검사 4: ${id} 역 ID ${x.station}의 이름이 ${s.ja} (철도 자료 판이 바뀌었으면 station_ja로 다시 잇기)`);
    if (s && t && (x.mode === 'rail' || x.mode === 'walk')) {
      const d = dist([t.lng, t.lat], [s.lng, s.lat]);
      if (d > 1500) (KNOWN_POS.has(t.src) ? E : W)(`검사 5: ${id} 역이 터미널에서 ${(d / 1000).toFixed(1)}km (터미널 위치 ${t.src})`);
    }
    if (x.mode === 'walk' && !(x.min > 0 && x.min <= 10)) E(`검사 6: ${id} walk는 min 10 이하가 필요`);
    if (x.mode === 'taxi' && x.min !== null) E(`${id}: taxi 줄에는 분을 적지 않음`);
    if (x.mode === 'bus') {
      if (!['near', 'city'].includes(x.role)) E(`검사 7: ${id} bus 줄에 role(near/city)이 없음`);
      if (!busBy.has(x.icao)) busBy.set(x.icao, []);
      busBy.get(x.icao).push(x);
    } else if (x.role) E(`${id}: role은 bus 줄에만`);
    if (s && ['rail', 'walk', 'shuttle'].includes(x.mode) && s.grade !== 'h') W(`검사 10: 공항 연결 역 ${s.ja} 이름 등급이 ${s.grade} (station-names.csv에 적기)`);
  }
  for (const [icao, xs] of busBy) {
    if (xs.length > 2) E(`검사 7: ${icao} bus 줄이 ${xs.length}개 (최대 2)`);
    if (new Set(xs.map((x) => x.role)).size !== xs.length) E(`검사 7: ${icao} bus 줄의 role이 겹침`);
  }
  return { errors, warnings };
}

/** 터미널 하나의 분류 */
export function termKind(links) {
  let best = 3;
  for (const l of links) best = Math.min(best, KIND_ORDER.indexOf(modeKind(l.mode)));
  return KIND_ORDER[best];
}
