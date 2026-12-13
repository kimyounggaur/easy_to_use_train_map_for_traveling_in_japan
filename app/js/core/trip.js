// 내 여행: 저장 구조와 다루는 함수 (화면과 분리해 시험할 수 있게)
// 기기 안(localStorage)에만 둔다. 서버로 보내지 않는다.

export const KEY = 'jrmap.trip.v1'; // 열쇠는 그대로 둔다. 판은 저장 내용 안의 v로 (공항 설계 7-6)
export const VERSION = 2; // 2판: 공항 항목, 공항이 끝점인 경로
export const FORMAT = 'jrmap-trip';
export const INBOX = 'inbox';
const MAX = { name: 60, label: 40, text: 300, tag: 20, days: 60, items: 400 };

const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const now = () => new Date().toISOString();

export function empty(name = '내 여행') {
  return { v: VERSION, name, updated: now(), days: [{ id: INBOX, label: '날짜 없음', date: '', items: [] }] };
}

// 역은 ID와 함께 일본어·한국어 이름을 둔다. 자료가 새 판으로 바뀌어 ID가 달라져도 이름으로 다시 이을 수 있게.
export const stationRef = (s) => ({ id: String(s.id), ja: str(s.ja, 40), ko: str(s.ko, 40) });
// 공항은 ICAO 코드 (예: RJFF)
const ICAO = /^[A-Z]{4}$/;
const TERMS = ['I', 'D', '1', '2', '3', 'M'];
export const airportRef = (a) => ({ id: String(a.id), ja: str(a.ja, 40), ko: str(a.ko, 40) });
// 경로 끝점: 역이거나 공항 (id가 a:RJFF, 고른 터미널 t)
export const isAirportEnd = (r) => String(r?.id ?? '').startsWith('a:');
export const endRef = (r) => (isAirportEnd(r) ? { ...stationRef(r), t: TERMS.includes(r.t) ? r.t : '' } : stationRef(r));
const sameEnd = (x, r) => x.id === String(r.id) && (x.t || '') === (isAirportEnd(r) && TERMS.includes(r.t) ? r.t : '');

function touch(trip) { trip.updated = now(); return trip; }
function day(trip, dayId) { return trip.days.find((d) => d.id === dayId) || trip.days[0]; }
function count(trip) { return trip.days.reduce((n, d) => n + d.items.length, 0); }
function findItem(trip, itemId) {
  for (const d of trip.days) { const i = d.items.findIndex((x) => x.id === itemId); if (i >= 0) return [d, i]; }
  return [null, -1];
}

// 같은 날에 같은 역이나 같은 경로가 이미 있으면 다시 넣지 않는다 (false를 돌려준다)
export function addStation(trip, s, dayId = INBOX) {
  const d = day(trip, dayId);
  if (d.items.some((x) => x.kind === 'station' && x.st.id === String(s.id))) return false;
  if (count(trip) >= MAX.items) return false;
  d.items.push({ id: uid(), kind: 'station', st: stationRef(s) });
  touch(trip);
  return true;
}

export function addRoute(trip, a, b, dayId = INBOX) {
  const d = day(trip, dayId);
  if (d.items.some((x) => x.kind === 'route' && sameEnd(x.from, a) && sameEnd(x.to, b))) return false;
  if (count(trip) >= MAX.items) return false;
  d.items.push({ id: uid(), kind: 'route', from: endRef(a), to: endRef(b) });
  touch(trip);
  return true;
}

// 공항 항목. 같은 날에 같은 공항은 한 번만 (역과 같은 규칙)
export function addAirport(trip, a, dayId = INBOX) {
  if (!ICAO.test(String(a?.id))) return false;
  const d = day(trip, dayId);
  if (d.items.some((x) => x.kind === 'airport' && x.ap.id === a.id)) return false;
  if (count(trip) >= MAX.items) return false;
  d.items.push({ id: uid(), kind: 'airport', ap: airportRef(a) });
  touch(trip);
  return true;
}

