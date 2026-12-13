// 검색용 글자 정리. 입력한 글자와 색인 양쪽에 같은 정리를 한다 (설계 8-6).

const H0 = 0xac00, H1 = 0xd7a3;
// 첫소리 번호: ㄱ0 ㄲ1 ㄴ2 ㄷ3 ㄸ4 ㄹ5 ㅁ6 ㅂ7 ㅃ8 ㅅ9 ㅆ10 ㅇ11 ㅈ12 ㅉ13 ㅊ14 ㅋ15 ㅌ16 ㅍ17 ㅎ18
const PLAIN = { 1: 0, 15: 0, 4: 3, 16: 3, 8: 7, 17: 7, 10: 9, 13: 12, 14: 12 };

export function normKo(s) {
  s = String(s || '').normalize('NFC').replace(/[\s·・\-()（）]/g, '').replace(/역$/, '');
  s = s.replace(/[츠쯔]/g, '쓰');
  const out = [];
  let prev = null; // [첫소리, 가운뎃소리, 끝소리]
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c < H0 || c > H1) { out.push(ch); prev = null; continue; }
    const o = c - H0;
    let ini = Math.floor(o / 588), med = Math.floor((o % 588) / 28), fin = o % 28;
    ini = PLAIN[ini] ?? ini;
    if (ini === 12) med = { 2: 0, 6: 4, 12: 8, 17: 13 }[med] ?? med; // 쟈·죠·쥬 = 자·조·주
    if (fin === 19 || fin === 20) fin = 0; // ㅅ, ㅆ 받침 무시
    // 겹친 모음 줄이기: 오오, 오우, 우우 → 앞 글자 하나로
    if (prev && ini === 11 && fin === 0 && prev[2] === 0) {
      const pm = prev[1];
      if ((med === 8 || med === 13) && (pm === 8 || pm === 12)) continue; // 오/우 뒤 ㅗ,ㅛ
      if (med === 13 && (pm === 13 || pm === 17)) continue; // 우 뒤 ㅜ,ㅠ
    }
    out.push(String.fromCodePoint(H0 + ini * 588 + med * 28 + fin));
    prev = [ini, med, fin];
  }
  return out.join('');
}

export function normJa(s) {
  return String(s || '').normalize('NFKC')
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[\sー・\-()（）]/g, '').replace(/ヶ|ケ|ヵ/g, 'け').replace(/駅$/, '');
}

export function normRo(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/sh/g, 's').replace(/ch/g, 't').replace(/ts/g, 't').replace(/j/g, 'z').replace(/f/g, 'h')
    .replace(/m(?=[bpm])/g, 'n').replace(/ou/g, 'o').replace(/([aeiou])\1+/g, '$1').replace(/eki$/, '');
}

export function scriptOf(q) {
  if (/[가-힣ㄱ-ㅣ]/.test(q)) return 'ko';
  if (/[぀-ヿ㐀-鿿]/.test(q)) return 'ja';
  if (/[a-z]/i.test(q)) return 'ro';
  return null;
}

// 도도부현 한국어 이름 (외래어 표기법)
export const PREF_KO = {
  北海道: '홋카이도', 青森県: '아오모리현', 岩手県: '이와테현', 宮城県: '미야기현', 秋田県: '아키타현', 山形県: '야마가타현', 福島県: '후쿠시마현',
  茨城県: '이바라키현', 栃木県: '도치기현', 群馬県: '군마현', 埼玉県: '사이타마현', 千葉県: '지바현', 東京都: '도쿄도', 神奈川県: '가나가와현',
  新潟県: '니가타현', 富山県: '도야마현', 石川県: '이시카와현', 福井県: '후쿠이현', 山梨県: '야마나시현', 長野県: '나가노현', 岐阜県: '기후현',
  静岡県: '시즈오카현', 愛知県: '아이치현', 三重県: '미에현', 滋賀県: '시가현', 京都府: '교토부', 大阪府: '오사카부', 兵庫県: '효고현',
  奈良県: '나라현', 和歌山県: '와카야마현', 鳥取県: '돗토리현', 島根県: '시마네현', 岡山県: '오카야마현', 広島県: '히로시마현', 山口県: '야마구치현',
  徳島県: '도쿠시마현', 香川県: '가가와현', 愛媛県: '에히메현', 高知県: '고치현', 福岡県: '후쿠오카현', 佐賀県: '사가현', 長崎県: '나가사키현',
  熊本県: '구마모토현', 大分県: '오이타현', 宮崎県: '미야자키현', 鹿児島県: '가고시마현', 沖縄県: '오키나와현',
};

// 검색 색인. data: store가 준 자료
export function buildIndex(data) {
  const { stations, search, lines } = data;
  const items = [];
  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const [kana, ro] = search[i] || [];
    items.push({ t: 's', i, rank: s.rank, ko: normKo(s.ko), ja: normJa(s.ja), kana: normJa(kana), ro: normRo(ro), len: s.ko.length });
  }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    items.push({ t: 'l', i, rank: l.service ? 0 : l.cls === 'shinkansen' ? 1 : 3, ko: normKo(l.ko), ja: normJa(l.ja), kana: '', ro: '', len: l.ko.length });
  }
  // 공항 (공항 설계 7-3): 한국어는 이름과 정식 이름, 로마자는 IATA 코드와 로마자 이름.
  // "이타미"처럼 "공항"을 뺀 이름과 "공항" 한 단어도 딱 맞는 이름으로 본다.
  // 그래야 같은 이름의 역(伊丹)이나 "공항 제2빌딩"역보다 공항이 먼저 나온다.
  const keys = (...xs) => [...new Set(xs.filter(Boolean))];
  for (const a of data.airports || []) {
    items.push({
      t: 'a', i: a.i, rank: a.tier - 1,
      ko: keys(normKo(a.ko), normKo(a.ko2), normKo(a.ko.replace(/공항$/, '')), '공항'),
      ja: keys(normJa(a.ja), normJa(a.ja.replace(/空港$/, '')), '空港'),
      kana: normJa(a.kana),
      ro: keys(normRo(a.iata), normRo(a.ro), 'airport'),
      len: a.ko.length,
    });
  }
  return items;
}

const AIRPORT_MAX = 5;

export function searchIndex(index, q, max = 20) {
  q = String(q || '').trim();
  const sc = scriptOf(q);
  if (!sc) return [];
  const keys = sc === 'ko' ? [['ko', normKo(q)]] : sc === 'ja' ? [['ja', normJa(q)], ['kana', normJa(q)]] : [['ro', normRo(q)]];
  if (!keys[0][1]) return [];
  const hits = [];
  for (const it of index) {
    let best = 9;
    for (const [k, v] of keys) {
      if (!v) continue;
      for (const key of [].concat(it[k] || [])) {
        if (!key) continue;
        const g = key === v ? 0 : key.startsWith(v) ? 1 : key.includes(v) ? 2 : 9;
        if (g < best) best = g;
      }
    }
    // 같은 점수면 공항을 역보다 앞에
    if (best < 9) hits.push([best + (it.t === 'l' ? 0.5 : 0), it.t === 'a' ? it.rank - 10 : it.rank, it.len, it]);
  }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const stations = hits.filter((h) => h[3].t === 's').slice(0, max);
  const lines = hits.filter((h) => h[3].t === 'l' && h[0] < 2).slice(0, 5);
  const airports = hits.filter((h) => h[3].t === 'a').slice(0, AIRPORT_MAX);
  return [...airports, ...stations, ...lines].sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((h) => h[3]);
}
