// 첫 화면: 전국 실제 지도와 도시별 쉬운 노선도 중에서 고른다 (설계 8-3)
// 지도 라이브러리는 불러오지 않는다. 미리보기 그림은 가공할 때 만든 SVG.
import { h } from '../ui/dom.js';
import { searchBox } from '../ui/search.js';
import { fetchJSON, dataUrl, local, loadCore } from '../core/store.js';
import { go } from '../router.js';

let svgText = null;
async function preview() {
  if (svgText == null) {
    try { svgText = await (await fetch(dataUrl('preview.svg'))).text(); } catch { svgText = ''; }
  }
  const box = h('div', { class: 'preview', 'aria-hidden': 'true' });
  box.innerHTML = svgText; // 이 저장소가 만든 파일만 넣는다
  return box;
}

async function cities() {
  try { return (await fetchJSON('cities/index.json')).cities || []; } catch { return []; }
}

function lastView() {
  const last = local.get('jrmap.last.v1');
  if (typeof last !== 'string' || !/^#\/(map|route|city)\b/.test(last)) return null;
  const what = last.startsWith('#/route') ? '경로 찾기' : last.startsWith('#/city') ? '쉬운 노선도' : '전국 지도';
  return h('a', { class: 'resume', href: last }, h('span', {}, '이어 보기'), h('small', {}, `지난번에 보던 ${what}`));
}

export async function show(root) {
  const [svg, list, meta] = await Promise.all([preview(), cities(), fetchJSON('meta.json').catch(() => null)]);
  const search = h('div', { class: 'search home-search' });
  searchBox(search, {
    label: '역, 노선, 공항 이름으로 찾기',
    placeholder: '역·공항 이름으로 찾기 (한글, 일본어, 영어)',
    onPick: (it) => (it.t === 's' ? loadCore().then((d) => go('map', { s: d.stations[it.i].id }))
      : it.t === 'a' ? loadCore().then((d) => go('map', { a: d.airports[it.i].id }))
        : go('map', { l: it.i })),
  });
  const cityCard = list.length
    ? h('section', { class: 'card city-card' },
        h('h2', {}, '도시별 쉬운 노선도'),
        h('p', { class: 'sub' }, '여행자가 많이 타는 노선만 골라 간단하게 그린 그림'),
        h('div', { class: 'city-list' }, ...list.map((c) => h('a', { class: 'btn', href: `#/city/${c.id}` }, c.ko))))
    : h('section', { class: 'card city-card off' },
        h('h2', {}, '도시별 쉬운 노선도'),
        h('p', { class: 'sub' }, '도쿄부터 준비 중입니다'));
  const asOf = meta?.asOf;
  root.replaceChildren(h('div', { class: 'homepage' },
    h('header', { class: 'home-head' },
      h('h1', { 'data-service-name': '' }, '일본 철도 노선도'),
      h('p', { class: 'sub' }, '일본 전철, 한글로 보기')),
    search,
    lastView() || '',
    h('a', { class: 'card map-card', href: '#/map' },
      h('div', {}, h('h2', {}, '전국 실제 지도'), h('p', { class: 'sub' }, '일본 전체 철도를 실제 위치대로. 신칸센부터 동네 전철까지')),
      svg),
    cityCard,
    h('nav', { class: 'home-links', 'aria-label': '다른 화면' },
      h('a', { href: '#/route' }, '경로 찾기'), h('a', { href: '#/trip' }, '내 여행'), h('a', { href: '#/about' }, '안내·출처')),
    h('p', { class: 'home-foot' },
      asOf ? `자료: 국토교통성 국토수치정보 철도 데이터 (역 ${asOf.stations}, 선로 ${asOf.tracks}) · 가공 ${meta.version}` : '',
      h('br'), '공식 서비스가 아닙니다. 출발 전에 철도회사 안내를 확인하세요.')));
}
