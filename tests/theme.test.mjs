// 화면 밝기(화이트·다크) 버튼 시험: 가짜 DOM에서 버튼 상태, 저장, 알림, 다크 모드 노선색을 본다.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakedom.mjs';

installFakeDom();
// 기기 설정(시스템 다크 여부)과 저장소를 시험에서 바꿀 수 있게
let systemDark = false;
const mqListeners = [];
globalThis.matchMedia = (q) => ({ get matches() { return q.includes('dark') ? systemDark : false; }, addEventListener: (t, f) => { if (q.includes('color-scheme')) mqListeners.push(f); } });
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const theme = await import('../app/js/core/theme.js');
const { isDark, lineColor, darkSafe, contrast } = await import('../app/js/core/classes.js');
const root = document.documentElement;

function buttons() {
  const light = document.createElement('button'); light.dataset.themePick = 'light';
  const dark = document.createElement('button'); dark.dataset.themePick = 'dark';
  theme.wireThemeButtons([light, dark]);
  return { light, dark };
}

beforeEach(() => { store.clear(); delete root.dataset.theme; systemDark = false; });

test('처음에는 기기 설정을 따르고, 그 모드의 버튼이 눌려 있다', () => {
  systemDark = true;
  theme.applyTheme(theme.savedTheme());
  assert.equal(root.dataset.theme, undefined);
  assert.equal(theme.currentTheme(), 'dark');
  const b = buttons();
  assert.equal(b.dark.getAttribute('aria-pressed'), 'true');
  assert.equal(b.light.getAttribute('aria-pressed'), 'false');
});

test('다크 모드 버튼을 누르면 화면에 걸리고 이 기기에 기억된다', () => {
  const b = buttons();
  assert.equal(b.light.getAttribute('aria-pressed'), 'true');
  b.dark.click();
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(isDark(), true);
  assert.equal(JSON.parse(store.get(theme.THEME_KEY)), 'dark');
  assert.equal(b.dark.getAttribute('aria-pressed'), 'true');
  assert.equal(b.light.getAttribute('aria-pressed'), 'false');
  b.light.click();
  assert.equal(root.dataset.theme, 'light');
  assert.equal(theme.savedTheme(), 'light');
  assert.equal(b.light.getAttribute('aria-pressed'), 'true');
});

test('기억한 값은 기기 설정보다 앞선다', () => {
  store.set(theme.THEME_KEY, JSON.stringify('light'));
  systemDark = true;
  theme.applyTheme(theme.savedTheme());
  assert.equal(theme.currentTheme(), 'light');
  assert.equal(isDark(), false);
});

test('모드가 바뀔 때만 지도 같은 화면에 알린다', () => {
  let n = 0;
  theme.onThemeChange(() => { n++; });
  theme.setTheme('dark');
  theme.setTheme('dark');
  assert.equal(n, 1);
  theme.setTheme('light');
  assert.equal(n, 2);
  theme.setTheme('blue');
  assert.equal(n, 2);
});

test('고른 적이 없을 때 기기 설정이 바뀌면 알리고, 골랐으면 알리지 않는다', () => {
  let n = 0;
  theme.onThemeChange(() => { n++; });
  mqListeners.forEach((f) => f());
  assert.equal(n, 1);
  theme.setTheme('light');
  n = 0;
  mqListeners.forEach((f) => f());
  assert.equal(n, 0);
});

test('저장소를 못 써도 버튼은 동작한다', () => {
  const saved = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('막힘'); }, setItem() { throw new Error('막힘'); } };
  try {
    const b = buttons();
    b.dark.click();
    assert.equal(root.dataset.theme, 'dark');
  } finally { globalThis.localStorage = saved; }
});

test('다크 모드에서 어두운 공식 노선색은 밝혀서 바탕과 3:1 이상, 밝은 색은 그대로', () => {
  const ground = '#1a2229';
  for (const c of ['#1A237E', '#09357F', '#522886', '#814721', '#555']) {
    const d = darkSafe(c);
    assert.notEqual(d.toLowerCase(), c.toLowerCase(), c);
    assert.ok(contrast(d, ground) >= 3, `${c} → ${d}`);
  }
  for (const c of ['#80C241', '#FFD400', '#F15A22']) assert.equal(darkSafe(c), c);
  assert.equal(darkSafe('red'), 'red');
  assert.equal(lineColor({ color: '#1A237E', cls: 'subway' }, false), '#1A237E');
  assert.ok(contrast(lineColor({ color: '#1A237E', cls: 'subway' }, true), ground) >= 3);
});

test('모든 도시 노선도와 전국 노선의 공식 색이 다크 모드에서 바탕과 3:1 이상', () => {
  const read = (p) => JSON.parse(readFileSync(new URL(`../app/data/${p}`, import.meta.url)));
  const colors = new Set();
  for (const { id } of read('cities/index.json').cities) for (const L of read(`cities/${id}.json`).lines) colors.add(L.color);
  const ln = read('lines.json');
  const ci = ln.cols.indexOf('color');
  for (const r of ln.rows) if (r[ci]) colors.add(r[ci]);
  for (const c of colors) assert.ok(contrast(darkSafe(c), '#1a2229') >= 3, c);
});

test('위쪽 바에 화이트·다크 버튼이 있고, 색을 그리기 전에 고른 모드를 건다', () => {
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
  const bar = html.slice(html.indexOf('<header class="bar">'), html.indexOf('</header>'));
  assert.match(bar, /data-theme-pick="light"[^>]*aria-label="화이트 모드"/);
  assert.match(bar, /data-theme-pick="dark"[^>]*aria-label="다크 모드"/);
  const early = html.indexOf(`localStorage.getItem('${theme.THEME_KEY}')`);
  assert.ok(early > 0 && early < html.indexOf('css/tokens.css'), '머리 스크립트가 스타일보다 먼저');
});
