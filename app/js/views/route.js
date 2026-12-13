// 경로 찾기 (설계 8-7). 시간은 보여 주지 않고 갈아타기, 정거장 수, 거리만.
import { loadGraph } from '../core/store.js';
import { buildGraph, findRoutes } from '../core/graph.js';
import { lineColor, isDark } from '../core/classes.js';
import { searchBox } from '../ui/search.js';
import { h, toast } from '../ui/dom.js';
import { go } from '../router.js';

let Gp = null;
function getGraph(data) {
  if (!Gp) Gp = loadGraph().then((g) => buildGraph(g, data.lines, data.stations)).catch((e) => { Gp = null; throw e; });
  return Gp;
}

export const DISCLAIMER = '이 경로는 시간표, 운임, 급행 여부를 반영하지 않은 대략적인 길입니다. 실제 열차는 철도회사나 환승 안내 앱에서 확인하세요.';

export async function renderRoute(data, params, { draw }) {
  const { stations, lines, byId } = data;
  const from = params.from && byId.get(params.from);
  const to = params.to && byId.get(params.to);
  const q = (over) => ({ from: params.from, to: params.to, ns: params.ns ? '1' : null, ...over });

  const fBox = h('div', { class: 'search' });
  const tBox = h('div', { class: 'search' });
  searchBox(fBox, { placeholder: '출발역', label: '출발역', stationsOnly: true, keepText: true, value: from?.ko, onPick: (it) => go('route', q({ from: stations[it.i].id })) });
  searchBox(tBox, { placeholder: '도착역', label: '도착역', stationsOnly: true, keepText: true, value: to?.ko, onPick: (it) => go('route', q({ to: stations[it.i].id })) });
  const nodes = [
    h('h2', { style: { margin: '2px 0 6px', fontSize: '20px' } }, '경로 찾기'),
    h('div', { class: 'rt-form' },
      h('div', { class: 'fields' }, fBox, tBox),
      h('button', { class: 'swap', 'aria-label': '출발과 도착 바꾸기', title: '바꾸기', onclick: () => go('route', q({ from: params.to, to: params.from })) }, '⇅')),
    h('label', { class: 'rt-opt' }, h('input', { type: 'checkbox', checked: params.ns || null, onchange: (e) => go('route', q({ ns: e.target.checked ? '1' : null })) }), '신칸센 빼고 찾기'),
  ];
  if (!from || !to) {
    draw(null);
    nodes.push(h('p', { class: 'note' }, '출발역과 도착역을 고르세요. 지도에서 역을 누르고 "여기서 출발", "여기로 도착"을 눌러도 됩니다.'));
    return nodes;
  }
  let G;
  try { G = await getGraph(data); } catch {
    nodes.push(h('p', { class: 'note' }, '경로 자료를 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.'));
    return nodes;
  }
  const routes = findRoutes(G, from.i, to.i, { noShinkansen: params.ns });
  if (!routes.length) {
    draw(null);
    const same = G.twins(from.i).includes(to.i);
    nodes.push(h('div', { class: 'rt-card' }, h('h3', {}, `${from.ko} → ${to.ko}`),
      h('p', {}, same ? '같은 역입니다.' : '철도로는 이어지지 않습니다. 섬 사이를 건너거나, 이 자료에 없는 교통편(배, 비행기, 버스)이 필요한 구간입니다.')));
    return nodes;
  }
  const cards = routes.map((r, n) => routeCard(data, r, n, routes.length, from, to));
  const select = (n) => { cards.forEach((c, k) => c.setAttribute('aria-current', String(k === n))); draw(routes[n]); };
  cards.forEach((c, n) => c.addEventListener('click', (e) => { if (!e.target.closest('a,button')) select(n); }));
  nodes.push(...cards);
  nodes.push(h('div', { class: 'row' },
    h('button', { class: 'btn', onclick: () => share() }, '주소 복사해서 공유'),
    h('button', { class: 'btn', onclick: () => import('./trip.js').then((m) => m.addRoute(from, to)).then((ok) => toast(ok ? '내 여행에 경로를 담았습니다' : '이미 담긴 경로입니다')) }, '내 여행에 담기')));
  nodes.push(h('p', { class: 'disclaimer' }, DISCLAIMER, ' 정거장 수는 그 노선의 모든 역에 선다고 보고 센 수이고, 거리는 선로를 따라 어림한 값입니다.'));
  select(0);
  return nodes;
}

function routeCard(data, r, n, total, from, to) {
  const { stations, lines } = data;
  const dark = isDark();
  const title = total > 1 ? (n === 0 ? '빠를 것 같은 길' : '덜 갈아타는 길') : '추천 경로';
  const items = [];
  let first = true;
  for (const leg of r.legs) {
    if (leg.type === 'ride') {
      const L = lines[leg.line];
      const a = leg.stations[0], b = leg.stations.at(-1);
      if (first) items.push(h('li', { class: 'stop' }, stations[a].ko, ' ', h('span', { class: 'jp', lang: 'ja', style: { fontWeight: 400, color: 'var(--sub)', fontSize: '13px' } }, stations[a].ja)));
      items.push(h('li', { class: 'ride', '--c': lineColor(L, dark) },
        h('b', {}, L.ko), L.opKo ? ` (${L.opKo})` : '', ` · ${leg.stations.length - 1} 정거장`, leg.through ? ' · 앞 노선에서 그대로 이어 달림' : '',
        h('br'), `${direction(L, leg.stations, stations)} · 약 ${Math.round(leg.km)}km`));
      items.push(h('li', { class: 'stop' }, stations[b].ko, ' ', h('span', { class: 'jp', lang: 'ja', style: { fontWeight: 400, color: 'var(--sub)', fontSize: '13px' } }, stations[b].ja)));
    } else {
      if (first) items.push(h('li', { class: 'stop' }, stations[leg.from].ko));
      items.push(h('li', { class: 'walk' }, `걸어서 갈아타기 · 약 ${Math.round(leg.m / 10) * 10}m`));
      items.push(h('li', { class: 'stop' }, stations[leg.to].ko));
    }
    first = false;
  }
  // 같은 역이 겹쳐 나오면 하나로
  const clean = items.filter((li, k) => !(li.className === 'stop' && items[k - 1]?.className === 'stop'));
  return h('section', { class: 'rt-card', tabindex: '0', 'aria-label': title },
    h('h3', {}, `${title}: ${from.ko} → ${to.ko}`),
    h('p', { class: 'rt-sum' }, `갈아타기 ${r.transfers}번 · 정거장 ${r.stops}개 · 약 ${Math.round(r.km)}km`),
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
