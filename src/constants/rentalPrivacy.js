// 대관 문의서의 개인정보 안내. 내용을 바꾸면 버전도 바꿔서, 신청자가 어떤 안내에 동의했는지 남긴다.
export const RENTAL_PRIVACY_VERSION = "2026-12-27";

export const RENTAL_PRIVACY_ITEMS = [
  { label: "모으는 이유", body: "문의한 분 확인, 일정과 견적 협의, 회신과 접수 알림, FOR-CONTEXT 신청 자격 확인, 장난 문의 막기" },
  {
    label: "모으는 정보",
    body: "필수: 문의 제목, 담당자 이름, 연락처, 회신 이메일, 공간 활용 계획. FOR-CONTEXT 프로그램은 학위청구전인지 확인하기 위해 학교와 학위 과정도 필수입니다.",
    extra: "선택: 팀·브랜드명, 이용 목적, 희망 날짜와 기간, 인원, 예산, 지원 범위, 지킴이 추가 여부, 장비·설치 요청. 비워 두어도 접수됩니다.",
    more: "로그인해서 보내면 로그인 계정 정보(이메일, 계정 식별번호)가 문의와 함께 남습니다. 로그인하지 않고 보내면 장난 문의를 막기 위해 인터넷 주소(IP), 연락처, 이메일을 알아볼 수 없는 값으로 바꿔 보낸 횟수만 세고, 이 기록은 이틀 안에 지웁니다.",
  },
  {
    label: "보관 기간",
    body: "문의가 끝난 날부터 1년. 그 뒤 하루 안에 사이트에서 자동으로 지웁니다.",
    extra: "끝난 날은 접수, 추가 자료 요청, 결과 안내처럼 문의에 마지막 기록이 남은 날입니다. 대관 계약이나 결제 절차로 이어진 문의는 자동으로 지우지 않고, 계약과 결제 기록을 관련 법령에 따라 5년 동안 보관합니다.",
    more: "갤러리 메일함에 온 접수 알림 메일은 같은 기간이 지나면 갤러리가 직접 지웁니다. 로그인 계정은 문의와 따로 남으며, 요청하시면 지웁니다.",
    strong: true,
  },
  {
    label: "동의하지 않을 권리",
    body: "동의하지 않으실 수 있습니다. 다만 필수 정보가 없으면 회신할 수 없어 이 문의서로는 접수되지 않습니다.",
  },
];

// 문의서를 보낼 때 실제로 정보가 가는 곳만 적는다 (submit-application, inquiryNotifications).
export const RENTAL_PRIVACY_PROCESSORS = [
  { name: "Google LLC (Firebase, Gmail)", work: "로그인, 문의 저장, 알림 메일 수신", items: "문의 내용 전체, 로그인한 경우 계정 정보", place: "미국 등 Google 데이터 센터", keep: "위 보관 기간과 같음 (로그인 계정은 삭제를 요청하실 때까지)", contact: "firebase.google.com/support" },
  { name: "Netlify, Inc.", work: "사이트와 접수 기능 운영", items: "문의 내용 전체와 인터넷 주소(IP), 로그인한 경우 계정 정보", place: "미국", keep: "접수를 처리하는 동안", contact: "privacy@netlify.com" },
  { name: "Plus Five Five, Inc. (Resend)", work: "갤러리에 문의 알림 메일 발송, 로그인하지 않은 신청자에게 접수 확인 메일 발송", items: "문의 내용 전체", place: "미국", keep: "발송 뒤 30일", contact: "privacy@resend.com" },
  { name: "솔라피(SOLAPI)", work: "신청자에게 카카오 알림톡 발송", items: "이름, 연락처, 문의 제목, 희망 날짜, 이용 목적", place: "국내", keep: "발송 뒤 1년", contact: "contact@solapi.com" },
];