export function addNote(trip, text, tag = '', dayId = INBOX) {
  const t = str(text, MAX.text);
  if (!t || count(trip) >= MAX.items) return false;
  day(trip, dayId).items.push({ id: uid(), kind: 'note', text: t, tag: str(tag, MAX.tag) });
  touch(trip);
  return true;
}

export function addDay(trip, label, date = '') {
  if (trip.days.length >= MAX.days) return null;
  const n = trip.days.length;
  const d = { id: uid(), label: str(label, MAX.label) || `${n}일차`, date: isDate(date) ? date : '', items: [] };
  trip.days.push(d);
  touch(trip);
  return d.id;
}

export function editDay(trip, dayId, { label, date } = {}) {
  const d = trip.days.find((x) => x.id === dayId);
  if (!d) return false;
  if (label != null) d.label = str(label, MAX.label) || d.label;
  if (date != null) d.date = isDate(date) ? date : '';
  touch(trip);
  return true;
}

// 날을 지우면 그날 항목은 "날짜 없음"으로 옮긴다. 날짜 없음 칸은 지우지 않는다.
export function removeDay(trip, dayId) {
  if (dayId === INBOX) return false;
  const i = trip.days.findIndex((x) => x.id === dayId);
  if (i < 0) return false;
  const [d] = trip.days.splice(i, 1);
  trip.days[0].items.push(...d.items);
  touch(trip);
  return true;
}

export function removeItem(trip, itemId) {
  const [d, i] = findItem(trip, itemId);
  if (!d) return false;
  d.items.splice(i, 1);
  touch(trip);
  return true;
}

export function editNote(trip, itemId, { text, tag } = {}) {
  const [d, i] = findItem(trip, itemId);
  if (!d || d.items[i].kind !== 'note') return false;
  if (text != null) d.items[i].text = str(text, MAX.text) || d.items[i].text;
  if (tag != null) d.items[i].tag = str(tag, MAX.tag);
  touch(trip);
  return true;
}

// 위(-1)·아래(+1)로 한 칸. 칸 끝을 넘으면 옆 날로 넘어가지 않고 그대로 둔다.
export function moveItem(trip, itemId, delta) {
  const [d, i] = findItem(trip, itemId);
  const j = i + delta;
  if (!d || j < 0 || j >= d.items.length) return false;
  [d.items[i], d.items[j]] = [d.items[j], d.items[i]];
  touch(trip);
  return true;
}

export function moveToDay(trip, itemId, dayId) {
  const [d, i] = findItem(trip, itemId);
  const to = trip.days.find((x) => x.id === dayId);
  if (!d || !to || to === d) return false;
  to.items.push(...d.items.splice(i, 1));
  touch(trip);
  return true;
}

export function rename(trip, name) {
  trip.name = str(name, MAX.name) || '내 여행';
  touch(trip);
}

// ---------- 파일로 내보내기·가져오기 ----------
export function toFile(trip) {
  return JSON.stringify({ format: FORMAT, v: VERSION, exported: now(), trip: clean(trip) }, null, 2);
}

