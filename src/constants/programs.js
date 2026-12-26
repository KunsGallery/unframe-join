import { isStructuredRental } from "../lib/rentalDates.js";

// Every program includes these, so each program's own details list only what sets it apart.
export const SHARED_PROGRAM_DETAILS = ["Curatorial Note", "Exhibition OST"];

export const PROGRAMS = [
  {
    id: "for-context",
    name: "FOR-CONTEXT",
    price: 130,
    badge: "Graduate / Emerging",
    subtitle: "학위청구전 연계 전시",
    // Already a special price: never discounted, and only for the exhibitions it was set for.
    specialPrice: "학위청구전 특별가",
    eligibility: "석박사 학위청구전만 신청할 수 있습니다.",
    insteadId: "on-stage",
    description:
      "석박사 청구전의 깊이 있는 결과물을 전문 갤러리 씬으로 확장합니다.",
    details: [
      "석박사 청구전 결과물을 갤러리 문맥으로 확장",
      "기본 온라인 홍보 지원",
    ],
  },
  {
    id: "on-stage",
    name: "ON-STAGE",
    price: 190,
    badge: "Standard",
    subtitle: "작가의 새로운 시도",
    description:
      "신진 작가들의 새로운 시도가 가장 돋보일 수 있는 구성입니다.",
    details: [
      "신진 작가의 실험적 시도에 적합한 구성",
      "기본 온라인/오프라인 지원",
    ],
  },
  {
    id: "un-frame",
    name: "UN-FRAME",
    price: 250,
    badge: "Unframe Special",
    subtitle: "디렉팅이 집중된 메인 프로그램",
    description:
      "홍보부터 프로젝트 기획까지 언프레임의 모든 역량이 집중됩니다.",
    details: [
      "언프레임의 메인 디렉팅이 집중되는 구성",
      "홍보부터 프로젝트 기획까지 밀도 있게 대응",
    ],
  },
  {
    id: "beyond-view",
    name: "BEYOND-VIEW",
    price: 310,
    badge: "Extended",
    subtitle: "외부 접점의 확장",
    description:
      "팟캐스트, 매거진 등 매체를 통해 작업의 세계를 넓게 전파합니다.",
    details: [
      "매거진, 팟캐스트 등 외부 매체 확장에 적합",
      "전시 이후 기록성과 파급력까지 고려한 구성",
    ],
  },
];

export const PROGRAM_MAP = PROGRAMS.reduce((acc, program) => {
  acc[program.id] = program;
  return acc;
}, {});

// The inquiry form's support scope for a program, and the program it names.
export const programScope = (program) => `전시 프로그램: ${program.name}`;
export const programFromScope = (scope) => PROGRAMS.find((program) => programScope(program) === scope) ?? null;
// What a discount applies to. Program prices are for exhibitions; 4-day and one-day rentals are priced by quote,
// so they have no listed offer. A special-price program is left out whatever the dates.
export const discountTarget = ({ durationMode, supportScope }) => {
  const program = programFromScope(supportScope);
  if (program?.specialPrice) return { excluded: true };
  return { offer: durationMode === "week" || !isStructuredRental(durationMode) ? program : null };
};
export const DEGREE_COURSES = ["석사 과정", "박사 과정", "석박사 통합 과정"];

// Schedules store a copy of their program, price included. Re-saving one keeps the agreed copy unless the program itself changes.
export const resolveScheduleProgram = (savedProgram, selectedProgramId) => {
  if (savedProgram && savedProgram.id === selectedProgramId) return savedProgram;
  return PROGRAM_MAP[selectedProgramId] || null;
};
