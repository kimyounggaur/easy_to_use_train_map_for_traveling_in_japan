// 역·노선·회사의 한국어 이름 만들기 (설계 문서 7-3절)
import { kanaToHangul, romajiToKana, kataToHira } from './kana2hangul.mjs';

/** CSV 읽기 (따옴표 없는 단순한 형식, # 줄은 설명) */
export function readCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const head = lines.shift().split(',');
  return lines.map((l) => {
    const cells = l.split(',');
    const o = {};
    head.forEach((h, i) => (o[h] = (cells[i] ?? '').trim()));
    return o;
  });
}

const KATA = /[゠-ヿ]/;
const LATIN_DIGIT = /[A-Za-z0-9０-９Ａ-Ｚａ-ｚ]/;

/**
 * 낱말 번역 (결정 3: 공항·터미널만 번역, 소리대로가 기본)
 * くうこう는 역 이름 한자에 空港이 있을 때만 '공항'으로 바꾼다.
 * 航空公園(こうくうこうえん)처럼 읽기 안에 우연히 くうこう가 들어 있는 역을 '고공항엔'으로 만들지 않기 위해서다.
 */
export function preKana(kana, { airport = false } = {}) {
  let out = kana
    .replace(/だい(いち|に|さん)(?=だい|ターミナル|ビル|・|りょかく)/g, (_, n) => `제${{ いち: 1, に: 2, さん: 3 }[n]}`)
    .replace(/(제\d)・(?=제)/g, '$1·')
    .replace(/(제\d[^ぁ-ゟ゠-ヿ]*?)(?=ターミナル|ビル)/, ' $1')
    .replace(/りょかくターミナル/g, '여객터미널');
  if (airport) out = out.replace(/くうこう/g, '공항');
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * 역 한국어 이름
 * @returns {{ko:string, grade:'a'|'b'|'c'|'h', src:string}}
 */
export function stationKo(st, manual) {
  const m = manual.get(st.name);
  if (m) return { ko: m, grade: 'h', src: 'manual' };

  let kana = st.name_kana ? st.name_kana.normalize('NFKC') : null;
  if (kana) {
    kana = kana.replace(/ていりゅうじょう$/, '');
    if (!st.name.endsWith('駅') && !st.name.endsWith('駅前')) {
      const rom = (st.name_romaji || '').toLowerCase();
      if (kana.endsWith('えき') && !rom.endsWith('eki')) kana = kana.slice(0, -2);
      else if (kana.endsWith('え') && !/e$/.test(rom) && rom) kana = kana.slice(0, -1);
    }
  }
  const airport = st.name.includes('空港');
  const fromKana = kana ? kanaToHangul(preKana(kana, { airport })) : null;
  let fromRom = null;
  if (st.name_romaji) {
    const rk = romajiToKana(st.name_romaji.replace(/\s*\((?:[^)]*)\)\s*$/, ''));
    if (rk) fromRom = kanaToHangul(preKana(rk, { airport }));
  }
  const flags = [];
  if (KATA.test(st.name.replace(/[ヶケノツヵ]/g, '')) || (kana && KATA.test(kana))) flags.push('kata');
  if (LATIN_DIGIT.test(st.name)) flags.push('latin');
  if (kana && /([いきしちにひみりぎじびぴ])い/.test(kataToHira(kana))) flags.push('ii');
  if (fromKana?.unknown?.length) flags.push('unknown');

  if (fromKana && fromRom) {
    const a = fromKana.text.replace(/ /g, ''), b = fromRom.text.replace(/ /g, '');
    if (a === b) return { ko: fromKana.text, grade: flags.length ? 'c' : 'a', src: 'kana+romaji' };
    // 로마자가 회사 이름을 덧붙인 경우 등은 가나를 쓴다
    return { ko: fromKana.text, grade: 'c', src: 'kana(romaji differs)' };
  }
  if (fromKana) return { ko: fromKana.text, grade: flags.length ? 'c' : 'b', src: 'kana' };
  if (fromRom) return { ko: fromRom.text, grade: flags.length ? 'c' : 'b', src: 'romaji' };
  return { ko: st.name, grade: 'c', src: 'none' };
}

