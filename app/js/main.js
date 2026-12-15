import { parseHash, go } from './router.js';
import { searchBox } from './ui/search.js';
import { loadCore, local } from './core/store.js';
import { applyTheme, savedTheme, wireThemeButtons } from './core/theme.js';

applyTheme(savedTheme()); // 머리의 작은 스크립트가 이미 걸었지만, 주소창 색까지 맞춘다
wireThemeButtons(document.querySelectorAll('[data-theme-pick]'));

const views = {
  home: document.getElementById('v-home'),
  map: document.getElementById('v-map'),
  city: document.getElementById('v-city'),
  page: document.getElementById('v-page'),
};
let current = null;

function showView(name) {
  for (const [k, el] of Object.entries(views)) el.hidden = k !== name;
  current = name;
}

async function route() {
  const { parts, query } = parseHash();
  const [head, sub] = parts;
  document.querySelector('.bar .search').hidden = !head; // 첫 화면은 자기 검색창이 있음
  try {
    if (!head) {
      showView('home');
      (await import('./views/home.js')).show(views.home);
    } else if (head === 'map' || head === 'route') {
      showView('map');
      local.set('jrmap.last.v1', location.hash);
      const m = await import('./views/map.js');
      if (head === 'map') m.showMap(views.map, { s: query.get('s'), l: query.get('l'), a: query.get('a') });
      else m.showRoute(views.map, { from: query.get('from'), to: query.get('to'), ft: query.get('ft'), tt: query.get('tt'), ns: query.get('ns') === '1' });
    } else if (head === 'city') {
      showView('city');
      if (sub) local.set('jrmap.last.v1', location.hash);
      (await import('./views/city.js')).show(views.city, sub, query);
    } else if (head === 'trip') {
      showView('page');
      (await import('./views/trip.js')).show(views.page, query);
    } else if (head === 'about') {
      showView('page');
      (await import('./views/about.js')).show(views.page);
    } else {
      go('');
    }
  } catch (e) {
    console.error(e);
    showView('page');
    views.page.innerHTML = '';
    const p = document.createElement('div');
    p.className = 'page';
    p.innerHTML = '<h1>화면을 열지 못했습니다</h1><p class="sub">자료를 불러오는 중 문제가 생겼습니다. 인터넷 연결을 확인하고 새로 고쳐 주세요.</p>';
    views.page.append(p);
  }
}

searchBox(document.getElementById('topsearch'), {
  onPick: (it) => (it.t === 's' ? loadCore().then((d) => go('map', { s: d.stations[it.i].id }))
    : it.t === 'a' ? loadCore().then((d) => go('map', { a: d.airports[it.i].id }))
      : go('map', { l: it.i })),
});

addEventListener('hashchange', route);
route();
