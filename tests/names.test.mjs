import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { kanaToHangul, romajiToHangul } from '../pipeline/lib/kana2hangul.mjs';
import { stationKo, lineKo, readCsv } from '../pipeline/lib/names.mjs';

const k = (s) => kanaToHangul(s).text;

test('외래어 표기법 기본 규칙 (첫머리 예사소리, 쓰, 받침)', () => {
  assert.equal(k('とうきょう'), '도쿄');
  assert.equal(k('しんじゅく'), '신주쿠');
  assert.equal(k('しなながわ'.replace('なな', 'な')), '시나가와');
  assert.equal(k('いけぶくろ'), '이케부쿠로');
  assert.equal(k('しぶや'), '시부야');
  assert.equal(k('つきじ'), '쓰키지');
  assert.equal(k('にっぽり'), '닛포리');
  assert.equal(k('かんだ'), '간다');
  assert.equal(k('ちば'), '지바');
  assert.equal(k('おおさか'), '오사카');
  assert.equal(k('きょうと'), '교토');
});

test('낱말 경계에서는 장음으로 줄이지 않음', () => {
  assert.equal(k('まるのうち'), '마루노우치');
  assert.equal(k('たけおおんせん'), '다케오온센');
  assert.equal(k('こうち'), '고치');
});

test('로마자 읽기도 같은 결과', () => {
  assert.equal(romajiToHangul('Shimbashi'), '신바시');
  assert.equal(romajiToHangul('Shin-Ōkubo'), '신오쿠보');
  assert.equal(romajiToHangul('Futamatashimmachi'), '후타마타신마치');
});

test('공항·터미널은 번역 (결정 3)', () => {
  const r = stationKo({ name: '羽田空港第3ターミナル', name_kana: 'はねだくうこうだいさんターミナル', name_romaji: 'Haneda Airport Terminal 3' }, new Map());
  assert.equal(r.ko, '하네다공항 제3터미널');
  assert.equal(stationKo({ name: '那覇空港', name_kana: 'なはくうこう', name_romaji: 'Naha Airport' }, new Map()).ko, '나하공항');
});

test('노선 이름', () => {
  const dict = new Map(readCsv(readFileSync(new URL('../pipeline/manual/readings.csv', import.meta.url), 'utf8')).map((r) => [r.ja, r.kana]));
  assert.equal(lineKo('東北新幹線', dict).ko, '도호쿠 신칸센');
  assert.equal(lineKo('宗谷線', dict).ko, '소야선');
  assert.equal(lineKo('関西空港線', dict).ko, '간사이 공항선');
  assert.equal(lineKo('1号線(御堂筋線)', dict).ko, '미도스지선');
});

// 지금 도쿄 앱에 손으로 적어 둔 59개 역 이름과 견줌
const raw = new URL('../pipeline/raw/stations.json', import.meta.url);
test('지금 도쿄 앱의 역 이름과 대부분 같음', { skip: !existsSync(raw) && '원천 자료 없음' }, () => {
  const st = JSON.parse(readFileSync(raw, 'utf8'));
  const manual = new Map(readCsv(readFileSync(new URL('../pipeline/manual/station-names.csv', import.meta.url), 'utf8')).map((r) => [r.ja, r.ko]));
  const app = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const pairs = [...app.matchAll(/\w+:\['([^']+)','([^']+)'/g)].map((m) => [m[1], m[2]]);
  // 이름이 같은 역이 여럿이면 도쿄에 가장 가까운 것
  const by = new Map();
  const d = (s) => (s.lat - 35.68) ** 2 + (s.lng - 139.76) ** 2;
  for (const s of st) {
    const key = s.name.replace(/ケ/g, 'ヶ');
    if (!by.has(key) || d(s) < d(by.get(key))) by.set(key, s);
  }
  let n = 0, same = 0;
  const diff = [];
  for (const [ko, ja] of pairs) {
    const s = by.get(ja.replace(/ケ/g, 'ヶ'));
    if (!s) continue;
    n++;
    const got = stationKo(s, manual).ko;
    if (got.replace(/ /g, '') === ko.replace(/ /g, '')) same++; else diff.push(`${ja}: ${ko} / ${got}`);
  }
  assert.ok(n >= 55, `대조한 역 ${n}개`);
  assert.ok(same / n >= 0.93, `같은 것 ${same}/${n}\n${diff.join('\n')}`);
});
