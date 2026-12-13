// 역·노선 찾기 입력칸. 치는 대로 결과가 나오고, 화살표와 Enter로도 고를 수 있다.
import { h } from './dom.js';
import { loadCore } from '../core/store.js';
import { buildIndex, searchIndex, PREF_KO } from '../core/names.js';
import { lineColor, isDark } from '../core/classes.js';
import { kindLabel } from '../core/airports.js';

let indexP = null;
function getIndex() {
  if (!indexP) indexP = loadCore().then((data) => ({ data, index: buildIndex(data) }));
  return indexP;
}

let uid = 0;
// opts: placeholder, onPick(item: {t:'s'|'l'|'a', i}), kinds (보일 종류, 예: ['s', 'a']), stationsOnly (= kinds ['s']), value
export function searchBox(container, opts = {}) {
  const id = `sr${++uid}`;
  const input = h('input', {
    type: 'search', placeholder: opts.placeholder || '역·노선 찾기', autocomplete: 'off', spellcheck: 'false',
    role: 'combobox', 'aria-expanded': 'false', 'aria-controls': id, 'aria-autocomplete': 'list', 'aria-label': opts.label || opts.placeholder || '역 찾기',
  });
  const list = h('ul', { id, role: 'listbox', hidden: true });
  container.replaceChildren(input, list);
  if (opts.value) input.value = opts.value;
  let items = [];
  let active = -1;

  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
  const pick = (it) => {
    close();
    if (opts.keepText) input.value = it.label; else input.value = '';
    input.blur();
    opts.onPick?.(it);
  };
  const setActive = (n) => {
    active = n;
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === n)));
    if (n >= 0) { list.children[n]?.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', `${id}-${n}`); }
  };

  const run = async () => {
    const q = input.value;
    if (!q.trim()) { close(); return; }
    const { data, index } = await getIndex();
    if (q !== input.value) return;
    let hits = searchIndex(index, q);
    const kinds = opts.kinds || (opts.stationsOnly ? ['s'] : null);
    if (kinds) hits = hits.filter((x) => kinds.includes(x.t));
    const dark = isDark();
    items = hits.map((x) => {
      if (x.t === 's') {
        const s = data.stations[x.i];
        const lines = s.lines.slice(0, 2).map((l) => data.lines[l].ko).join(', ') + (s.lines.length > 2 ? ` 외 ${s.lines.length - 2}` : '');
        const pref = PREF_KO[data.meta.prefs?.[s.pref]] || '';
        return { t: 's', i: x.i, label: s.ko, el: [h('span', { class: 'two' }, h('span', {}, h('span', { class: 'k' }, s.ko), ' ', h('span', { class: 'm jp', lang: 'ja' }, s.ja)), h('span', { class: 'm' }, [pref, lines].filter(Boolean).join(' · ')))] };
      }
      if (x.t === 'a') {
        const a = data.airports[x.i];
        const sub = [a.iata, kindLabel(a.kind)].filter(Boolean).join(' · ');
        return { t: 'a', i: x.i, label: a.ko, el: [h('span', { class: 'ap-ic', 'aria-hidden': 'true' }, '✈'), h('span', { class: 'two' }, h('span', {}, h('span', { class: 'k' }, a.ko), ' ', h('span', { class: 'm jp', lang: 'ja' }, a.ja)), h('span', { class: 'm' }, sub)), h('span', { class: 'tag', style: { marginLeft: 'auto' } }, '공항')] };
      }
      const l = data.lines[x.i];
      return { t: 'l', i: x.i, label: l.ko, el: [h('span', { class: 'dot', '--c': lineColor(l, dark) }), h('span', { class: 'two' }, h('span', { class: 'k' }, l.ko), h('span', { class: 'm jp', lang: 'ja' }, `${l.ja}${l.opKo ? ` · ${l.opKo}` : ''}`)), h('span', { class: 'tag', style: { marginLeft: 'auto' } }, '노선')] };
    });
    list.replaceChildren(...(items.length ? items.map((it, n) => h('li', { id: `${id}-${n}`, role: 'option', 'aria-selected': 'false', onmousedown: (e) => { e.preventDefault(); pick(it); } }, it.el)) : [h('li', { class: 'empty', role: 'option', 'aria-disabled': 'true' }, (!kinds || kinds.includes('a') ? '찾는 역이나 공항이 없습니다' : '찾는 역이 없습니다') + '. 다르게 써 보세요 (예: 신주쿠, 新宿, shinjuku)')]));
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    setActive(items.length ? 0 : -1);
  };

  let t;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 80); });
  input.addEventListener('focus', () => { if (input.value.trim() && !opts.keepText) run(); });
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!list.hidden) setActive(Math.min(items.length - 1, active + 1)); else run(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(0, active - 1)); }
    else if (e.key === 'Enter') { if (items[active]) { e.preventDefault(); pick(items[active]); } }
    else if (e.key === 'Escape') { close(); }
  });
  getIndex(); // 미리 불러 두기
  return { input, set: (v) => { input.value = v; } };
}
