// 경로 찾기 (설계 8-7). 시간은 보여 주지 않고 갈아타기, 정거장 수, 거리만.
// 출발과 도착에는 역 말고 공항도 올 수 있다 (공항 설계 7-4): 주소 값 a:ICAO, 터미널은 ft, tt.
import { loadGraph } from '../core/store.js';
import { buildGraph } from '../core/graph.js';
import { lineColor, isDark } from '../core/classes.js';
import { endpoint, bestRoutes, segText, airportValue } from '../core/airports.js';
import { searchBox } from '../ui/search.js';
import { h, toast } from '../ui/dom.js';
import { go } from '../router.js';

let Gp = null;
function getGraph(data) {
  if (!Gp) Gp = loadGraph().then((g) => buildGraph(g, data.lines, data.stations)).catch((e) => { Gp = null; throw e; });
  return Gp;
}

export const DISCLAIMER = '이 경로는 시간표, 운임, 급행 여부를 반영하지 않은 대략적인 길입니다. 실제 열차는 철도회사나 환승 안내 앱에서 확인하세요.';
export const AIRPORT_NOTE = '공항 버스와 셔틀의 분은 공항 안내에 적힌 대략의 값입니다.';

// 끝점 이름: 공항이고 터미널이 여럿이면 터미널을 괄호로
const epName = (ep) => (ep.type === 'airport' && ep.ap.terms.length > 1 ? `${ep.ko} (${ep.term.ko})` : ep.ko);
// 내 여행에 담을 끝점
export const epRef = (ep) => (ep.type === 'airport' ? { id: ep.id, ja: ep.ja, ko: ep.ko, t: ep.ap.terms.length > 1 ? ep.term.key : '' } : ep.st);

export async function renderRoute(data, params, { draw }) {
  const { stations } = data;
  const from = endpoint(data, params.from, params.ft);
  const to = endpoint(data, params.to, params.tt);
  const q = (over) => ({ from: params.from, to: params.to, ft: params.ft || null, tt: params.tt || null, ns: params.ns ? '1' : null, ...over });
  const pickValue = (it) => (it.t === 'a' ? airportValue(data.airports[it.i]) : stations[it.i].id);

  const fBox = h('div', { class: 'search' });
  const tBox = h('div', { class: 'search' });
  searchBox(fBox, { placeholder: '출발역 또는 공항', label: '출발역 또는 공항', kinds: ['s', 'a'], keepText: true, value: from?.ko, onPick: (it) => go('route', q({ from: pickValue(it), ft: null })) });
  searchBox(tBox, { placeholder: '도착역 또는 공항', label: '도착역 또는 공항', kinds: ['s', 'a'], keepText: true, value: to?.ko, onPick: (it) => go('route', q({ to: pickValue(it), tt: null })) });
  const nodes = [
    h('h2', { style: { margin: '2px 0 6px', fontSize: '20px' } }, '경로 찾기'),
    h('div', { class: 'rt-form' },
      h('div', { class: 'fields' }, fBox, termRow(from, 'ft', q), tBox, termRow(to, 'tt', q)),
      h('button', { class: 'swap', 'aria-label': '출발과 도착 바꾸기', title: '바꾸기', onclick: () => go('route', q({ from: params.to, to: params.from, ft: params.tt || null, tt: params.ft || null })) }, '⇅')),
    h('label', { class: 'rt-opt' }, h('input', { type: 'checkbox', checked: params.ns || null, onchange: (e) => go('route', q({ ns: e.target.checked ? '1' : null })) }), '신칸센 빼고 찾기'),
  ];
  if (!from || !to) {
    draw(null);
    nodes.push(h('p', { class: 'note' }, '출발과 도착을 고르세요. 역이나 공항 이름을 쓰면 됩니다. 지도에서 역이나 공항을 누르고 "여기서 출발", "여기로 도착"을 눌러도 됩니다.'));
    return nodes;
  }
  let G;
  try { G = await getGraph(data); } catch {
    nodes.push(h('p', { class: 'note' }, '경로 자료를 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.'));
    return nodes;
  }
  const res = bestRoutes(G, data, from, to, { noShinkansen: params.ns });
  const routes = res.routes;
  if (!routes.length) {
    draw(null);
    const msg = {
      sameAirport: res.diffTerm ? ['같은 공항입니다.', '터미널 사이를 옮겨 가는 길은 이 앱에서 다루지 않습니다. 공항 안의 안내를 따르세요.'] : ['같은 공항입니다.'],
      island: ['이 공항이 있는 섬에는 전철이 없습니다.'],
      same: ['같은 역입니다.'],
    }[res.status] || ['철도로는 이어지지 않습니다. 섬 사이를 건너거나, 이 자료에 없는 교통편(배, 비행기, 버스)이 필요한 구간입니다.'];
    nodes.push(h('div', { class: 'rt-card' }, h('h3', {}, `${epName(from)} → ${epName(to)}`), ...msg.map((m) => h('p', {}, m))));
    return nodes;
  }
  const hasAirport = from.type === 'airport' || to.type === 'airport';
  const cards = routes.map((r, n) => routeCard(data, r, n, routes, from, to));
  const select = (n) => { cards.forEach((c, k) => c.setAttribute('aria-current', String(k === n))); draw(routes[n]); };
  cards.forEach((c, n) => c.addEventListener('click', (e) => { if (!e.target.closest('a,button')) select(n); }));
  nodes.push(...cards);
  nodes.push(h('div', { class: 'row' },
    h('button', { class: 'btn', onclick: () => share() }, '주소 복사해서 공유'),
    h('button', { class: 'btn', onclick: () => import('./trip.js').then((m) => m.addRoute(epRef(from), epRef(to))).then((ok) => toast(ok ? '내 여행에 경로를 담았습니다' : '이미 담긴 경로입니다')) }, '내 여행에 담기')));
  nodes.push(h('p', { class: 'disclaimer' }, DISCLAIMER, ' 정거장 수는 그 노선의 모든 역에 선다고 보고 센 수이고, 거리는 선로를 따라 어림한 값입니다.', hasAirport ? ` ${AIRPORT_NOTE}` : ''));
  select(0);
  return nodes;
}

