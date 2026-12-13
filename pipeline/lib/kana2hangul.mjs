// 가나(또는 로마자) → 한글 변환. 외래어 표기법 일본어 표기 (설계 문서 7-3절, 부록 가).
// 규칙 요약
//  1. か·た·ち·きゃ·ちゃ행은 이름 첫머리에서 예사소리, 그 밖에서 거센소리
//  2. つ=쓰, す=스, ず·づ=즈
//  3. ん=ㄴ 받침, 4. っ=ㅅ 받침
//  5. 장음은 적지 않음 (おう, おお, うう, いい, ー)  6. えい는 그대로
//  7. 역 이름 전체를 한 낱말로 봄  8. 기호는 읽기를 따르고 한글에 넣지 않음

const BASE = {
  あ: '아', い: '이', う: '우', え: '에', お: '오',
  か: ['가', '카'], き: ['기', '키'], く: ['구', '쿠'], け: ['게', '케'], こ: ['고', '코'],
  が: '가', ぎ: '기', ぐ: '구', げ: '게', ご: '고',
  さ: '사', し: '시', す: '스', せ: '세', そ: '소',
  ざ: '자', じ: '지', ず: '즈', ぜ: '제', ぞ: '조',
  た: ['다', '타'], ち: ['지', '치'], つ: '쓰', て: ['데', '테'], と: ['도', '토'],
  だ: '다', ぢ: '지', づ: '즈', で: '데', ど: '도',
  な: '나', に: '니', ぬ: '누', ね: '네', の: '노',
  は: '하', ひ: '히', ふ: '후', へ: '헤', ほ: '호',
  ば: '바', び: '비', ぶ: '부', べ: '베', ぼ: '보',
  ぱ: '파', ぴ: '피', ぷ: '푸', ぺ: '페', ぽ: '포',
  ま: '마', み: '미', む: '무', め: '메', も: '모',
  や: '야', ゆ: '유', よ: '요',
  ら: '라', り: '리', る: '루', れ: '레', ろ: '로',
  わ: '와', ゐ: '이', ゑ: '에', を: '오', ゔ: '부',
  ぁ: '아', ぃ: '이', ぅ: '우', ぇ: '에', ぉ: '오', ゃ: '야', ゅ: '유', ょ: '요', ゎ: '와',
};

const YOON = {
  きゃ: ['갸', '캬'], きゅ: ['규', '큐'], きょ: ['교', '쿄'], きぇ: ['게', '케'],
  ぎゃ: '갸', ぎゅ: '규', ぎょ: '교',
  しゃ: '샤', しゅ: '슈', しょ: '쇼', しぇ: '셰',
  じゃ: '자', じゅ: '주', じょ: '조', じぇ: '제',
  ちゃ: ['자', '차'], ちゅ: ['주', '추'], ちょ: ['조', '초'], ちぇ: ['제', '체'],
  ぢゃ: '자', ぢゅ: '주', ぢょ: '조',
  にゃ: '냐', にゅ: '뉴', にょ: '뇨',
  ひゃ: '햐', ひゅ: '휴', ひょ: '효',
  びゃ: '뱌', びゅ: '뷰', びょ: '뵤',
  ぴゃ: '퍄', ぴゅ: '퓨', ぴょ: '표',
  みゃ: '먀', みゅ: '뮤', みょ: '묘',
  りゃ: '랴', りゅ: '류', りょ: '료',
  ふぁ: '파', ふぃ: '피', ふぇ: '페', ふぉ: '포', ふゅ: '퓨',
  てぃ: '티', でぃ: '디', とぅ: '투', どぅ: '두', てゅ: '튜', でゅ: '듀',
  うぃ: '위', うぇ: '웨', うぉ: '워', いぇ: '예',
  ゔぁ: '바', ゔぃ: '비', ゔぇ: '베', ゔぉ: '보',
  つぁ: '차', つぃ: '치', つぇ: '체', つぉ: '초',
};

// 모음(장음 판단용)
const VOWEL_OF = (k) => {
  const ch = k[k.length - 1];
  if ('ぁあかがさざただなはばぱまやゃらわゎ'.includes(ch)) return 'a';
  if ('ぃいきぎしじちぢにひびぴみりゐ'.includes(ch)) return 'i';
  if ('ぅうくぐすずつづぬふぶぷむゆゅるゔ'.includes(ch)) return 'u';
  if ('ぇえけげせぜてでねへべぺめれゑ'.includes(ch)) return 'e';
  if ('ぉおこごそぞとどのほぼぽもよょろを'.includes(ch)) return 'o';
  return '';
};

const HANGUL_BASE = 0xac00;
const JONG = { 'ㄴ': 4, 'ㅅ': 19 };

