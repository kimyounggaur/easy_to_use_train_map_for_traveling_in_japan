// 원천 자료 목록. 공개 사본은 커밋을 고정해 같은 파일을 받게 한다.
export const SOURCES = [
  {
    id: 'tracks',
    file: 'railroad_section_detail.geojson',
    url: 'https://raw.githubusercontent.com/geolonia/data-jp-railroads/30d4e823eaeddc76ec1ee42d4a06272c47fb2eb7/out/railroad_section_detail.geojson',
    what: '선로 도형 (국토수치정보 철도 데이터 N02 2023년판을 Geolonia가 가공)',
    license: 'CC BY 4.0 (원자료: 국토교통성)',
    credit: '「国土数値情報（鉄道データ）」（国土交通省）を加工して作成',
  },
  {
    id: 'stations',
    file: 'stations.json',
    url: 'https://raw.githubusercontent.com/mwalker/japan-railway-stations/8312667277bddb9a5b3f7e6acc143a0c016c65c5/stations.json',
    what: '역 (국토수치정보 철도 데이터 N02 2025년판 역 자료 + Wikidata 읽기)',
    license: 'CC BY 4.0 (원자료: 국토교통성), 읽기는 Wikidata CC0',
    credit: '「国土数値情報（鉄道データ）」（国土交通省）を加工して作成',
  },
  {
    id: 'land',
    file: 'japan.geojson',
    url: 'https://raw.githubusercontent.com/dataofjapan/land/9d753ba27254210900cb22645a55397670ba8205/japan.geojson',
    what: '육지 윤곽과 도도부현 경계 (지구지도일본을 dataofjapan이 변환)',
    license: '출처 표시. 영리 목적이면 저작권자(지구지도일본)에 이용 보고',
    credit: '出典：地球地図日本',
  },
  {
    id: 'n02-official',
    official: true,
    file: 'N02-24_GML.zip',
    url: 'https://nlftp.mlit.go.jp/ksj/gml/data/N02/N02-24/N02-24_GML.zip',
    what: '국토수치정보 철도 데이터 원본 (공식 서버)',
    license: 'CC BY 4.0',
    credit: '「国土数値情報（鉄道データ）」（国土交通省）を加工して作成',
  },
];
