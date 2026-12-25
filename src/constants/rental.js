export const RENTAL_SECTIONS = [
  { href: "#programs", label: "PROGRAMS" },
  { href: "#support", label: "INCLUDED" },
  { href: "#steps", label: "STEPS" },
  { href: "#faq", label: "FAQ" },
  { href: "#inquiry", label: "INQUIRY" },
];

export const RENTAL_EMAIL = "support@unframe.kr";
export const RENTAL_PHONE = "0502-5553-6671";

// To swap a photo, replace the file in public/images/rental under the same name and update its texts here.
// Frames crop to fit, so any landscape photo works; 1600px wide or more stays sharp in the enlarged view.
export const ROOM_PHOTOS = [
  {
    src: "/images/rental/room-exhibition.webp",
    frame: "wide",
    tag: "Exhibition",
    title: "All I Want For Christmas Is Art",
    note: "2026.12 · 전시 전경",
    alt: "작은 그림들이 흰 벽을 따라 걸린 108호 전시장, 지나가는 관람객은 흐릿하게 찍힘",
  },
  {
    src: "/images/rental/room-salon.webp",
    frame: "tall",
    tag: "Salon",
    title: "UNFRAME SALON Vol.2 〈아님 망고〉",
    note: "2026.08 · 프로젝터 화면과 긴 나무 테이블",
    alt: "긴 나무 테이블에 둘러앉은 참가자들의 뒷모습과 정면의 프로젝터 화면",
  },
  {
    src: "/images/rental/room-entrance.webp",
    frame: "base",
    tag: "Salon",
    title: "같은 날, 입구 쪽",
    note: "2026.08 · 창과 나무 바닥",
    alt: "입구 쪽 창과 나무 바닥, 오가는 참가자들",
  },
  {
    src: "/images/rental/room-install-1.webp",
    frame: "base",
    tag: "Install",
    title: "최재섭 《fOUR SEASON》 설치",
    note: "2026.04 · 프리오프닝 준비",
    alt: "천장 격자 아래에서 큰 그림을 벽에 거는 두 사람의 뒷모습",
  },
  {
    src: "/images/rental/room-install-2.webp",
    frame: "base",
    tag: "Install",
    title: "같은 전시, 벽 패널 작업",
    note: "2026.04 · 프리오프닝 준비",
    alt: "나무 틀이 있는 벽 패널을 손보는 사람",
  },
];

export const ROOM_SIZE = [
  { value: "8 × 6.2", unit: "m", label: "직사각형 전시장" },
  { value: "3.8", unit: "m", label: "층고" },
  { value: "1", unit: "시간", label: "작가·귀빈 무료 주차" },
];

export const INCLUDED_ITEMS = [
  { label: "Curatorial Note", title: "작품 세계를 전하는 글", body: "모든 전시 프로그램에 담습니다." },
  { label: "Exhibition OST", title: "전시를 위한 음악", body: "모든 전시 프로그램에 포함됩니다." },
  { label: "전시 장비", title: "빛과 소리, 영상", body: "레일 스포트라이트, 미디어 프로젝터, 사운드 시스템." },
  {
    label: "알리는 일과 여는 날",
    title: "홍보와 오프닝",
    body: "SNS 공식 채널 게시, 현수막과 엽서 제작을 지원하고, 오프닝 리셉션의 다과를 함께 준비합니다.",
  },
];

export const ARTIST_TASKS = [
  "작품 포장, 운송, 설치와 철수, 공간 원상복구",
  "홍보물을 위한 고화질 작품 사진, 작가 노트, 캡션 목록",
  "작품 보험은 선택이며, 갤러리는 고의나 중과실이 없는 한 파손과 도난에 책임을 지지 않습니다",
];

export const RENTAL_STEPS = [
  { title: "문의", body: "목적과 희망 일정, 예상 인원, 설치 계획을 보내 주세요. 정해지지 않은 항목은 미정으로 남겨도 됩니다." },
  { title: "일정·적합성 검토", body: "계획이 공간과 맞는지, 희망 기간에 운영할 수 있는지 함께 살펴봅니다." },
  { title: "견적·조건 안내", body: "이용 범위와 필요한 지원을 정리해 비용과 조건을 안내드립니다." },
  { title: "계약·입금", body: "조건을 확정한 뒤 계약과 입금으로 일정을 잡습니다." },
  { title: "반입·운영·철수", body: "작품과 장비를 반입해 운영하고, 종료 후 철수와 공간 원상복구로 마무리합니다." },
];

export const RENTAL_FAQ = [
  { question: "일정이나 예산이 아직 미정이어도 문의할 수 있나요?", answer: "네. 정해진 내용만 입력해 주세요. 희망 날짜는 비워 두고, 이용 시간이나 예산은 미정으로 남길 수 있습니다." },
  { question: "대관 비용과 이용 가능 일정은 어디서 확인하나요?", answer: "전시 프로그램은 이 페이지의 금액을 기준으로 삼습니다. 공간만 이용하는 경우의 비용과 이용 가능 일정은 행사 목적과 기간, 필요한 지원을 검토한 뒤 개별 안내드립니다." },
  { question: "프로그램 금액 외에 추가 비용이 있나요?", answer: "기본 운영 범위 안에서는 별도의 추가 비용이 없습니다. 다만 개별 인쇄물 제작, 특수 장비 렌탈, 별도 외주 작업 등 선택 사항은 추가될 수 있습니다." },
  { question: "대관 문의와 협업 제안은 어떻게 다른가요?", answer: "공간 이용이 중심이라면 대관 문의를, 언프레임과 공동 기획하거나 콘텐츠를 함께 만들고 싶다면 협업 문의를 이용해 주세요." },
  { question: "개인전이 아닌 그룹전이나 팀 단위도 가능한가요?", answer: "네, 가능합니다. 팀 단위 프로젝트나 그룹 전시도 신청하실 수 있으며, 원활한 진행을 위해 대표자 한 분을 지정해 주시면 됩니다." },
  { question: "학생이나 신진 작가도 신청할 수 있나요?", answer: "물론입니다. 언프레임은 경력보다 작품의 철학, 공간과의 조화, 그리고 시도의 진정성을 더 중요하게 봅니다." },
  { question: "전시 외에 공연이나 워크숍도 가능한가요?", answer: "브랜드와 공간의 방향에 잘 맞는다면 퍼포먼스, 아티스트 토크, 원데이 클래스 등 다양한 형태도 가능합니다. 문의서에 상세 내용을 함께 적어 주세요." },
  { question: "디렉터 상주는 구체적으로 어떤 도움을 주나요?", answer: "전시장 오픈과 마감, 관람객 응대, 작품 설명, 구매 문의 대응, 현장 컨디션 관리까지 전반적인 운영을 디렉터가 함께 맡습니다." },
  { question: "작품 판매가는 작가가 직접 결정하나요?", answer: "네, 판매가는 작가가 직접 정하는 것을 원칙으로 합니다. 필요하신 경우에는 시장 시세와 공간 특성을 바탕으로 디렉터가 가격 설정 가이드를 드릴 수 있습니다." },
  { question: "일정을 확정했다가 취소하면 어떻게 되나요?", answer: "일정 확정 이후 취소 시점에 따라 조정이 필요할 수 있습니다. 세부 기준은 진행 단계에서 별도로 안내드립니다." },
];