// 파일 내용을 읽어 확인한 여행을 돌려준다. 모르는 칸은 버린다.
// byId(역 ID → 역)와 byJa(일본어 이름 → 역 목록)가 있으면, ID가 없어진 역을 이름으로 다시 잇는다.
// 공항은 apById(ICAO → 공항)로 찾고, 없으면 일본어 이름으로 찾는다. 1판과 2판 파일을 읽는다.
export function fromFile(text, { byId, byJa, apById } = {}) {
  let o;
  try { o = JSON.parse(text); } catch { throw new Error('JSON 파일이 아닙니다'); }
  if (!o || o.format !== FORMAT || !o.trip) throw new Error('내 여행 파일이 아닙니다');
  if (o.v !== 1 && o.v !== 2) throw new Error('이 앱이 모르는 판의 파일입니다');
  const unresolved = [];
  const apByJa = apById ? new Map([...apById.values()].map((a) => [a.ja, a])) : null;
  // 공항 찾기: ICAO, 그다음 일본어 이름. 못 찾으면 찾지 못한 항목에 올린다
  const findAp = (r) => {
    const ref = airportRef({ id: str(String(r.id ?? ''), 4), ja: r.ja, ko: r.ko });
    if (!ICAO.test(ref.id) && !ref.ja) return null;
    if (!apById || apById.has(ref.id)) return ICAO.test(ref.id) ? ref : null;
    const a = apByJa.get(ref.ja);
    if (a) return airportRef(a);
    unresolved.push(ref.ko || ref.ja || ref.id);
    return ICAO.test(ref.id) ? ref : null;
  };
  const fixAp = (r) => (r && typeof r === 'object' ? findAp(r) : null);
  const fix = (r) => {
    if (!r || typeof r !== 'object') return null;
    if (isAirportEnd(r)) {
      const ap = findAp({ ...r, id: String(r.id).slice(2) });
      return ap ? endRef({ ...ap, id: `a:${ap.id}`, t: r.t }) : null;
    }
    const ref = stationRef({ id: str(String(r.id ?? ''), 12), ja: r.ja, ko: r.ko });
    if (!byId || byId.has(ref.id)) return ref;
    const cand = byJa?.get(ref.ja);
    if (cand?.length === 1) return stationRef(cand[0]);
    unresolved.push(ref.ko || ref.ja || ref.id);
    return ref;
  };
  const trip = clean(o.trip, fix, fixAp);
  return { trip, unresolved };
}

const defaultFix = (r) => {
  if (!r || typeof r !== 'object') return null;
  if (isAirportEnd(r)) return ICAO.test(String(r.id).slice(2)) ? endRef(r) : null;
  return stationRef(r);
};
const defaultFixAp = (r) => (r && typeof r === 'object' && ICAO.test(String(r.id)) ? airportRef(r) : null);

function clean(t, fix = defaultFix, fixAp = defaultFixAp) {
  const out = empty(str(t?.name, MAX.name) || '내 여행');
  out.updated = typeof t?.updated === 'string' ? t.updated.slice(0, 30) : now();
  const days = Array.isArray(t?.days) ? t.days.slice(0, MAX.days) : [];
  let total = 0;
  const seen = new Set([INBOX]);
  for (const d of days) {
    if (!d || typeof d !== 'object') continue;
    let target;
    if (d.id === INBOX) target = out.days[0];
    else {
      let id = str(d.id, 20) || uid();
      if (seen.has(id)) id = uid();
      seen.add(id);
      target = { id, label: str(d.label, MAX.label) || `${out.days.length}일차`, date: isDate(d.date) ? d.date : '', items: [] };
      out.days.push(target);
    }
    for (const x of Array.isArray(d.items) ? d.items : []) {
      if (total >= MAX.items || !x || typeof x !== 'object') continue;
      const id = str(x.id, 20) || uid();
      let item = null;
      if (x.kind === 'station') { const st = isAirportEnd(x.st) ? null : fix(x.st); if (st?.id) item = { id, kind: 'station', st }; }
      else if (x.kind === 'airport') { const ap = fixAp(x.ap); if (ap?.id) item = { id, kind: 'airport', ap }; }
      else if (x.kind === 'route') { const a = fix(x.from), b = fix(x.to); if (a?.id && b?.id) item = { id, kind: 'route', from: a, to: b }; }
      else if (x.kind === 'note') { const text = str(x.text, MAX.text); if (text) item = { id, kind: 'note', text, tag: str(x.tag, MAX.tag) }; }
      if (item) { target.items.push(item); total++; }
    }
  }
  return out;
}

function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }

// ---------- 기기 저장 ----------
export function load(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return empty();
    const o = JSON.parse(raw);
    return clean(o);
  } catch { return empty(); }
}

export function save(trip, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY, JSON.stringify(trip)); return true; } catch { return false; }
}
