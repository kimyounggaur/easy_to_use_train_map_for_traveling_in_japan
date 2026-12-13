// 내 여행: 역·공항·경로·메모를 날짜별로 모아 두는 화면. 기기 안에만 저장한다.
import { h, toast } from '../ui/dom.js';
import { loadCore } from '../core/store.js';
import * as T from '../core/trip.js';

let root = null;
let trip = null;
let pendingImport = null; // 가져온 파일을 바꾸기 전에 한 번 확인

const commit = () => { T.save(trip); draw(); };

// ---------- 다른 화면의 "내 여행에 담기" ----------
export async function addStation(s) {
  if (!s) throw new Error('역이 없습니다');
  const t = T.load();
  const added = T.addStation(t, s);
  T.save(t);
  if (!added) toast(`${s.ko}역은 이미 담겨 있습니다`);
  return added;
}

// 공항 (공항 설계 7-6). a: 공항 자료의 공항 { id: ICAO, ja, ko }
export async function addAirport(a) {
  if (!a) throw new Error('공항이 없습니다');
  const t = T.load();
  const added = T.addAirport(t, a);
  T.save(t);
  return added;
}

export async function addRoute(from, to) {
  const { byId } = await loadCore();
  const pick = (x) => (x && typeof x === 'object' ? byId.get(x.id) || x : byId.get(x));
  const a = pick(from), b = pick(to);
  if (!a || !b) throw new Error('역을 찾지 못했습니다');
  const t = T.load();
  const added = T.addRoute(t, a, b);
  T.save(t);
  return added;
}

// ---------- 화면 ----------
export function show(el) {
  root = el;
  trip = T.load();
  pendingImport = null;
  draw();
}

function draw() {
  const total = trip.days.reduce((n, d) => n + d.items.length, 0);
  const nameInput = h('input', { class: 'trip-name', value: trip.name, 'aria-label': '여행 이름', maxlength: 60, onchange: (e) => { T.rename(trip, e.target.value); commit(); } });
  root.replaceChildren(h('div', { class: 'page trip' },
    h('h1', {}, '내 여행'),
    h('p', { class: 'sub' }, '역이나 공항 화면, 경로 결과에서 "내 여행에 담기"를 누르면 여기에 모입니다. 이 기기 안에만 저장되고 어디로도 보내지 않습니다.'),
    h('label', { class: 'trip-label' }, '여행 이름', nameInput),
    pendingImport ? importConfirm() : null,
    total === 0 && trip.days.length === 1 && !pendingImport ? emptyState() : null,
    trip.days.map((d) => daySection(d)),
    h('div', { class: 'row trip-actions' },
      h('button', { class: 'btn', onclick: () => { T.addDay(trip, `${trip.days.length}일차`); commit(); } }, '날 추가'),
      h('button', { class: 'btn', onclick: exportFile, disabled: total === 0 || null }, '파일로 내보내기'),
      h('label', { class: 'btn file' }, '파일 가져오기', h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importFile })),
    ),
    total ? h('div', { class: 'row' }, clearButton()) : null,
  ));
}

function emptyState() {
  return h('div', { class: 'trip-empty' },
    h('p', {}, '아직 담은 것이 없습니다.'),
    h('div', { class: 'row' },
      h('a', { class: 'btn primary', href: '#/map' }, '전국 지도에서 역 고르기'),
      h('a', { class: 'btn', href: '#/route' }, '경로 찾기')));
}

function daySection(d) {
  const isInbox = d.id === T.INBOX;
  const head = isInbox
    ? h('div', { class: 'day-head' }, h('h2', {}, '날짜 없음'), h('span', { class: 'm' }, '담은 것이 먼저 여기로 옵니다'))
    : h('div', { class: 'day-head' },
      h('input', { class: 'day-label', value: d.label, 'aria-label': '날 이름', maxlength: 40, onchange: (e) => { T.editDay(trip, d.id, { label: e.target.value }); commit(); } }),
      h('input', { type: 'date', class: 'day-date', value: d.date, 'aria-label': `${d.label} 날짜`, onchange: (e) => { T.editDay(trip, d.id, { date: e.target.value }); commit(); } }),
      h('button', { class: 'icon', 'aria-label': `${d.label} 지우기`, title: '이 날 지우기 (항목은 날짜 없음으로 옮김)', onclick: () => { T.removeDay(trip, d.id); commit(); } }, '×'));
  const noteText = h('input', { placeholder: '메모 (예: 센소지 둘러보기)', 'aria-label': '메모', maxlength: 300 });
  const addNote = () => { if (T.addNote(trip, noteText.value, '', d.id)) commit(); else noteText.focus(); };
  noteText.addEventListener('keydown', (e) => { if (e.key === 'Enter') addNote(); });
  return h('section', { class: 'day' + (isInbox ? ' inbox' : '') },
    head,
    d.items.length ? h('ol', { class: 'items' }, d.items.map((x, i) => itemRow(x, i, d))) : (isInbox ? null : h('p', { class: 'm' }, '비어 있습니다. 날짜 없음에서 옮기거나 메모를 적으세요.')),
    h('div', { class: 'note-add' }, noteText, h('button', { class: 'btn', onclick: addNote }, '메모 담기')));
}

