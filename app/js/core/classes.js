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
  return line.color || (dark ? c.dark : c.color);
}

export const isDark = () => {
  const t = document.documentElement.dataset.theme;
  if (t) return t === 'dark';
  return matchMedia('(prefers-color-scheme: dark)').matches;
};