function addFinal(syl, jamo) {
  const code = syl.charCodeAt(0) - HANGUL_BASE;
  if (code < 0 || code > 11171) return syl;
  if (code % 28 !== 0) return syl; // 이미 받침
  return String.fromCharCode(HANGUL_BASE + code + JONG[jamo]);
}

export function kataToHira(s) {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/**
 * 가나 문자열 → 한글.
 * @returns {{text:string, unknown:string[]}}
 */
// 자주 나오는 외래어 (가타카나 그대로 맞춰 바꿈)
export const LOANWORDS = [
  ['ゲートウェイ', '게이트웨이'], ['ニュータウン', '뉴타운'], ['センター', '센터'], ['ターミナル', '터미널'],
  ['テレポート', '텔레포트'], ['ビッグサイト', '빅사이트'], ['スタジアム', '스타디움'], ['ガーデン', '가든'],
  ['パーク', '파크'], ['タウン', '타운'], ['ドーム', '돔'], ['ヒルズ', '힐스'], ['ハイツ', '하이츠'],
  ['シティ', '시티'], ['ポート', '포트'], ['ビル', '빌딩'], ['リゾート', '리조트'],
  ['キャンパス', '캠퍼스'], ['フェリー', '페리'], ['ホテル', '호텔'], ['プラザ', '플라자'], ['モール', '몰'],
  ['スポーツ', '스포츠'], ['テクノ', '테크노'], ['サイエンス', '사이언스'], ['アリーナ', '아레나'],
  ['ワールド', '월드'], ['グリーン', '그린'], ['ステーション', '스테이션'], ['インター', '인터'],
  ['ケーブル', '케이블'], ['ロープウェイ', '로프웨이'], ['モノレール', '모노레일'], ['ライナー', '라이너'],
  ['ライン', '라인'], ['エクスプレス', '익스프레스'], ['メトロ', '메트로'], ['トンネル', '터널'],
];

export function kanaToHangul(input) {
  // 외래어는 사전으로 먼저 바꿔 둠 (한글은 그대로 통과)
  let raw = input.normalize('NFKC');
  for (const [k, h] of LOANWORDS) raw = raw.split(k).join(h);
  const s = raw;
  const out = [];
  const unknown = [];
  let prevVowel = '';
  let pendingSokuon = false;
  let first = true;
  for (let i = 0; i < s.length; ) {
    if (/[\uac00-\ud7a30-9A-Za-z· ]/.test(s[i])) { // 이미 한글(외래어 사전·번역), 숫자, 로마자, 띄어쓰기는 그대로
      if (pendingSokuon && out.length) out[out.length - 1] = addFinal(out[out.length - 1], 'ㅅ');
      pendingSokuon = false; out.push(s[i]); prevVowel = ''; first = false; i++; continue;
    }
    const isKata = /[\u30a1-\u30f6]/.test(s[i]);
    const two = kataToHira(s.slice(i, i + 2));
    const ch = kataToHira(s[i]);
    if (ch === 'ー' || ch === '〜') { i++; continue; } // 장음 부호
    if (ch === 'っ') { pendingSokuon = true; i++; continue; }
    if (ch === 'ん') {
      if (out.length) out[out.length - 1] = addFinal(out[out.length - 1], 'ㄴ');
      prevVowel = 'n'; i++; first = false; continue;
    }
    // 장음: 앞 모음에 따라 う·お·い를 버림 (가타카나는 ー로 장음을 적으므로 제외)
    // 낱말 경계로 보이는 곳(の 뒤의 うち·うえ·お, 뒤에 ん이 오는 おん·うん 등)은 장음으로 보지 않음
    const nx = kataToHira(s[i + 1] || '');
    const prevKana = kataToHira(s[i - 1] || '');
    const boundary = nx === 'ん' || (prevKana === 'の' && (ch === 'お' || (ch === 'う' && (nx === 'ち' || nx === 'え'))));
    if (!pendingSokuon && out.length && !isKata && !YOON[two] && !boundary) {
      if (ch === 'う' && (prevVowel === 'o' || prevVowel === 'u')) { i++; continue; }
      if (ch === 'お' && prevVowel === 'o') { i++; continue; }
      if (ch === 'い' && prevVowel === 'i') { i++; continue; }
    }
    let key = null; let val = null;
    if (YOON[two]) { key = two; val = YOON[two]; }
    else if (BASE[ch] !== undefined) { key = ch; val = BASE[ch]; }
    if (!key) {
      // 기호·공백·가나 아닌 글자
      if (/[\s・･·ヶヵ\-‐－.,、。()（）]/.test(ch)) { i++; continue; }
      unknown.push(ch); i++; continue;
    }
    let syl = Array.isArray(val) ? val[first ? 0 : 1] : val;
    if (pendingSokuon && out.length) out[out.length - 1] = addFinal(out[out.length - 1], 'ㅅ');
    pendingSokuon = false;
    out.push(syl);
    prevVowel = VOWEL_OF(key);
    first = false;
    i += key.length;
  }
  return { text: out.join(''), unknown };
}

// ---------- 로마자 → 가나 ----------
const R2K = [
  ['kya', 'きゃ'], ['kyu', 'きゅ'], ['kyo', 'きょ'], ['gya', 'ぎゃ'], ['gyu', 'ぎゅ'], ['gyo', 'ぎょ'],
  ['sha', 'しゃ'], ['shu', 'しゅ'], ['sho', 'しょ'], ['she', 'しぇ'], ['shi', 'し'],
  ['cha', 'ちゃ'], ['chu', 'ちゅ'], ['cho', 'ちょ'], ['che', 'ちぇ'], ['chi', 'ち'],
  ['tsu', 'つ'], ['nya', 'にゃ'], ['nyu', 'にゅ'], ['nyo', 'にょ'],
  ['hya', 'ひゃ'], ['hyu', 'ひゅ'], ['hyo', 'ひょ'], ['bya', 'びゃ'], ['byu', 'びゅ'], ['byo', 'びょ'],
  ['pya', 'ぴゃ'], ['pyu', 'ぴゅ'], ['pyo', 'ぴょ'], ['mya', 'みゃ'], ['myu', 'みゅ'], ['myo', 'みょ'],
  ['rya', 'りゃ'], ['ryu', 'りゅ'], ['ryo', 'りょ'],
  ['ja', 'じゃ'], ['ju', 'じゅ'], ['jo', 'じょ'], ['je', 'じぇ'], ['ji', 'じ'],
  ['fa', 'ふぁ'], ['fi', 'ふぃ'], ['fe', 'ふぇ'], ['fo', 'ふぉ'], ['fu', 'ふ'],
  ['ti', 'てぃ'], ['di', 'でぃ'], ['wi', 'うぃ'], ['we', 'うぇ'], ['wo', 'を'], ['ye', 'いぇ'],
  ['va', 'ゔぁ'], ['vi', 'ゔぃ'], ['vu', 'ゔ'], ['ve', 'ゔぇ'], ['vo', 'ゔぉ'],
  ['dzu', 'づ'], ['tu', 'つ'], ['si', 'し'], ['zi', 'じ'], ['hu', 'ふ'], ['du', 'づ'],
];
const ROW = { k: 'かきくけこ', g: 'がぎぐげご', s: 'さしすせそ', z: 'ざじずぜぞ', t: 'たちつてと', d: 'だぢづでど', n: 'なにぬねの', h: 'はひふへほ', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ', m: 'まみむめも', r: 'らりるれろ', y: 'や い ゆ いぇよ', w: 'わいうえを' };
const VIDX = { a: 0, i: 1, u: 2, e: 3, o: 4 };

/** 로마자 → 히라가나. 못 읽으면 null */
export function romajiToKana(input) {
  let s = input.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  s = s.replace(/[\s'’\-‐.]/g, "'");
  let out = '';
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === "'") { i++; continue; }
    if ('aiueo'.includes(c)) { out += 'あいうえお'[VIDX[c]]; i++; continue; }
    if (c === 'm' && /[bpm]/.test(s[i + 1] || '')) { out += 'ん'; i++; continue; } // Shimbashi
    // 촉음
    if (c === s[i + 1] && c !== 'n' && /[bcdfghjkmpqrstvwxyz]/.test(c)) { out += 'っ'; i++; continue; }
    if (c === 't' && s[i + 1] === 'c' && s[i + 2] === 'h') { out += 'っ'; i++; continue; }
    if (c === 'n') {
      const nx = s[i + 1];
      if (nx === "'" ) { out += 'ん'; i += 2; continue; }
      if (nx === undefined || !/[aiueoy]/.test(nx)) { out += 'ん'; i++; continue; }
    }
    let hit = false;
    for (const [r, k] of R2K) {
      if (s.startsWith(r, i)) { out += k; i += r.length; hit = true; break; }
    }
    if (hit) continue;
    const v = s[i + 1];
    if (ROW[c] && v && VIDX[v] !== undefined) {
      const k = ROW[c].replace(/ /g, '')[VIDX[v]] ?? null;
      if (c === 'y') { out += { a: 'や', u: 'ゆ', o: 'よ', e: 'いぇ', i: 'い' }[v]; i += 2; continue; }
      if (k) { out += k; i += 2; continue; }
    }
    return null;
  }
  return out;
}

export function romajiToHangul(input) {
  const k = romajiToKana(input);
  if (k == null) return null;
  return kanaToHangul(k).text;
}
