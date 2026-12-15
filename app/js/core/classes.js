// 노선 종류별 이름과 색 (설계 8-11의 cls 토큰). 지도 스타일과 범례가 같이 쓴다.
export const CLASSES = {
  shinkansen: { ko: '신칸센', color: '#0b3d91', dark: '#6f9cff', width: 3.4 },
  jr: { ko: 'JR 재래선', color: '#2e8b57', dark: '#5fc98d', width: 2.2 },
  private: { ko: '사철·제3섹터', color: '#d9730d', dark: '#f0a050', width: 1.8 },
  subway: { ko: '지하철', color: '#7e3fa0', dark: '#c08ae0', width: 1.8, dash: true },
  tram: { ko: '노면전차', color: '#6b7280', dark: '#a3aab5', width: 1.4 },
  monorail: { ko: '모노레일', color: '#0e8f9a', dark: '#4cc9d3', width: 1.6 },
  agt: { ko: '신교통(AGT)', color: '#0e8f9a', dark: '#4cc9d3', width: 1.6 },
  cable: { ko: '케이블카', color: '#8d6e63', dark: '#c4a59a', width: 1.2 },
};

export function lineColor(line, dark = false) {
  const c = CLASSES[line.cls] || CLASSES.private;
  if (line.color) return dark ? darkSafe(line.color) : line.color;
  return dark ? c.dark : c.color;
}

// 다크 모드에서 어두운 공식 노선색(남색, 갈색 등)이 바탕에 묻히지 않게 밝힌다.
// 지도 땅색(#1a2229)과 명암비가 3:1이 될 때까지 흰색을 섞는다. 이미 밝은 색은 그대로.
const DARK_GROUND = '#1a2229';
const rgb = (hex) => {
  let n = hex.replace('#', '');
  if (n.length === 3) n = [...n].map((x) => x + x).join('');
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16));
};
const luminance = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
export function contrast(a, b) {
  const [x, y] = [luminance(rgb(a)), luminance(rgb(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const memo = new Map();
export function darkSafe(hex) {
  if (typeof hex !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return hex;
  if (memo.has(hex)) return memo.get(hex);
  let out = hex;
  if (contrast(hex, DARK_GROUND) < 3) {
    const c = rgb(hex);
    for (let t = 0.05; t <= 1.0001; t += 0.05) {
      const m = c.map((v) => Math.round(v + (255 - v) * t));
      out = `#${m.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      if (contrast(out, DARK_GROUND) >= 3) break;
    }
  }
  memo.set(hex, out);
  return out;
}

export const isDark = () => {
  const t = document.documentElement.dataset.theme;
  if (t) return t === 'dark';
  return matchMedia('(prefers-color-scheme: dark)').matches;
};
