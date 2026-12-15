// 화면 밝기 (화이트·다크). 처음에는 기기 설정을 따르고, 위쪽 바의 버튼으로 고르면 이 기기에 기억한다.
// 고른 값은 <html data-theme="light|dark">로 걸고, tokens.css의 light-dark() 색이 이를 따른다.
import { local } from './store.js';

export const THEME_KEY = 'jrmap.theme.v1';
const BAR = { light: '#ffffff', dark: '#0e1317' }; // 휴대폰 주소창 색 (index.html의 theme-color와 같음)
const bus = new EventTarget();
const darkQuery = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);

export const systemTheme = () => (darkQuery()?.matches ? 'dark' : 'light');

// 기기에 기억한 값. 고른 적이 없으면 null (= 기기 설정을 따름)
export function savedTheme() {
  const t = local.get(THEME_KEY, null);
  return t === 'light' || t === 'dark' ? t : null;
}

export const currentTheme = () => {
  const t = document.documentElement.dataset.theme;
  return t === 'light' || t === 'dark' ? t : systemTheme();
};

// 화면에 걸기만 한다 (저장하지 않음). null이면 기기 설정을 따른다.
export function applyTheme(t) {
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t;
  else delete root.dataset.theme;
  const metas = document.querySelectorAll?.('meta[name="theme-color"]') || [];
  for (const m of metas) {
    if (!m.dataset.orig) m.dataset.orig = m.getAttribute('content');
    m.setAttribute('content', t ? BAR[t] : m.dataset.orig);
  }
}

// 버튼으로 고를 때: 걸고, 기억하고, 지도처럼 색을 직접 칠하는 화면에 알린다
export function setTheme(t) {
  if (t !== 'light' && t !== 'dark') return;
  const before = currentTheme();
  local.set(THEME_KEY, t);
  applyTheme(t);
  if (before !== t) bus.dispatchEvent(new Event('change'));
}

// 밝기가 바뀔 때 부른다 (버튼으로 고를 때, 또는 고른 적 없이 기기 설정이 바뀔 때)
export function onThemeChange(f) {
  bus.addEventListener('change', f);
}
darkQuery()?.addEventListener?.('change', () => {
  if (!document.documentElement.dataset.theme) bus.dispatchEvent(new Event('change'));
});

// 위쪽 바의 두 버튼 (화이트 모드, 다크 모드). 지금 모드의 버튼이 눌린 상태로 보인다.
export function wireThemeButtons(buttons) {
  const list = [...buttons];
  const sync = () => {
    const cur = currentTheme();
    for (const b of list) b.setAttribute('aria-pressed', String(b.dataset.themePick === cur));
  };
  for (const b of list) b.addEventListener('click', () => setTheme(b.dataset.themePick));
  onThemeChange(sync);
  sync();
  return sync;
}