// 번역하는 낱말 (노선·회사 이름 안)
const TRANS = [
  ['新幹線', ' 신칸센'], ['電気鉄道', ' 전기철도'], ['電気軌道', ' 전기궤도'], ['鉄道', ' 철도'], ['鐵道', ' 철도'],
  ['電鉄', ' 전철'], ['電鐵', ' 전철'], ['空港', ' 공항'], ['鋼索', ' 케이블카'], ['観光', ' 관광'], ['高速', ' 고속'],
  ['新交通', ' 신교통'], ['軌道', ' 궤도'], ['交通', ' 교통'], ['登山', ' 등산'],
];
const SUFFIX = [
  ['新幹線', ' 신칸센'], ['本線', ' 본선'], ['支線', ' 지선'], ['鋼索線', ' 케이블카'], ['鋼索鉄道線', ' 케이블카'],
  ['鋼索鉄道', ' 케이블카'], ['ケーブル線', ' 케이블카'], ['ケーブル', ' 케이블카'], ['線', '선'],
];

/** 노선 이름에서 번호 떼기: "4号線丸ノ内線" → "丸ノ内線", "1号線(御堂筋線)" → "御堂筋線" */
export function stripNumber(name) {
  let m = name.match(/^\d+号線\((.+)\)$/);
  if (m) return m[1];
  m = name.match(/^\d+号線(.+線.*)$/);
  if (m) return m[1];
  return name;
}

/**
 * 읽기 사전과 역 이름으로 낱말을 나누어 한글로. 못 나누면 null
 * dict: Map<ja, kana>
 */
export function segmentKo(text, dict) {
  const n = text.length;
  const best = new Array(n + 1).fill(null);
  best[0] = { cost: 0, out: '' };
  for (let i = 0; i < n; i++) {
    if (!best[i]) continue;
    for (let j = i + 1; j <= Math.min(n, i + 14); j++) {
      const w = text.slice(i, j);
      let piece = null, cost = 1;
      const tr = TRANS.find(([k]) => k === w);
      if (tr) { piece = tr[1]; cost = 0.6; }
      else if (dict.has(w)) piece = kanaToHangul(dict.get(w)).text;
      else if (/^[぀-ヿ・ー]+$/.test(w)) { piece = kanaToHangul(w).text; cost = 1.2; }
      else if (/^[A-Za-z0-9]+$/.test(w)) { piece = w; cost = 1; }
      if (piece == null) continue;
      const c = best[i].cost + cost;
      if (!best[j] || c < best[j].cost) best[j] = { cost: c, out: best[i].out + piece };
    }
  }
  return best[n] ? best[n].out.replace(/\s+/g, ' ').trim() : null;
}

/** 노선 한국어 이름 */
export function lineKo(name, dict) {
  const core = stripNumber(name);
  for (const [suf, ko] of SUFFIX) {
    if (core.endsWith(suf) && core.length > suf.length) {
      const body = segmentKo(core.slice(0, -suf.length), dict);
      if (body) return { ko: (body + ko).replace(/\s+/g, ' ').trim(), grade: 'b' };
    }
  }
  const whole = segmentKo(core, dict);
  if (whole) return { ko: whole, grade: 'b' };
  return { ko: null, grade: 'c' };
}

/** 회사 한국어 이름 */
export function operatorKo(name, manual, dict) {
  if (manual.has(name)) return { ko: manual.get(name), grade: 'h' };
  const s = segmentKo(name.replace(/^(一般社団法人|一般財団法人|株式会社)/, ''), dict);
  return s ? { ko: s, grade: 'b' } : { ko: null, grade: 'c' };
}
