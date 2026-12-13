// 화면 코드 시험용 아주 작은 가짜 DOM. 브라우저 없이 만든 요소의 글과 속성만 본다.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

class Node {
  constructor() { this.childNodes = []; this.parentNode = null; }
  append(...ns) { for (const n of ns) { const k = typeof n === 'string' ? new Text(n) : n; k.parentNode = this; this.childNodes.push(k); } }
  replaceChildren(...ns) { this.childNodes = []; this.append(...ns.filter((n) => n != null)); }
  get children() { return this.childNodes.filter((n) => n instanceof Element); }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.childNodes = [new Text(String(v))]; }
}
class Text extends Node { constructor(t) { super(); this.data = t; } get textContent() { return this.data; } }
class Element extends Node {
  constructor(tag) {
    super(); this.tagName = tag.toUpperCase(); this.attrs = {}; this.className = ''; this.listeners = {}; this.hidden = false; this.value = '';
    const props = {};
    this.style = new Proxy(props, { get: (o, k) => (k === 'setProperty' ? (a, b) => { o[a] = b; } : o[k]), set: (o, k, v) => { o[k] = v; return true; } });
    this.dataset = {};
  }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); }
  getAttribute(k) { return k === 'class' ? this.className : this.attrs[k] ?? null; }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  removeEventListener() {}
  click() { for (const f of this.listeners.click || []) f({ target: this, preventDefault() {} }); }
  closest() { return null; }
  blur() {} focus() {} scrollIntoView() {}
  getContext() { return null; }
  // 아래 요소 모두 (자신 제외)
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  byClass(c) { return this.all().filter((e) => e.className.split(/\s+/).includes(c)); }
  byTag(t) { return this.all().filter((e) => e.tagName === t.toUpperCase()); }
}

export function installFakeDom() {
  globalThis.Node = Node;
  globalThis.document = {
    createElement: (t) => new Element(t),
    createTextNode: (t) => new Text(t),
    documentElement: new Element('html'),
    body: new Element('body'),
    querySelector: () => null,
  };
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  globalThis.location = { hash: '', href: 'http://localhost/' };
  // 자료 파일은 디스크에서 읽는다
  globalThis.fetch = async (url) => {
    const text = await readFile(fileURLToPath(url), 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(text) };
  };
}
// 여러 요소의 글을 한 줄씩
export const texts = (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim());
