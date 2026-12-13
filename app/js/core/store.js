// 자료 파일 불러오기. 한 번 받은 파일은 다시 받지 않는다.
import { decodeAirports, airportStations } from './airports.js';
const BASE = new URL('../../data/', import.meta.url);
const cache = new Map();

export function fetchJSON(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(new URL(path, BASE)).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.json();
    }).catch((e) => { cache.delete(path); throw e; }));
  }
  return cache.get(path);
}

export function dataUrl(path) {
  return new URL(path, BASE).href;
}

function decode({ cols, rows }) {
  return rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
}

let loaded = null;
// 기본 자료 한 벌: 역, 노선, 찾기 색인, 메타, 공항. 길찾기 그래프는 따로 (loadGraph)
// 공항 자료를 못 받아도 앱은 공항 없이 돌아간다
export function loadCore() {
  if (!loaded) {
    loaded = Promise.all([fetchJSON('meta.json'), fetchJSON('stations.json'), fetchJSON('lines.json'), fetchJSON('search.json'), fetchJSON('airports.json').catch(() => null)])
      .then(([meta, st, ln, se, ap]) => {
        const stations = decode(st);
        const lines = decode(ln);
        stations.forEach((s, i) => { s.i = i; });
        lines.forEach((l, i) => { l.i = i; });
        const byId = new Map(stations.map((s) => [s.id, s]));
        return withAirports({ meta, stations, lines, search: se.rows, byId }, ap);
      })
      .catch((e) => { loaded = null; throw e; });
  }
  return loaded;
}

// 공항 자료를 붙인다: airports (풀린 줄), apById (ICAO → 공항), apStations (공항에 붙은 역 번호)
export function withAirports(data, json) {
  data.airports = decodeAirports(json, data.byId);
  data.apById = new Map(data.airports.map((a) => [a.id, a]));
  data.apStations = airportStations(data.airports);
  return data;
}

export function loadGraph() {
  return fetchJSON('graph.json');
}

// 기기 안에 저장 (서버로 보내지 않음)
export const local = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 못 해도 앱은 계속 */ }
  },
};