function itemRow(x, i, d) {
  let body;
  if (x.kind === 'station') {
    body = h('a', { href: `#/map?s=${encodeURIComponent(x.st.id)}` }, h('b', {}, x.st.ko || x.st.ja), ' ', h('span', { class: 'jp', lang: 'ja' }, x.st.ja));
  } else if (x.kind === 'airport') {
    body = h('span', {}, h('b', {}, h('span', { class: 'ap-mark', 'aria-hidden': 'true' }, '✈ '), x.ap.ko || x.ap.ja), ' ', h('span', { class: 'jp', lang: 'ja' }, x.ap.ja),
      h('span', { class: 'ap-acts' },
        h('a', { href: `#/map?a=${encodeURIComponent(x.ap.id)}` }, '지도에서 보기'),
        h('a', { href: `#/route?from=${encodeURIComponent(`a:${x.ap.id}`)}` }, '여기서 출발')));
  } else if (x.kind === 'route') {
    const q = new URLSearchParams({ from: x.from.id, to: x.to.id });
    if (x.from.t) q.set('ft', x.from.t);
    if (x.to.t) q.set('tt', x.to.t);
    const end = (r) => `${T.isAirportEnd(r) ? '✈ ' : ''}${r.ko || r.ja}`;
    body = h('a', { href: `#/route?${q}` }, h('b', {}, `${end(x.from)} → ${end(x.to)}`), h('span', { class: 'm' }, ' 경로 보기'));
  } else {
    body = h('span', { class: 'note-text' }, x.text);
  }
  const kind = { station: '역', airport: '공항', route: '경로', note: '메모' }[x.kind];
  const move = trip.days.length > 1
    ? h('select', { 'aria-label': '다른 날로 옮기기', onchange: (e) => { if (e.target.value) { T.moveToDay(trip, x.id, e.target.value); commit(); } } },
      h('option', { value: '' }, '옮기기'),
      trip.days.filter((o) => o.id !== d.id).map((o) => h('option', { value: o.id }, o.id === T.INBOX ? '날짜 없음' : o.label)))
    : null;
  return h('li', { class: 'item k-' + x.kind },
    h('span', { class: 'kind' }, kind),
    h('div', { class: 'what' }, body),
    h('div', { class: 'tools' },
      h('button', { class: 'icon', 'aria-label': '위로', disabled: i === 0 || null, onclick: () => { T.moveItem(trip, x.id, -1); commit(); } }, '↑'),
      h('button', { class: 'icon', 'aria-label': '아래로', disabled: i === d.items.length - 1 || null, onclick: () => { T.moveItem(trip, x.id, 1); commit(); } }, '↓'),
      move,
      h('button', { class: 'icon', 'aria-label': '지우기', onclick: () => { T.removeItem(trip, x.id); commit(); } }, '×')));
}

function clearButton() {
  let armed = false;
  const b = h('button', { class: 'btn danger', onclick: () => {
    if (!armed) { armed = true; b.textContent = '한 번 더 누르면 모두 지웁니다'; setTimeout(() => { armed = false; b.textContent = '모두 지우기'; }, 4000); return; }
    trip = T.empty(); commit(); toast('모두 지웠습니다');
  } }, '모두 지우기');
  return b;
}

function exportFile() {
  const blob = new Blob([T.toFile(trip)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `${(trip.name || '내 여행').replace(/[\\/:*?"<>|]/g, '_')}.json` });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function importFile(e) {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > 1_000_000) { toast('파일이 너무 큽니다'); return; }
  try {
    const { stations, byId, apById } = await loadCore();
    const byJa = new Map();
    for (const s of stations) { if (!byJa.has(s.ja)) byJa.set(s.ja, []); byJa.get(s.ja).push(s); }
    pendingImport = T.fromFile(await f.text(), { byId, byJa, apById });
    draw();
  } catch (err) {
    toast(err.message || '파일을 읽지 못했습니다');
  }
}

function importConfirm() {
  const { trip: t, unresolved } = pendingImport;
  const n = t.days.reduce((k, d) => k + d.items.length, 0);
  return h('div', { class: 'trip-import' },
    h('p', {}, `"${t.name}" 파일에 날 ${t.days.length - 1}개, 항목 ${n}개가 있습니다. 지금 내 여행을 이 내용으로 바꿀까요?`),
    unresolved.length ? h('p', { class: 'm' }, `지금 자료에서 찾지 못한 역이나 공항: ${unresolved.slice(0, 5).join(', ')}${unresolved.length > 5 ? ' 외' : ''}`) : null,
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => { trip = t; pendingImport = null; commit(); toast('가져왔습니다'); } }, '바꾸기'),
      h('button', { class: 'btn', onclick: () => { pendingImport = null; draw(); } }, '그만두기')));
}
