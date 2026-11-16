const OPEN_CALL_STATUS = { review: "review", shortlisted: "review", selected: "confirmed", rejected: "rejected" };
const SALON_STATUS = { submitted: "review", waitlisted: "review", approved: "confirmed", rejected: "rejected", cancelled: "cancelled" };

const isOpenCall = (app) => app?.trackType === "open-call" || Boolean(app?.openCallId || app?.openCallTitle);
const isSalon = (app) => app?.trackType === "salon" || Boolean(app?.salonId || app?.salonTitle);

// Each track records its decision differently; this puts them on one scale.
// An open call's own status stays "review" for life, its decision is openCallReviewStatus.
export const getDecisionStatus = (app) => {
  if (isOpenCall(app)) return OPEN_CALL_STATUS[app.openCallReviewStatus] || "review";
  if (isSalon(app)) return SALON_STATUS[app.status] || app.status;
  return app?.status;
};

// Salon lists keep their own status names; only an open call's status hides its decision.
export const getListStatus = (app) => (isOpenCall(app) ? getDecisionStatus(app) : app?.status);

export const getApplicationStats = (applications) => ({
  total: applications.length,
  pending: applications.filter((app) => getDecisionStatus(app) === "review").length,
  confirmed: applications.filter((app) => getDecisionStatus(app) === "confirmed").length,
});

// Overview dashboard ---------------------------------------------------------

export const TRACKS = [
  { id: "open-call", label: "오픈콜", adminTab: "openCalls" },
  { id: "salon", label: "SALON", adminTab: "salons" },
  { id: "rental", label: "공간 대관", adminTab: "inquiries" },
  { id: "collaboration", label: "협업 문의", adminTab: "inquiries" },
];

export const getTrackId = (app) => {
  if (isSalon(app)) return "salon";
  if (isOpenCall(app)) return "open-call";
  if (app?.trackType === "collaboration") return "collaboration";
  return "rental";
};

const DECISIONS = ["review", "confirmed", "rejected"];
const decisionBucket = (app) => {
  const status = getDecisionStatus(app);
  return DECISIONS.includes(status) ? status : "other";
};

const submittedMs = (app) => {
  const value = app?.submittedAt;
  if (!value) return null;
  if (typeof value.seconds === "number") return value.seconds * 1000;
  if (typeof value.toMillis === "function") return value.toMillis();
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
};

const dayKey = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const emptyBreakdown = () => ({ total: 0, review: 0, confirmed: 0, rejected: 0, other: 0 });

// Everything the 신청 현황 overview draws, from the raw application list.
export const getApplicationOverview = (applications = [], { days = 30, now = Date.now() } = {}) => {
  const byTrack = Object.fromEntries(TRACKS.map((track) => [track.id, emptyBreakdown()]));
  const openCalls = new Map();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const daily = Array.from({ length: days }, (_, index) => {
    const d = new Date(start);
    d.setDate(start.getDate() + index);
    return { date: dayKey(d.getTime()), count: 0 };
  });
  const dailyIndex = new Map(daily.map((entry, index) => [entry.date, index]));
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  let lastWeek = 0;

  for (const app of applications) {
    const track = getTrackId(app);
    const bucket = decisionBucket(app);
    byTrack[track].total += 1;
    byTrack[track][bucket] += 1;

    if (track === "open-call") {
      const id = app.openCallId || app.openCallTitle || "unknown";
      if (!openCalls.has(id)) openCalls.set(id, { id: app.openCallId || "", title: app.openCallTitle || "제목 없음", ...emptyBreakdown(), shortlisted: 0 });
      const call = openCalls.get(id);
      call.total += 1;
      call[bucket] += 1;
      if (app.openCallReviewStatus === "shortlisted") call.shortlisted += 1;
    }

    const ms = submittedMs(app);
    if (ms === null) continue;
    if (ms >= weekAgo && ms <= now) lastWeek += 1;
    const index = dailyIndex.get(dayKey(ms));
    if (index !== undefined) daily[index].count += 1;
  }

  return {
    ...getApplicationStats(applications),
    lastWeek,
    byTrack,
    daily,
    openCalls: [...openCalls.values()].sort((a, b) => b.total - a.total),
  };
};