// 공항 칸 밑 터미널 줄: [국제선] [국내선]. 터미널이 하나면 없음
function termRow(ep, key, q) {
  if (!ep || ep.type !== 'airport' || ep.ap.terms.length < 2) return null;
  return h('div', { class: 'term-row', role: 'group', 'aria-label': `${ep.ko} 터미널` },
    ...ep.ap.terms.map((t) => h('button', {
      class: 'chip', type: 'button', 'aria-pressed': String(t === ep.term),
      onclick: () => go('route', q({ [key]: t.key })),
    }, t.ko)));
}

// 공항 구간 한 줄: "✈ 후쿠오카공항 국제선 터미널" 다음 "무료 셔틀버스 · 약 10분 (공항 안내 기준)"
function airportItems(seg, atStart) {
  const multi = seg.ap.terms.length > 1;
  // 전철로 바로 이어지는 공항은 역 이름이 곧 공항 역이므로 따로 줄을 두지 않는다
  if (seg.mode === 'rail') return [];
  const stop = h('li', { class: 'stop ap-stop' }, `✈ ${seg.ap.ko}${multi ? ` ${seg.term.ko}` : ''}`);
  const road = seg.mode === 'bus' || seg.mode === 'taxi';
  const line = h('li', { class: `walk ap-seg${road ? ' road' : ''}` }, segText(seg),
    road && seg.ap.url ? [' ', h('a', { href: seg.ap.url, target: '_blank', rel: 'noopener' }, '공항 교통 안내 ↗')] : null);
  return atStart ? [stop, line] : [line, stop];
}

function routeCard(data, r, n, routes, from, to) {
  const { stations, lines } = data;
  const dark = isDark();
  const total = routes.length;
  const viaAirport = routes.some((x) => x.pre || x.post);
  const title = total < 2 ? '추천 경로' : n === 0 ? '빠를 것 같은 길'
    : !viaAirport || r.transfers < routes[0].transfers ? '덜 갈아타는 길' : '다른 길';
  const jp = (i) => h('span', { class: 'jp', lang: 'ja', style: { fontWeight: 400, color: 'var(--sub)', fontSize: '13px' } }, stations[i].ja);
  const stop = (i) => h('li', { class: 'stop' }, stations[i].ko, ' ', jp(i));
  const items = [];
  if (r.pre) items.push(...airportItems(r.pre, true), stop(r.pre.st));
  let first = !r.pre;
  for (const leg of r.legs) {
    if (leg.type === 'ride') {
      const L = lines[leg.line];
      const a = leg.stations[0], b = leg.stations.at(-1);
      if (first) items.push(stop(a));
      items.push(h('li', { class: 'ride', '--c': lineColor(L, dark) },
        h('b', {}, L.ko), L.opKo ? ` (${L.opKo})` : '', ` · ${leg.stations.length - 1} 정거장`, leg.through ? ' · 앞 노선에서 그대로 이어 달림' : '',
        h('br'), `${direction(L, leg.stations, stations)} · 약 ${Math.round(leg.km)}km`));
      items.push(stop(b));
    } else {
      if (first) items.push(h('li', { class: 'stop' }, stations[leg.from].ko));
      items.push(h('li', { class: 'walk' }, `걸어서 갈아타기 · 약 ${Math.round(leg.m / 10) * 10}m`));
      items.push(h('li', { class: 'stop' }, stations[leg.to].ko));
    }
    first = false;
  }
  if (r.post) {
    if (!r.legs.length && r.post.st !== r.pre?.st) items.push(stop(r.post.st));
    items.push(...airportItems(r.post, false));
  }
  // 같은 역이 겹쳐 나오면 하나로 (공항 줄은 남긴다)
  const clean = items.filter((li, k) => !(li.className === 'stop' && items[k - 1]?.className === 'stop' && items[k - 1].textContent === li.textContent));
  const sum = r.rail ? `갈아타기 ${r.transfers}번 · 정거장 ${r.stops}개 · 약 ${Math.round(r.km)}km` : (r.pre || r.post ? '전철을 타지 않는 길입니다.' : `갈아타기 ${r.transfers}번 · 정거장 ${r.stops}개 · 약 ${Math.round(r.km)}km`);
  return h('section', { class: 'rt-card', tabindex: '0', 'aria-label': title },
    h('h3', {}, `${title}: ${epName(from)} → ${epName(to)}`),
    h('p', { class: 'rt-sum' }, sum),
    h('ol', { class: 'rt-legs' }, clean));
}

// 타는 방향: 그 노선 역 차례의 끝 역 (고리 노선이면 다음 역)
function direction(L, legStations, stations) {
  const [a, b] = legStations;
  for (const seq of L.seqs) {
    const ia = seq.indexOf(a), ib = seq.indexOf(b);
    if (ia < 0 || ib < 0) continue;
    if (seq[0] === seq.at(-1)) break;
    const end = ib > ia ? seq.at(-1) : seq[0];
    return `${stations[end].ko} 방면`;
  }
  return `다음 역 ${stations[b].ko}`;
}

async function share() {
  try { await navigator.clipboard.writeText(location.href); toast('주소를 복사했습니다'); }
  catch { prompt('이 주소를 복사하세요', location.href); }
}
