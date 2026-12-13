// 안내·출처 (설계 8-10, 11장)
import { h } from '../ui/dom.js';
import { fetchJSON } from '../core/store.js';

const sec = (title, ...body) => h('section', {}, h('h2', {}, title), ...body);
const ul = (...items) => h('ul', {}, ...items.map((x) => h('li', {}, x)));
const a = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const jp = (t) => h('span', { lang: 'ja', class: 'jp' }, t);

export async function show(root) {
  const meta = await fetchJSON('meta.json').catch(() => null);
  const n = meta?.names || {};
  root.replaceChildren(h('article', { class: 'page about' },
    h('h1', {}, '안내·출처'),
    h('p', { class: 'lead' }, '일본 전체 철도를 실제 지도와 쉬운 노선도로 보고, 역 이름을 한글로 읽고, 대략적인 길을 찾는 무료 웹앱입니다.'),

    sec('먼저 알아 두세요',
      ul('공식 서비스가 아니며 어느 철도회사와도 관계가 없습니다.',
        `노선과 역은 일본 국토교통성의 공공 자료(역 ${meta?.asOf?.stations || '2025년판'}, 선로 ${meta?.asOf?.tracks || '2023년판'})를 바탕으로 합니다. 그 뒤에 생기거나 없어진 역은 빠져 있을 수 있습니다.`,
        '경로는 시간표, 운임, 급행 여부를 보지 않고 정거장 수와 거리로 고른 대략적인 길입니다. 실제로 더 빠른 열차나 더 싼 길이 있을 수 있습니다.',
        "역 이름에 '자동 변환' 표시가 붙은 것은 사람이 확인하지 않은 한글 이름입니다.",
        '출발 전에는 꼭 각 철도회사의 안내를 확인하세요.')),

    sec('한글 역 이름은 이렇게 만들었습니다',
      h('p', {}, '역의 일본어 읽기(가나)를 국립국어원 외래어 표기법(일본어 표기)에 맞춰 한글로 바꿨습니다. 그래서 "쓰키지", "도쿄"처럼 적습니다. 검색에서는 "츠키지", "토쿄"처럼 흔히 쓰는 표기도 찾아 줍니다.'),
      h('p', {}, '공항과 터미널 이름만 뜻으로 옮겼습니다(예: "나리타공항 (제1터미널)"). 큰 역과 여행자가 많이 찾는 역은 읽기를 하나하나 대조했지만, 현지 표지판과 맞춰 본 것은 아닙니다.'),
      ul(`가나 읽기와 로마자 읽기가 서로 맞은 역: ${n.a ?? '-'}개`,
        `읽기가 하나뿐인 역: ${n.b ?? '-'}개`,
        `읽기 자료가 없거나 서로 달라 확인이 필요한 역 ('자동 변환 · 불확실'): ${n.c ?? '-'}개`,
        `손으로 정한 이름: ${n.h ?? '-'}개`)),

    sec('경로 찾기는 이렇게 계산합니다',
      h('p', {}, '열차 종류별 대략의 속도(신칸센 시속 200km, 일반 철도 45km, 지하철 32km 등)와 갈아타기에 드는 시간(8분)을 더해 가장 짧은 길을 고릅니다. 갈아타기가 적은 길이 따로 있으면 함께 보여 줍니다. 신칸센·특급·공항 열차처럼 노선 이름이 바뀌어도 내리지 않고 이어 가는 곳은 갈아타기로 세지 않습니다.')),

    sec('자료와 지도 출처',
      ul(
        h('span', {}, '노선·역 자료: ', jp('「国土数値情報（鉄道データ）」（国土交通省）を加工して作成'), ' (국토교통성 국토수치정보 철도 데이터를 가공해 만듦). ', a('https://nlftp.mlit.go.jp/ksj/', '국토수치정보')),
        h('span', {}, '선로 도형 가공본: Geolonia ', a('https://github.com/geolonia/data-jp-railroads', 'data-jp-railroads'), ' (CC BY 4.0)'),
        h('span', {}, '역 위치와 읽기: ', a('https://github.com/mwalker/japan-railway-stations', 'japan-railway-stations'), ' (CC BY 4.0), 읽기 일부는 ', a('https://www.wikidata.org/', 'Wikidata'), ' (CC0)'),
        h('span', {}, '육지 윤곽과 도도부현 경계: ', jp('出典：地球地図日本'), ' (', a('https://github.com/dataofjapan/land', 'dataofjapan/land'), ' 변환본)'),
        h('span', {}, '배경 지도: 국토지리원 ', a('https://maps.gsi.go.jp/development/ichiran.html', '지리원 타일'), ' (연한색 지도). 지도를 볼 때마다 지리원 서버에서 불러옵니다.'),
        h('span', {}, '지도 그리기: ', a('https://maplibre.org/', 'MapLibre GL JS'), ' (BSD 3-Clause, ', h('a', { href: 'js/vendor/maplibre-gl/LICENSE.txt' }, '라이선스 전문'), ')'),
        '노선 색은 각 회사가 쓰는 색을 일반 지식으로 적은 것이며, 철도회사의 로고와 상징 그림은 쓰지 않습니다.')),

    sec('개인정보',
      ul('계정이 없고, 서버에 저장하는 것이 없습니다.',
        "'내 여행'에 담은 내용은 이 기기의 브라우저 안에만 저장됩니다. 내보내기 파일을 만들 때만 기기 밖으로 나갑니다.",
        "위치는 '위치' 버튼을 누를 때만 묻고, 기기 밖으로 보내지 않습니다.",
        '밖으로 나가는 요청은 배경 지도 타일뿐입니다. 그 서버에는 접속 주소가 전달됩니다.',
        '방문 통계 도구를 쓰지 않습니다.')),

    sec('문의', h('p', { class: 'placeholder' }, '연락 방법은 준비 중입니다.')),

    sec('바뀐 내용',
      ul(`${meta?.version || ''} 첫 판: 전국 실제 지도, 역·노선 검색, 경로 찾기, 도쿄·오사카 쉬운 노선도, 내 여행`)),
  ));
}
