// 주소(#/...) 해석 (설계 8-1)
export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  return { parts: path.split('/').filter(Boolean), query: new URLSearchParams(qs) };
}

export function go(path, query) {
  const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString() : '';
  const next = `#/${path}${qs ? `?${qs}` : ''}`;
  if (location.hash !== next) location.hash = next;
}

// 주소만 바꾸고 화면은 다시 그리지 않기 (지도 안에서 역을 고를 때)
export function replace(path, query) {
  const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString() : '';
  history.replaceState(null, '', `#/${path}${qs ? `?${qs}` : ''}`);
}
