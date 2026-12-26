import React, { useEffect, useMemo, useState } from "react";
import SalonImageAnswer from "../components/ui/SalonImageAnswer";
import InquiryAnswers from "../components/ui/InquiryAnswers";
import {
  Activity,
  FileText,
  Users,
  CheckCircle,
  Calendar,
  ChevronUp,
  ChevronDown,
  Paperclip,
  Image as ImageIcon,
  Globe,
  BarChart3,
  Plus,
  Pencil,
  Trash2,
  X,
  Search,
  Filter,
  ArrowUpDown,
  Mail,
  NotebookPen,
} from "lucide-react";
import {
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import {
  getSnsOrWebsiteLinkLabel,
  normalizeSnsOrWebsiteUrl,
} from "../lib/links";
import { getListStatus } from "../lib/applicationStats";
import ApplicationOverview from "./admin/ApplicationOverview";
import AdminLink from "../components/ui/AdminLink";
import StoredFileAnchor from "../components/ui/StoredFileAnchor";
import DetailItem from "../components/ui/DetailItem";
import { PROGRAMS } from "../constants/programs";
import { civilAdd, civilDaysBetween, formatMatchesDates, parseCivilDate, RENTAL_FORMATS, rentalDisplay, scheduleText } from "../lib/rentalDates";
import { callSalonFunction } from "../lib/salonApi";
import { GUEST_INQUIRY_LABEL, RENTAL_EMAIL } from "../constants/rental";
import { eventSummary } from "../lib/rentalEvent";
import RentalCalendarControls from "./admin/RentalCalendarControls";
import { sendApplicationStatusEmail } from "../lib/uploads";
import NotificationTestPanel from "./admin/NotificationTestPanel";
import JoinHomeContentManager from "./admin/JoinHomeContentManager";
import OpenCallMessageSettingsManager from "./admin/OpenCallMessageSettingsManager";
import OpenCallManager from "./admin/OpenCallManager";
import JoinTrackManager from "./admin/JoinTrackManager";
import RentalPhotoManager from "./admin/RentalPhotoManager";
import JoinPopupManager from "./admin/JoinPopupManager";
import SalonManager from "./admin/SalonManager";
import { isAdminEmail } from "../constants/admin";

const SYSTEM_SECTIONS = [
  { id: "test", label: "발송 테스트" },
  { id: "messages", label: "오픈콜 메시지" },
  { id: "account", label: "계정 상태" },
];

const ADMIN_TABS = [
  { id: "applications", group: "운영", label: "신청 현황", description: "트랙별 신청 흐름과 심사 진행을 한눈에 봅니다. 항목을 누르면 해당 관리 화면으로 이동합니다." },
  { id: "openCalls", group: "심사·모집", label: "오픈콜", description: "공고, 신청 양식과 지원자 심사를 관리합니다." },
  { id: "salons", group: "심사·모집", label: "살롱", description: "SALON 행사, 참가 승인, QR과 체크인을 관리합니다." },
  { id: "inquiries", group: "심사·모집", label: "대관·협업 문의", description: "공간 대관과 협업 제안을 검토하고 일정을 확정합니다." },
  { id: "joinHome", group: "사이트 콘텐츠", label: "메인 문구", description: "JoinHome 상단의 히어로와 브랜드 노트를 수정합니다." },
  { id: "joinTracks", group: "사이트 콘텐츠", label: "메인 입구", description: "JoinHome에서 보여줄 트랙의 문구와 상태를 조정합니다." },
  { id: "popups", group: "사이트 콘텐츠", label: "팝업", description: "JoinHome 팝업과 피쳐드 공지를 관리합니다." },
  { id: "rentalPhotos", group: "사이트 콘텐츠", label: "대관 사진", description: "대관 페이지의 공간 사진과 설명을 바꿉니다." },
  { id: "system", group: "설정", label: "시스템", description: "메일·알림톡 발송 테스트, 오픈콜 메시지, 계정 상태를 확인합니다." },
];

const getCustomFieldAnswerOrder = (fieldId, answer, index) => {
  const explicitOrder = Number(answer?.order);
  if (Number.isFinite(explicitOrder)) return explicitOrder;

  const timestampLikeId = Number(String(fieldId).match(/\d{10,}/)?.[0]);
  return Number.isFinite(timestampLikeId) ? timestampLikeId : index;
};

const getCustomFieldAnswersList = (answers) =>
  Object.entries(answers || {})
    .map(([fieldId, answer], index) => ({
      fieldId,
      label: answer?.label || fieldId,
      type: answer?.type || "text",
      value: answer?.value,
      order: getCustomFieldAnswerOrder(fieldId, answer, index),
    }))
    .sort((a, b) => a.order - b.order);

const getCustomFieldAnswerDisplayValue = (answer) => {
  if (!answer) return "-";
  if (answer.type === "checkbox") {
    return answer.value === true ? "예" : "아니오";
  }
  if (Array.isArray(answer.value)) {
    return answer.value.filter(Boolean).join(", ") || "-";
  }
  if (answer.value && typeof answer.value === "object") {
    const selected = answer.value.selected;
    return selected?.title || answer.value.manual || "-";
  }

  const text = String(answer.value ?? "").trim();
  return text || "-";
};

const getMusicAnswerLink = (answer) => {
  if (!answer?.value || typeof answer.value !== "object") return "";
  return answer.value.selected?.url || answer.value.manual || "";
};

const renderCustomFieldAnswerValue = (answer) => {
  if (answer?.type === "image") return <SalonImageAnswer answer={answer} />;
  const displayValue = getCustomFieldAnswerDisplayValue(answer);
  const link = answer?.type === "music" ? getMusicAnswerLink(answer) : "";
  if (!link) return displayValue;
  return (
    <>
      <span className="block">{displayValue}</span>
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#004aad] px-3 py-2 text-[10px] font-black uppercase tracking-[0.12em] text-white"
      >
        <Globe size={13} />
        YouTube에서 열기
      </a>
    </>
  );
};

const DashboardPanel = ({ children, className = "" }) => (
  <section
    className={`rounded-[28px] border-2 border-zinc-900 bg-white p-4 shadow-[3px_3px_0px_#000] md:p-6 ${className}`}
  >
    {children}
  </section>
);

const BLOCKING_STATUSES = ["confirmed", "planned", "preparing", "payment_pending"];

const DEFAULT_MANUAL_BLOCK = {
  startDate: "",
  durationDays: 7,
  blockStatus: "planned",
  blockTitle: "",
  blockOwner: "",
  partnerType: "internal",
  selectedProgramId: "",
  withSetup: true,
};

const getStatusLabel = (status) => {
  if (status === "planned") return "기획";
  if (status === "preparing") return "준비중";
  if (status === "confirmed") return "확정";
  if (status === "payment_pending") return "결제 대기";
  if (status === "review") return "심사중";
  if (status === "rejected") return "거절";
  if (status === "additional_requested") return "추가자료 요청";
  return status || "-";
};

const getProgramLabel = (program) => {
  if (!program) return "-";
  return `${program.name} · ${program.price}만원`;
};

const isSalonApplication = (app) =>
  app?.trackType === "salon" || Boolean(app?.salonId || app?.salonTitle);

const isOpenCallApplication = (app) =>
  app?.trackType === "open-call" || Boolean(app?.openCallId || app?.openCallTitle);

const isRentalInquiry = (app) =>
  !isSalonApplication(app) && !isOpenCallApplication(app) && app?.trackType !== "collaboration";

const getTrackLabel = (appOrTrackType) => {
  const app =
    typeof appOrTrackType === "string" ? { trackType: appOrTrackType } : appOrTrackType;
  if (isSalonApplication(app)) return "SALON";
  if (isOpenCallApplication(app)) return "오픈콜";
  if (app?.trackType === "collaboration") return "협업 문의";
  return "공간 대관";
};

const getApplicationTitle = (app) =>
  app?.salonTitle || app?.openCallTitle || app?.exhibitionTitle || app?.title || "제목 없음";

const getApplicationDateKey = (app) => {
  if (app?.selectedDate) return app.selectedDate;
  if (app?.submittedAt?.seconds) {
    return new Date(app.submittedAt.seconds * 1000).toISOString().slice(0, 10);
  }
  return "";
};

const getApplicationGroupLabel = (app) => {
  if (isSalonApplication(app)) return "SALON";
  if (isOpenCallApplication(app)) return "오픈콜";
  return app?.rentalStartDate || app?.date || app?.selectedDate || "미정";
};

const formatSentAt = (value) => {
  if (!value) return "";
  try {
    const date =
      typeof value?.toDate === "function" ? value.toDate() : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("ko-KR", {
      month: "2-digit",
      day: "2-digit",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch {
    return "";
  }
};

const DeliveryStatusItem = ({ label, value, tone = "default" }) => {
  const active = !!value;

  const toneClass =
    tone === "blue"
      ? active
        ? "bg-[#004aad]/10 text-[#004aad] border-[#004aad]/20"
        : "bg-zinc-50 text-zinc-400 border-zinc-200"
      : tone === "amber"
      ? active
        ? "bg-amber-50 text-amber-700 border-amber-200"
        : "bg-zinc-50 text-zinc-400 border-zinc-200"
      : tone === "red"
      ? active
        ? "bg-red-50 text-red-600 border-red-200"
        : "bg-zinc-50 text-zinc-400 border-zinc-200"
      : active
      ? "bg-green-50 text-green-700 border-green-200"
      : "bg-zinc-50 text-zinc-400 border-zinc-200";

  return (
    <div className={`rounded-2xl border px-4 py-3 ${toneClass}`}>
      <p className="text-[10px] font-black uppercase tracking-[0.18em] mb-1">
        {label}
      </p>
      <p className="text-xs font-black">
        {active ? `발송됨 · ${formatSentAt(value)}` : "미발송"}
      </p>
    </div>
  );
};

const AdminField = ({
  label,
  required = false,
  hint = "",
  example = "",
  value,
  onChange,
  placeholder = "",
  textarea = false,
  rows = 4,
}) => {
  const sharedClassName =
    "w-full rounded-[18px] border-2 border-zinc-900 bg-white p-4 text-sm font-medium text-zinc-900 outline-none resize-none transition-all focus:border-[#004AAD] focus:shadow-[2px_2px_0px_#000]";

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <p className="text-[10px] font-black uppercase tracking-[0.22em] text-zinc-400">
          {label}
        </p>
        {required && (
          <span className="px-2 py-1 rounded-full bg-red-50 text-red-500 text-[9px] font-black uppercase tracking-[0.15em]">
            Required
          </span>
        )}
      </div>

      {hint ? (
        <p className="text-xs font-bold text-zinc-500 leading-relaxed break-keep">
          {hint}
        </p>
      ) : null}

      {example ? (
        <div className="rounded-2xl border border-dashed border-[#004aad]/20 bg-[#004aad]/5 px-4 py-3">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#004aad] mb-1">
            예시
          </p>
          <p className="text-xs font-bold text-zinc-600 whitespace-pre-wrap break-keep">
            {example}
          </p>
        </div>
      ) : null}

      {textarea ? (
        <textarea
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          rows={rows}
          className={sharedClassName}
        />
      ) : (
        <input
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className={sharedClassName.replace("resize-none", "")}
        />
      )}
    </div>
  );
};

const ApplicantPreviewCard = ({ eyebrow, title, description, note }) => (
  <div className="rounded-[22px] border border-[#004aad]/15 bg-[#004aad]/5 p-5">
    <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#004aad] mb-2">
      신청자에게 이렇게 보입니다
    </p>
    <div className="rounded-[18px] border border-white/80 bg-white p-4">
      {eyebrow ? (
        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400 mb-2">
          {eyebrow}
        </p>
      ) : null}

      <h6 className="text-base font-black text-zinc-900 mb-2 break-keep">
        {title || "-"}
      </h6>

      {description ? (
        <p className="text-sm font-bold text-zinc-600 whitespace-pre-wrap break-keep leading-relaxed">
          {description}
        </p>
      ) : null}

      {note ? (
        <div className="mt-4 rounded-2xl border-2 border-zinc-900 bg-zinc-50 p-4 shadow-[2px_2px_0px_#000]">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400 mb-2">
            추가 노출 메모
          </p>
          <p className="text-sm font-bold text-zinc-700 whitespace-pre-wrap break-keep leading-relaxed">
            {note}
          </p>
        </div>
      ) : null}
    </div>
  </div>
);

const AdminNotice = ({ title, body, tone = "blue" }) => {
  const toneClass =
    tone === "amber"
      ? "border-amber-200 bg-amber-50 text-amber-900"
      : tone === "red"
      ? "border-red-200 bg-red-50 text-red-900"
      : "border-[#004aad]/15 bg-[#004aad]/5 text-zinc-700";

  return (
    <div className={`rounded-[18px] border p-4 ${toneClass}`}>
      <p className="text-[10px] font-black uppercase tracking-[0.18em] mb-2">
        {title}
      </p>
      <p className="text-xs font-bold leading-relaxed whitespace-pre-wrap break-keep">
        {body}
      </p>
    </div>
  );
};

const AdminAuthDebug = ({ user, isAdmin }) => {
  const providerIds = Array.from(
    new Set(
      (user?.providerData || [])
        .map((provider) => provider?.providerId)
        .filter(Boolean)
    )
  );
  const providerLabel =
    providerIds.length > 0
      ? providerIds.join(", ")
      : user?.providerId || (user?.isAnonymous ? "anonymous" : "-");

  return (
    <div className="rounded-[28px] border-2 border-zinc-900 bg-[#004AAD]/8 p-5 shadow-[3px_3px_0px_#000]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#004aad]">
            Admin Auth Debug
          </p>
          <h4 className="mt-2 text-lg font-black text-zinc-900">현재 로그인 정보</h4>
        </div>

        <div
          className={`rounded-full border-2 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] shadow-[2px_2px_0px_#000] ${
            isAdmin
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          관리자 권한 예상 여부: {isAdmin ? "YES" : "NO"}
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-[22px] border border-white/80 bg-white p-4">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400">
            현재 로그인 이메일
          </p>
          <p className="mt-2 break-all text-sm font-bold text-zinc-900">
            {user?.email || "-"}
          </p>
        </div>

        <div className="rounded-[22px] border border-white/80 bg-white p-4">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400">
            현재 uid
          </p>
          <p className="mt-2 break-all text-sm font-bold text-zinc-900">
            {user?.uid || "-"}
          </p>
        </div>

        <div className="rounded-[22px] border border-white/80 bg-white p-4">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400">
            Provider
          </p>
          <p className="mt-2 break-all text-sm font-bold text-zinc-900">
            {providerLabel}
          </p>
        </div>

        <div className="rounded-[22px] border border-white/80 bg-white p-4">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400">
            관리자 이메일 목록 포함
          </p>
          <p className="mt-2 text-sm font-bold text-zinc-900">
            {isAdminEmail(user?.email) ? "YES" : "NO"}
          </p>
        </div>
      </div>
    </div>
  );
};

const AdminDashboard = ({ applications, reservations, db, appId, user, isAdmin }) => {
  const [rejectId, setRejectId] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [activeDetailTool, setActiveDetailTool] = useState({});
  const [activeAdminTab, setActiveAdminTab] = useState("applications");
  const [systemSection, setSystemSection] = useState(SYSTEM_SECTIONS[0].id);

  const [manualBlock, setManualBlock] = useState(DEFAULT_MANUAL_BLOCK);
  const [editingScheduleId, setEditingScheduleId] = useState(null);
  const [editingScheduleVersion, setEditingScheduleVersion] = useState(0);
  const [calendarBusy, setCalendarBusy] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [programFilter, setProgramFilter] = useState("all");
  const [partnerFilter, setPartnerFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("date-desc");
  const [applicationScope, setApplicationScope] = useState("rental");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("adminTab");
    if (ADMIN_TABS.some((tab) => tab.id === requested)) setActiveAdminTab(requested);
  }, []);

  const [openCallFocus, setOpenCallFocus] = useState(null);
  const changeApplicationScope = (scope) => {
    setApplicationScope(scope);
    setSortOrder(scope === "collaboration" ? "submitted-desc" : "date-desc");
    if (scope !== "rental") {
      setProgramFilter("all");
      setPartnerFilter("all");
    }
  };

  const selectAdminTab = (id) => {
    setActiveAdminTab(id);
    const params = new URLSearchParams(window.location.search);
    params.set("view", "admin");
    params.set("adminTab", id);
    window.history.replaceState({}, "", `${window.location.pathname}?${params.toString()}`);
  };

  const [reviewDrafts, setReviewDrafts] = useState({});
  const [guideDrafts, setGuideDrafts] = useState({});
  const [requestDrafts, setRequestDrafts] = useState({});
  const setDetailTool = (applicationId, tool) =>
    setActiveDetailTool((current) => ({
      ...current,
      [applicationId]: current[applicationId] === tool ? "" : tool,
    }));


  const managedSchedules = useMemo(() => {
    return Object.entries(reservations || {})
      .filter(([id, data]) => BLOCKING_STATUSES.includes(data.status) && parseCivilDate(data.startDate || id) !== null)
      .map(([id, data]) => ({
        id,
        startDate: data.startDate || id,
        endDate: data.endDate || civilAdd(data.startDate || id, 6),
        status: data.status,
        title: data.blockTitle || data.confirmedTitle || "예약된 일정",
        owner: data.blockOwner || data.confirmedArtist || "비공개",
        partnerType: data.partnerType || "internal",
        selectedProgram: data.selectedProgram || PROGRAMS.find((p) => p.id === data.programId) || null,
        manualEntry: data.manualEntry === true,
        format: data.format || (!data.manualEntry &&
          formatMatchesDates("week", data.startDate || id, data.endDate || civilAdd(data.startDate || id, 6)) ? "week" : "flexible"),
        version: data.calendarVersion || 0,
      }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [reservations]);

  const resetManualBlockForm = () => {
    setManualBlock(DEFAULT_MANUAL_BLOCK);
    setEditingScheduleId(null);
    setEditingScheduleVersion(0);
  };

  const handleEditSchedule = (schedule) => {
    setManualBlock({
      startDate: schedule.startDate,
      durationDays: civilDaysBetween(schedule.startDate, schedule.endDate) + 1,
      blockStatus: schedule.status,
      blockTitle: schedule.title,
      blockOwner: schedule.owner,
      partnerType: schedule.partnerType,
      selectedProgramId: schedule.selectedProgram?.id || "",
      withSetup: schedule.format !== "flexible",
    });
    setEditingScheduleId(schedule.id);
    setEditingScheduleVersion(schedule.version);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const manualDays = Number(manualBlock.durationDays);
  const manualEndDate = parseCivilDate(manualBlock.startDate) !== null && Number.isInteger(manualDays) && manualDays > 0 && manualDays <= 367
    ? civilAdd(manualBlock.startDate, manualDays - 1) : "";
  const manualFormat = ["week", "four_day"].find((id) => formatMatchesDates(id, manualBlock.startDate, manualEndDate));

  const handleCreateOrUpdateManualBlock = async () => {
    const days = Number(manualBlock.durationDays);
    if (calendarBusy) return;
    if (parseCivilDate(manualBlock.startDate) === null || !manualBlock.blockTitle.trim() ||
      !Number.isInteger(days) || days < 1 || days > 367) {
      alert("시작일, 일정 이름과 기간(1~367일)을 확인해 주세요.");
      return;
    }
    setCalendarBusy(true);
    try {
      await callSalonFunction("manage-rental-calendar", {
        action: editingScheduleId ? "edit_block" : "create_block",
        id: editingScheduleId || "manual_" + crypto.randomUUID(),
        version: editingScheduleVersion,
        startDate: manualBlock.startDate,
        endDate: civilAdd(manualBlock.startDate, days - 1),
        format: manualFormat && manualBlock.withSetup ? manualFormat : "flexible",
        title: manualBlock.blockTitle,
        owner: manualBlock.blockOwner,
        status: manualBlock.blockStatus,
        partnerType: manualBlock.partnerType,
        programId: manualBlock.selectedProgramId,
      });
      resetManualBlockForm();
    } catch (e) { alert(e.message || "일정 저장에 실패했습니다."); }
    finally { setCalendarBusy(false); }
  };

  const handleDeleteSchedule = async (schedule) => {
    if (calendarBusy || !schedule.manualEntry || !window.confirm("이 운영 일정을 삭제하시겠습니까?")) return;
    setCalendarBusy(true);
    try {
      await callSalonFunction("manage-rental-calendar", { action: "delete_block", id: schedule.id, version: schedule.version });
      if (editingScheduleId === schedule.id) resetManualBlockForm();
    } catch (e) { alert(e.message || "일정을 삭제하지 못했습니다."); }
    finally { setCalendarBusy(false); }
  };

  const getReviewDraft = (app) =>
    reviewDrafts[app.id] || {
      reviewSummary: app.reviewSummary || "",
      improvementSuggestions: app.improvementSuggestions || "",
    };

  const setReviewDraft = (appIdValue, key, value) => {
    setReviewDrafts((prev) => ({
      ...prev,
      [appIdValue]: {
        ...(prev[appIdValue] || {}),
        [key]: value,
      },
    }));
  };

  const getGuideDraft = (app) =>
    guideDrafts[app.id] || {
      customGuideTitle: app.customGuideTitle || "",
      customGuideIntro: app.customGuideIntro || "",
      guideNotes: app.guideNotes || "",
    };

  const setGuideDraft = (appIdValue, key, value) => {
    setGuideDrafts((prev) => ({
      ...prev,
      [appIdValue]: {
        ...(prev[appIdValue] || {}),
        [key]: value,
      },
    }));
  };

  const getRequestDraft = (app) =>
    requestDrafts[app.id] || {
      requestMessage: app.requestMessage || "",
    };

  const setRequestDraft = (appIdValue, key, value) => {
    setRequestDrafts((prev) => ({
      ...prev,
      [appIdValue]: {
        ...(prev[appIdValue] || {}),
        [key]: value,
      },
    }));
  };

  const handleSaveReviewDraft = async (app) => {
    const draft = getReviewDraft(app);

    try {
      await updateDoc(
        doc(db, "artifacts", appId, "public", "data", "applications", app.id),
        {
          reviewSummary: draft.reviewSummary || "",
          improvementSuggestions: draft.improvementSuggestions || "",
          updatedAt: serverTimestamp(),
        }
      );
      alert("검토 결과 메모가 저장되었습니다.");
    } catch (e) {
      console.error(e);
      alert("검토 결과 저장 실패");
    }
  };

  const handleSaveGuideDraft = async (app) => {
    const draft = getGuideDraft(app);

    try {
      await updateDoc(
        doc(db, "artifacts", appId, "public", "data", "applications", app.id),
        {
          customGuideTitle: draft.customGuideTitle || "",
          customGuideIntro: draft.customGuideIntro || "",
          guideNotes: draft.guideNotes || "",
          updatedAt: serverTimestamp(),
        }
      );
      alert("가이드 내용이 저장되었습니다.");
    } catch (e) {
      console.error(e);
      alert("가이드 저장 실패");
    }
  };

  const handleSaveRequestDraft = async (app) => {
    const draft = getRequestDraft(app);

    try {
      await updateDoc(
        doc(db, "artifacts", appId, "public", "data", "applications", app.id),
        {
          requestMessage: draft.requestMessage || "",
          requestUpdatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      );
      alert("추가자료 요청 문안이 저장되었습니다.");
    } catch (e) {
      console.error(e);
      alert("추가자료 요청 문안 저장 실패");
    }
  };

  const buildApplicationDetailUrl = (applicationId) => {
    if (!applicationId || typeof window === "undefined") return "";
    const origin = window.location.origin;
    return `${origin}/?view=my-page&applicationId=${encodeURIComponent(
      applicationId
    )}&app=${encodeURIComponent(applicationId)}`;
  };

  const getApplicantName = (appDoc) =>
  appDoc.name ||
  appDoc.applicantName ||
  appDoc.realName ||
  appDoc.brandName ||
  appDoc.stageName ||
  "Applicant";

const handleAction = async (appDoc, date, status, reason = "") => {
  try {
    // A guest has no page to open: the mail goes without a button, and Kakao, whose template needs a link, gets the rental page.
    const applicationDetailUrl = appDoc.guest ? "" : buildApplicationDetailUrl(appDoc.id);
    const kakaoDetailUrl = appDoc.guest ? `${window.location.origin}/rental` : applicationDetailUrl;
    const appRef = doc(
      db,
      "artifacts",
      appId,
      "public",
      "data",
      "applications",
      appDoc.id
    );

    // Rental status shares a lock with the calendar, so the server changes it.
    const isRental = isRentalInquiry(appDoc);
    if (isRental && status === "delete" && !window.confirm("이 문의를 완전히 삭제할까요? 되돌릴 수 없습니다.")) return;
    if (isRental) {
      await callSalonFunction("manage-rental-calendar", {
        applicationId: appDoc.id,
        version: appDoc.calendarVersion || 0,
        ...(status === "delete" ? { action: "delete_application" } : { action: "set_status", status }),
      });
    }

    if (appDoc.trackType === "open-call") {
      if (status === "delete") {
        await deleteDoc(appRef);
      } else if (status === "confirmed") {
        await updateDoc(appRef, {
          status: "confirmed",
          updatedAt: serverTimestamp(),
        });
      } else if (status === "additional_requested") {
        await updateDoc(appRef, {
          status: "additional_requested",
          requestMessage: reason || "",
          requestUpdatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (status === "rejected") {
        await updateDoc(appRef, {
          status: "rejected",
          rejectionReason: reason || "",
          reviewSummary: "",
          improvementSuggestions: "",
          rejectedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      setRejectId(null);
      setRejectReason("");
      alert("Updated successfully.");
      return;
    }

    if (status === "confirmed") {
      const guideDraft = getGuideDraft(appDoc);

      const mailAlreadySent = !!appDoc.approvedMailSentAt;
      const kakaoAlreadySent = !!appDoc.approvedKakaoSentAt;

      await updateDoc(appRef, {
        status: "confirmed",
        customGuideTitle: guideDraft.customGuideTitle || "",
        customGuideIntro: guideDraft.customGuideIntro || "",
        guideNotes: guideDraft.guideNotes || "",
        approvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (appDoc.applicantEmail && !mailAlreadySent) {
        try {
          await sendApplicationStatusEmail({
            type: "approved",
            applicantName: getApplicantName(appDoc),
            applicantEmail: appDoc.applicantEmail,
            exhibitionTitle: appDoc.exhibitionTitle,
            selectedDate: appDoc.selectedDate || date || "",
            selectedProgram: appDoc.selectedProgram || null,
            partnerType: appDoc.partnerType,
            applicationDetailUrl,
          });

          await updateDoc(appRef, {
            approvedMailSentAt: serverTimestamp(),
          });
        } catch (mailError) {
          console.error("approve mail failed:", mailError);
        }
      }

      if (appDoc.phone && !kakaoAlreadySent) {
        try {
          const res = await fetch("/.netlify/functions/send-kakao-alimtalk", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user?.getIdToken?.() || ""}` },
            body: JSON.stringify({
              type: "approved",
              to: appDoc.phone,
              applicantName: getApplicantName(appDoc),
              exhibitionTitle: appDoc.exhibitionTitle,
              selectedDate: appDoc.selectedDate || date || "",
              selectedProgram: appDoc.selectedProgram || null,
              applicationId: appDoc.id,
              applicationDetailUrl: kakaoDetailUrl,
            }),
          });

          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data?.error || "approve kakao failed");
          }

          await updateDoc(appRef, {
            approvedKakaoSentAt: serverTimestamp(),
          });
        } catch (kakaoError) {
          console.error("approve kakao failed:", kakaoError);
        }
      }
    } else if (status === "additional_requested") {
      const requestDraft = getRequestDraft(appDoc);
      const typedRequest = (requestDraft.requestMessage || reason || "").trim();
      // Guests cannot upload on the site, so they are told where to send what we ask for.
      const guestReply = `자료는 ${RENTAL_EMAIL}로 보내 주세요.`;
      const requestMessage = appDoc.guest && typedRequest && !typedRequest.includes(RENTAL_EMAIL) ? `${typedRequest}\n\n${guestReply}` : typedRequest;

      const mailAlreadySent = !!appDoc.additionalRequestedMailSentAt;
      const kakaoAlreadySent = !!appDoc.additionalRequestedKakaoSentAt;

      await updateDoc(appRef, {
        ...(isRental ? {} : { status: "additional_requested" }),
        requestMessage,
        requestUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (appDoc.applicantEmail && !mailAlreadySent) {
        try {
          await sendApplicationStatusEmail({
            type: "additional_requested",
            applicantName: getApplicantName(appDoc),
            applicantEmail: appDoc.applicantEmail,
            exhibitionTitle: appDoc.exhibitionTitle,
            selectedDate: appDoc.selectedDate || date || "",
            selectedProgram: appDoc.selectedProgram || null,
            partnerType: appDoc.partnerType,
            requestMessage,
            applicationDetailUrl,
          });

          await updateDoc(appRef, {
            additionalRequestedMailSentAt: serverTimestamp(),
          });
        } catch (mailError) {
          console.error("request more mail failed:", mailError);
        }
      }

      if (appDoc.phone && !kakaoAlreadySent) {
        try {
          const res = await fetch("/.netlify/functions/send-kakao-alimtalk", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user?.getIdToken?.() || ""}` },
            body: JSON.stringify({
              type: "additional_requested",
              to: appDoc.phone,
              applicantName: getApplicantName(appDoc),
              exhibitionTitle: appDoc.exhibitionTitle,
              requestMessage,
              applicationId: appDoc.id,
              applicationDetailUrl: kakaoDetailUrl,
            }),
          });

          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data?.error || "additional_requested kakao failed");
          }

          await updateDoc(appRef, {
            additionalRequestedKakaoSentAt: serverTimestamp(),
          });
        } catch (kakaoError) {
          console.error("additional_requested kakao failed:", kakaoError);
        }
      }
    } else if (status === "rejected" || status === "delete") {
      if (status === "rejected") {
        const reviewDraft = getReviewDraft(appDoc);

        const mailAlreadySent = !!appDoc.rejectedMailSentAt;
        const kakaoAlreadySent = !!appDoc.rejectedKakaoSentAt;

        await updateDoc(appRef, {
          ...(isRental ? {} : { status: "rejected" }),
          rejectionReason: reason || "",
          reviewSummary: reviewDraft.reviewSummary || "",
          improvementSuggestions: reviewDraft.improvementSuggestions || "",
          rejectedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (appDoc.applicantEmail && !mailAlreadySent) {
          try {
            await sendApplicationStatusEmail({
              type: "rejected",
              applicantName: getApplicantName(appDoc),
              applicantEmail: appDoc.applicantEmail,
              exhibitionTitle: appDoc.exhibitionTitle,
              selectedDate: appDoc.selectedDate || date || "",
              selectedProgram: appDoc.selectedProgram || null,
              partnerType: appDoc.partnerType,
              rejectionReason: reason || "",
              reviewSummary: reviewDraft.reviewSummary || "",
              improvementSuggestions:
                reviewDraft.improvementSuggestions || "",
              applicationDetailUrl,
            });

            await updateDoc(appRef, {
              rejectedMailSentAt: serverTimestamp(),
            });
          } catch (mailError) {
            console.error("reject mail failed:", mailError);
          }
        }

        if (appDoc.phone && !kakaoAlreadySent) {
          try {
            const res = await fetch("/.netlify/functions/send-kakao-alimtalk", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user?.getIdToken?.() || ""}` },
              body: JSON.stringify({
                type: "rejected",
                to: appDoc.phone,
                applicantName: getApplicantName(appDoc),
                exhibitionTitle: appDoc.exhibitionTitle,
                selectedDate: appDoc.selectedDate || date || "",
                applicationId: appDoc.id,
                applicationDetailUrl: kakaoDetailUrl,
              }),
            });

            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              throw new Error(data?.error || "reject kakao failed");
            }

            await updateDoc(appRef, {
              rejectedKakaoSentAt: serverTimestamp(),
            });
          } catch (kakaoError) {
            console.error("reject kakao failed:", kakaoError);
          }
        }
      } else if (!isRental) {
        await deleteDoc(appRef);
      }
    }

    setRejectId(null);
    setRejectReason("");
    alert("Updated successfully.");
  } catch (e) {
    console.error(e);
    alert(e.status ? e.message : "Action failed.");
    }
  };

  const filteredApplications = useMemo(() => {
      const term = searchTerm.trim().toLowerCase();

    let list = [...applications].filter((app) => {
      const matchesScope =
        applicationScope === "collaboration"
          ? app.trackType === "collaboration"
          : applicationScope === "salon"
          ? isSalonApplication(app)
          : applicationScope === "open-call"
          ? isOpenCallApplication(app)
          : isRentalInquiry(app);

      const matchesSearch =
        !term ||
        [
          app.salonTitle,
          app.exhibitionTitle,
          app.openCallTitle,
          app.applicantName,
          app.nickname,
          app.email,
          app.name,
          app.realName,
          app.stageName,
          app.brandName,
          app.phone,
          app.selectedDate,
          app.applicantEmail,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));

      const matchesStatus =
        statusFilter === "all" ? true : getListStatus(app) === statusFilter;

      const matchesProgram =
        programFilter === "all" ? true : app.selectedProgram?.id === programFilter;

      const matchesPartner =
        partnerFilter === "all" ? true : app.partnerType === partnerFilter;

      return matchesScope && matchesSearch && matchesStatus && matchesProgram && matchesPartner;
    });

    list.sort((a, b) => {
      if (sortOrder === "date-asc") return getApplicationDateKey(a).localeCompare(getApplicationDateKey(b));
      if (sortOrder === "date-desc") return getApplicationDateKey(b).localeCompare(getApplicationDateKey(a));
      if (sortOrder === "submitted-desc") {
        const aTime = a.submittedAt?.seconds || 0;
        const bTime = b.submittedAt?.seconds || 0;
        return bTime - aTime;
      }
      if (sortOrder === "submitted-asc") {
        const aTime = a.submittedAt?.seconds || 0;
        const bTime = b.submittedAt?.seconds || 0;
        return aTime - bTime;
      }
      return 0;
    });

    return list;
  }, [applications, applicationScope, searchTerm, statusFilter, programFilter, partnerFilter, sortOrder]);

  const groupedApps = useMemo(() => {
    const groups = {};
    filteredApplications.forEach((app) => {
      const groupKey = getApplicationGroupLabel(app);
      if (!groups[groupKey]) groups[groupKey] = [];
      groups[groupKey].push(app);
    });

    const entries = Object.entries(groups);
    return entries.sort((a, b) => {
      const aOpen = a[0] === "오픈콜";
      const bOpen = b[0] === "오픈콜";
      if (aOpen || bOpen) {
        if (aOpen === bOpen) {
          return (sortOrder === "date-asc" ? 1 : -1) * a[0].localeCompare(b[0]);
        }
        return aOpen ? 1 : -1;
      }

      const aMissing = a[0] === "미정";
      const bMissing = b[0] === "미정";
      if (aMissing || bMissing) {
        if (aMissing === bMissing) return 0;
        return aMissing ? 1 : -1;
      }

      if (sortOrder === "date-asc") {
        return a[0].localeCompare(b[0]);
      }
      return b[0].localeCompare(a[0]);
    });
  }, [filteredApplications, sortOrder]);

  const activeTab = ADMIN_TABS.find((tab) => tab.id === activeAdminTab) || ADMIN_TABS[0];
  const applicationScopeTabs = useMemo(
    () => [
      {
        id: "collaboration",
        label: "협업 문의",
        description: "함께 만들 프로젝트 제안",
        count: applications.filter((app) => app.trackType === "collaboration").length,
      },
      {
        id: "rental",
        label: "공간 대관",
        description: "공간 대관 / 파트너십 신청",
        count: applications.filter(
          (app) => !isOpenCallApplication(app) && !isSalonApplication(app) && app.trackType !== "collaboration"
        ).length,
      },
    ],
    [applications]
  );
  const activeApplicationScope =
    applicationScopeTabs.find((tab) => tab.id === applicationScope) || applicationScopeTabs[0];

  return (
    <section className="min-h-screen bg-[#F6F4EE] py-5 text-zinc-900 md:py-8">
      <div className="mx-auto max-w-[1800px] px-4 md:px-6">
        <div className="mb-5 flex flex-col gap-4">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-3 rounded-full border border-zinc-950/10 bg-white/80 px-4 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.05)]">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#004AAD] text-white">
                  <Activity size={15} />
                </span>
                <span className="text-[10px] font-black uppercase tracking-[0.34em] text-zinc-500">
                  UNFRAME JOIN ADMIN
                </span>
              </div>

              <div>
                <h2 className="text-3xl font-black tracking-tighter text-zinc-950 md:text-4xl">
                  관리자 콘솔
                </h2>
                <p className="mt-2 max-w-2xl text-sm font-medium leading-relaxed text-zinc-600 break-keep">신청 검토와 공개 콘텐츠를 관리합니다.</p>
              </div>
            </div>

            <div className="inline-flex items-center gap-3 rounded-[24px] border border-zinc-950/10 bg-white/80 px-4 py-3 shadow-sm">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#004AAD]/10 text-[#004AAD]">
                <Users size={18} />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-400">
                  Current Login
                </p>
                <p className="mt-1 text-sm font-black text-zinc-900">
                  {user?.email || "anonymous"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1800px] grid-cols-[minmax(0,1fr)] gap-5 px-4 md:px-6 lg:grid-cols-[210px_minmax(0,1fr)] lg:items-start">
        <nav aria-label="관리자 메뉴" className="sticky top-3 z-30 rounded-xl border border-zinc-200 bg-white p-2 shadow-sm lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
          <div className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
            {ADMIN_TABS.map((tab, index) => {
              const isActive = activeAdminTab === tab.id;
              const group = tab.group;
              const previousGroup = ADMIN_TABS[index - 1]?.group || "";

              return (
                <React.Fragment key={tab.id}>
                  {group !== previousGroup && <span className="hidden px-3 pb-1 pt-4 text-[10px] font-bold text-zinc-400 lg:block">{group}</span>}
                  <button
                    type="button"
                    onClick={() => selectAdminTab(tab.id)}
                    className={`shrink-0 rounded-lg border px-3 py-2.5 text-left text-xs font-bold transition-all lg:w-full ${
                      isActive
                        ? "border-zinc-950 bg-zinc-950 text-white"
                        : "border-transparent bg-white text-zinc-600 hover:border-zinc-200 hover:bg-zinc-50"
                    }`}
                  >
                    {tab.label}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </nav>

      <div className="min-w-0 pb-10">
        <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-[#004AAD]">
              Admin Console
            </p>
            <h3 className="mt-2 text-3xl font-black tracking-tight text-zinc-950">
              {activeTab.label}
            </h3>
            <p className="mt-2 max-w-2xl text-sm font-medium leading-relaxed text-zinc-600 break-keep">
              {activeTab.description}
            </p>
          </div>

          <div className="rounded-full border border-zinc-950/10 bg-white/80 px-4 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-zinc-500 shadow-sm">
            {activeAdminTab}
          </div>
        </div>

      {activeAdminTab === "system" ? (
        <div className="mt-6">
          <DashboardPanel>
            <div role="tablist" aria-label="시스템 메뉴" className="mb-5 flex gap-1 overflow-x-auto">
              {SYSTEM_SECTIONS.map((section) => (
                <button
                  key={section.id}
                  type="button"
                  role="tab"
                  aria-selected={systemSection === section.id}
                  onClick={() => setSystemSection(section.id)}
                  className={`min-h-10 shrink-0 rounded-lg px-3 text-sm font-semibold ${systemSection === section.id ? "bg-zinc-200 text-zinc-950" : "text-zinc-600 hover:bg-zinc-100"}`}
                >
                  {section.label}
                </button>
              ))}
            </div>

            {systemSection === "test" ? <NotificationTestPanel db={db} appId={appId} user={user} /> : null}
            {systemSection === "messages" ? <OpenCallMessageSettingsManager db={db} appId={appId} currentUser={user} /> : null}
            {systemSection === "account" ? <AdminAuthDebug user={user} isAdmin={isAdmin} /> : null}
          </DashboardPanel>
        </div>
      ) : null}

      <div className={`mt-6 ${activeAdminTab === "openCalls" ? "" : "hidden"}`}>
        <OpenCallManager db={db} appId={appId} applications={applications} focus={openCallFocus} />
      </div>

      <div className={`mt-6 ${activeAdminTab === "salons" ? "" : "hidden"}`}>
        <SalonManager db={db} appId={appId} applications={applications} />
      </div>

      <div className={`mt-6 ${activeAdminTab === "joinHome" ? "" : "hidden"}`}>
        <JoinHomeContentManager db={db} appId={appId} currentUser={user} />
      </div>

      <div className={`mt-6 ${activeAdminTab === "joinTracks" ? "" : "hidden"}`}>
        <JoinTrackManager db={db} appId={appId} currentUser={user} />
      </div>

      <div className={`mt-6 ${activeAdminTab === "popups" ? "" : "hidden"}`}>
        <JoinPopupManager db={db} appId={appId} currentUser={user} />
      </div>

      <div className={`mt-6 ${activeAdminTab === "rentalPhotos" ? "" : "hidden"}`}>
        <RentalPhotoManager db={db} appId={appId} currentUser={user} />
      </div>

      {activeAdminTab === "applications" ? (
        <div className="mt-6">
          <ApplicationOverview
            applications={applications}
            onNavigate={(tabId, trackId) => {
              if (tabId === "inquiries") changeApplicationScope(trackId);
              selectAdminTab(tabId);
            }}
            onOpenCall={(openCallId) => {
              setOpenCallFocus({ openCallId, nonce: Date.now() });
              selectAdminTab("openCalls");
            }}
          />
        </div>
      ) : null}

      {activeAdminTab === "inquiries" ? (
        <DashboardPanel className="space-y-8">
          <div className="rounded-[32px] border border-zinc-100 bg-white p-4 shadow-sm md:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h3 className="text-xl font-black tracking-tight text-zinc-950">
                  신청 분류
                </h3>
                <p className="mt-1 text-sm font-bold leading-6 text-zinc-500 break-keep">
                  오픈콜과 SALON 신청은 각 관리 메뉴에서 심사합니다.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 lg:min-w-[28rem]">
                {applicationScopeTabs.map((tab) => {
                  const isActive = applicationScope === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => changeApplicationScope(tab.id)}
                      className={`rounded-[22px] border px-4 py-4 text-left transition-all ${
                        isActive
                          ? "border-[#004aad] bg-[#004aad] text-white shadow-lg shadow-[#004aad]/15"
                          : "border-zinc-100 bg-zinc-50 text-zinc-700 hover:border-zinc-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-black uppercase tracking-[0.12em]">
                          {tab.label}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[10px] font-black ${
                            isActive ? "bg-white/15 text-white" : "bg-white text-zinc-500"
                          }`}
                        >
                          {tab.count}
                        </span>
                      </div>
                      <p
                        className={`mt-2 text-xs font-bold leading-5 break-keep ${
                          isActive ? "text-white/75" : "text-zinc-400"
                        }`}
                      >
                        {tab.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {applicationScope === "rental" ? (
          <div className="mb-20 grid xl:grid-cols-[0.95fr_1.05fr] gap-8">
        <div className="bg-white rounded-[40px] border border-zinc-100 shadow-xl p-8 md:p-10">
          <div className="flex items-center justify-between gap-3 mb-8">
            <div className="flex items-center gap-3">
              <Plus size={18} className="text-[#004aad]" />
              <h3 className="text-2xl font-black uppercase tracking-tight">운영자 일정 직접 등록</h3>
            </div>

            {editingScheduleId && (
              <button
                onClick={resetManualBlockForm}
                className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400 hover:text-zinc-900 transition-colors"
              >
                <X size={14} /> 편집 취소
              </button>
            )}
          </div>

          <div className="grid md:grid-cols-2 gap-5">
            <input
              type="date"
              value={manualBlock.startDate}
              onChange={(e) => setManualBlock((prev) => ({ ...prev, startDate: e.target.value }))}
              className="bg-zinc-50 border border-zinc-100 rounded-2xl px-5 py-4 font-bold outline-none"
            />

            <input
              type="number"
              min="1"
              value={manualBlock.durationDays}
              onChange={(e) => setManualBlock((prev) => ({ ...prev, durationDays: e.target.value }))}
              placeholder="기간(일)"
              className="bg-zinc-50 border border-zinc-100 rounded-2xl px-5 py-4 font-bold outline-none"
            />

            {manualFormat ? (
              <label className="md:col-span-2 flex items-start gap-3 text-sm font-bold leading-6 text-zinc-700 break-keep">
                <input
                  type="checkbox"
                  checked={manualBlock.withSetup}
                  onChange={(e) => setManualBlock((prev) => ({ ...prev, withSetup: e.target.checked }))}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#004aad]"
                />
                <span>
                  {RENTAL_FORMATS[manualFormat].label} 일정으로 등록 (설치·철수 시간 포함)
                  <span className="block font-medium text-zinc-600">
                    {manualBlock.withSetup
                      ? scheduleText(manualFormat, manualBlock.startDate, manualEndDate)
                      : "시작일 0시부터 종료일 밤까지만 잡습니다. 설치하는 전날은 비어 있는 날로 남습니다."}
                  </span>
                </span>
              </label>
            ) : (
              <p className="md:col-span-2 text-sm font-medium leading-6 text-zinc-600 break-keep">
                7일 전시와 4일 대관은 여는 목요일을 시작일로 넣어 주세요. 설치와 철수 시간이 함께 잡힙니다. 그 밖의 일정은 시작일부터 하루 단위로 잡힙니다.
              </p>
            )}

            <select
              value={manualBlock.blockStatus}
              onChange={(e) => setManualBlock((prev) => ({ ...prev, blockStatus: e.target.value }))}
              className="bg-zinc-50 border border-zinc-100 rounded-2xl px-5 py-4 font-bold outline-none"
            >
              <option value="planned">기획</option>
              <option value="preparing">준비중</option>
              <option value="confirmed">확정</option>
            </select>

            <select
              value={manualBlock.partnerType}
              onChange={(e) => setManualBlock((prev) => ({ ...prev, partnerType: e.target.value }))}
              className="bg-zinc-50 border border-zinc-100 rounded-2xl px-5 py-4 font-bold outline-none"
            >
              <option value="internal">Internal</option>
              <option value="artist">Artist</option>
              <option value="brand">Brand</option>
            </select>

            <input
              type="text"
              value={manualBlock.blockTitle}
              onChange={(e) => setManualBlock((prev) => ({ ...prev, blockTitle: e.target.value }))}
              placeholder="일정명 / 전시명"
              className="md:col-span-2 bg-zinc-50 border border-zinc-100 rounded-2xl px-5 py-4 font-bold outline-none"
            />

            <input
              type="text"
              value={manualBlock.blockOwner}
              onChange={(e) => setManualBlock((prev) => ({ ...prev, blockOwner: e.target.value }))}
              placeholder="작가명 / 운영자명 / UNFRAME"
              className="md:col-span-2 bg-zinc-50 border border-zinc-100 rounded-2xl px-5 py-4 font-bold outline-none"
            />

            <select
              value={manualBlock.selectedProgramId}
              onChange={(e) => setManualBlock((prev) => ({ ...prev, selectedProgramId: e.target.value }))}
              className="md:col-span-2 bg-zinc-50 border border-zinc-100 rounded-2xl px-5 py-4 font-bold outline-none"
            >
              <option value="">프로그램 없음</option>
              {PROGRAMS.map((program) => (
                <option key={program.id} value={program.id}>
                  {program.name} · {program.price}만원
                </option>
              ))}
            </select>

            <button
              disabled={calendarBusy}
              onClick={handleCreateOrUpdateManualBlock}
              className="md:col-span-2 bg-[#004aad] text-white rounded-2xl px-6 py-4 font-black uppercase tracking-[0.2em] hover:scale-[1.01] transition-all"
            >
              {editingScheduleId ? "일정 수정하기" : "일정 등록하기"}
            </button>
          </div>
        </div>

        <div className="bg-white rounded-[40px] border border-zinc-100 shadow-xl p-8 md:p-10">
          <div className="flex items-center gap-3 mb-8">
            <Calendar size={18} className="text-[#004aad]" />
            <h3 className="text-2xl font-black uppercase tracking-tight">등록된 일정</h3>
          </div>

          <div className="space-y-4 max-h-130 overflow-y-auto pr-1">
            {managedSchedules.length > 0 ? (
              managedSchedules.map((schedule) => (
                <div key={schedule.id} className="border border-zinc-100 rounded-[28px] p-5 bg-zinc-50/70">
                  <div className="flex items-start justify-between gap-4 mb-4">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap mb-2">
                        <span className="px-3 py-1 rounded-full bg-[#004aad]/10 text-[#004aad] text-[10px] font-black uppercase tracking-[0.18em]">
                          {getStatusLabel(schedule.status)}
                        </span>
                        {schedule.manualEntry ? (
                          <span className="px-3 py-1 rounded-full bg-zinc-900 text-white text-[10px] font-black uppercase tracking-[0.18em]">
                            Manual
                          </span>
                        ) : (
                          <span className="px-3 py-1 rounded-full bg-green-100 text-green-700 text-[10px] font-black uppercase tracking-[0.18em]">
                            Approved Application
                          </span>
                        )}
                      </div>

                      <h4 className="text-lg font-black tracking-tight text-zinc-900 break-keep">{schedule.title}</h4>
                      <p className="text-sm font-bold text-zinc-500 mt-1">{schedule.owner}</p>
                    </div>

                    {schedule.manualEntry && (
                      <div className="flex items-center gap-2">
                        <button
                          aria-label="운영 일정 수정"
                          disabled={calendarBusy}
                          onClick={() => handleEditSchedule(schedule)}
                          className="w-10 h-10 rounded-full bg-white border border-zinc-200 flex items-center justify-center hover:bg-zinc-100 transition-all"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          aria-label="운영 일정 삭제"
                          disabled={calendarBusy}
                          onClick={() => handleDeleteSchedule(schedule)}
                          className="w-10 h-10 rounded-full bg-white border border-red-200 text-red-500 flex items-center justify-center hover:bg-red-50 transition-all"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="bg-white border border-zinc-100 rounded-2xl px-4 py-3">
                      <p className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-300 mb-1">Period</p>
                      <p className="text-sm font-black text-zinc-700">{schedule.startDate} ~ {schedule.endDate}</p>
                      {scheduleText(schedule.format, schedule.startDate, schedule.endDate) ? <p className="text-xs font-bold text-zinc-600">{scheduleText(schedule.format, schedule.startDate, schedule.endDate)}</p> : null}
                    </div>

                    <div className="bg-white border border-zinc-100 rounded-2xl px-4 py-3">
                      <p className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-300 mb-1">Program</p>
                      <p className="text-sm font-black text-zinc-700">{getProgramLabel(schedule.selectedProgram)}</p>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="h-65 flex items-center justify-center text-zinc-300 font-black uppercase tracking-[0.25em] text-sm">
                No schedules yet
              </div>
            )}
          </div>
        </div>
      </div>
          ) : null}

      <div className="mb-14 bg-white rounded-[40px] border border-zinc-100 shadow-xl p-6 md:p-8">
        <div className="flex items-center gap-3 mb-6">
          <Filter size={18} className="text-[#004aad]" />
          <div>
            <h3 className="text-xl md:text-2xl font-black uppercase tracking-tight">신청서 필터링</h3>
            <p className="mt-1 text-xs font-bold text-zinc-400 break-keep">
              현재 보기: {activeApplicationScope.label} · {activeApplicationScope.count}건
            </p>
          </div>
        </div>

        <div className="grid lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr] gap-4">
          <div className="relative">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="전시명, 이름, 활동명, 브랜드명, 연락처, 이메일 검색"
              className="w-full bg-zinc-50 border border-zinc-100 rounded-2xl pl-11 pr-4 py-4 font-bold outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-zinc-50 border border-zinc-100 rounded-2xl px-4 py-4 font-bold outline-none"
          >
            <option value="all">전체 상태</option>
            <option value="submitted">신청 접수</option>
            <option value="review">심사중</option>
            <option value="confirmed">확정</option>
            <option value="approved">승인</option>
            <option value="payment_pending">결제 대기</option>
            <option value="waitlisted">대기</option>
            <option value="rejected">거절</option>
            <option value="additional_requested">추가자료 요청</option>
            <option value="cancelled">취소</option>
          </select>

          <select
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            disabled={applicationScope !== "rental"}
            className="bg-zinc-50 border border-zinc-100 rounded-2xl px-4 py-4 font-bold outline-none disabled:cursor-not-allowed disabled:opacity-45"
          >
            <option value="all">전체 프로그램</option>
            {PROGRAMS.map((program) => (
              <option key={program.id} value={program.id}>
                {program.name}
              </option>
            ))}
          </select>

          <select
            value={partnerFilter}
            onChange={(e) => setPartnerFilter(e.target.value)}
            disabled={applicationScope !== "rental"}
            className="bg-zinc-50 border border-zinc-100 rounded-2xl px-4 py-4 font-bold outline-none disabled:cursor-not-allowed disabled:opacity-45"
          >
            <option value="all">전체 파트너</option>
            <option value="artist">Artist</option>
            <option value="brand">Brand</option>
          </select>

          <div className="relative">
            <ArrowUpDown size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" />
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-full bg-zinc-50 border border-zinc-100 rounded-2xl pl-11 pr-4 py-4 font-bold outline-none"
            >
              <option value="date-desc">일정 최신순</option>
              <option value="date-asc">일정 오래된순</option>
              <option value="submitted-desc">신청 최신순</option>
              <option value="submitted-asc">신청 오래된순</option>
            </select>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <span className="px-4 py-2 rounded-full bg-zinc-900 text-white text-[10px] font-black uppercase tracking-[0.18em]">
            Filtered {filteredApplications.length}
          </span>

          {(searchTerm || statusFilter !== "all" || programFilter !== "all" || partnerFilter !== "all") && (
            <button
              onClick={() => {
                setSearchTerm("");
                setStatusFilter("all");
                setProgramFilter("all");
                setPartnerFilter("all");
              }}
              className="px-4 py-2 rounded-full border border-zinc-200 text-zinc-500 text-[10px] font-black uppercase tracking-[0.18em] hover:bg-zinc-50 transition-all"
            >
              필터 초기화
            </button>
          )}
        </div>
      </div>

      <div className="space-y-24 text-left">
        {groupedApps.length > 0 ? (
          groupedApps.map(([date, apps]) => (
            <div key={date}>
              <div className="sticky top-24 z-10 bg-[#fdfbf7]/80 backdrop-blur-sm py-6 border-b border-gray-100 flex items-center justify-between mb-10 text-left">
                <div className="flex items-center gap-4 text-left">
                  <Calendar size={20} className="text-[#004aad]" />
                  <h3 className="text-xl md:text-3xl font-black uppercase text-left">{date}</h3>
                </div>
                <div className="px-5 py-2 bg-white border border-gray-200 rounded-full text-[10px] font-black uppercase tracking-widest shadow-sm text-center">
                  {apps.length} Applicants
                </div>
              </div>

              <div className="grid gap-12 text-left">
                {apps.map((app) => {
                  const reviewDraft = getReviewDraft(app);
                  const guideDraft = getGuideDraft(app);
                  const requestDraft = getRequestDraft(app);
                  const activeTool = activeDetailTool[app.id] || "";

                  const listStatus = getListStatus(app);

                  return (
                    <div
                      key={app.id}
                      className={`bg-white rounded-[40px] border overflow-hidden transition-all ${
                        listStatus === "confirmed"
                          ? "border-green-400 shadow-xl shadow-green-100/10"
                          : "border-gray-50 shadow-2xl shadow-gray-200/50"
                      }`}
                    >
                      <div className="p-8 md:p-12 text-left">
                        <div className="flex flex-col lg:flex-row justify-between items-start gap-12 text-left">
                          <div className="flex-1 space-y-6 text-left">
                            <div
                              className={`mb-4 px-3 py-1 inline-block rounded text-[8px] font-black uppercase text-white ${
                                listStatus === "review" || listStatus === "submitted"
                                  ? "bg-[#004aad]"
                                  : listStatus === "confirmed" || listStatus === "approved"
                                  ? "bg-green-500"
                                  : listStatus === "additional_requested" || listStatus === "waitlisted"
                                  ? "bg-amber-500"
                                  : "bg-red-400"
                              }`}
                            >
                              {listStatus === "payment_pending" ? "결제 대기" : listStatus}
                            </div>

                            <h4 className="text-2xl md:text-4xl font-black uppercase leading-tight wrap-break-word text-left">
                              {getApplicationTitle(app)}
                            </h4>

                            {app.trackType === "collaboration" ? (
                              <InquiryAnswers application={app} />
                            ) : null}

                            <div className="flex items-center gap-6 flex-wrap text-left">
                              <p className="text-sm font-black text-zinc-400 uppercase">
                                {isOpenCallApplication(app)
                                  ? app.name || app.medium || "-"
                                  : isSalonApplication(app)
                                  ? app.applicantName || app.nickname || "-"
                                  : app.partnerType === "brand"
                                  ? app.brandName
                                  : app.stageName || app.name || "-"}
                              </p>
                              <div className="w-1 h-1 bg-zinc-200 rounded-full" />
                              <p className="text-sm font-black text-zinc-400">{app.phone}</p>
                              {isSalonApplication(app) ? (
                                <>
                                  <div className="w-1 h-1 bg-zinc-200 rounded-full" />
                                  <span className="px-3 py-1.5 rounded-full bg-zinc-950 text-white text-[10px] font-black uppercase tracking-widest">
                                    SALON
                                  </span>
                                </>
                              ) : isOpenCallApplication(app) ? (
                                <>
                                  <div className="w-1 h-1 bg-zinc-200 rounded-full" />
                                  <span className="px-3 py-1.5 rounded-full bg-[#AAD004]/15 text-[#6e8d00] text-[10px] font-black uppercase tracking-widest">
                                    {getTrackLabel(app)}
                                  </span>
                                </>
                              ) : app.selectedProgram && (
                                <>
                                  <div className="w-1 h-1 bg-zinc-200 rounded-full" />
                                  <span className="px-3 py-1.5 rounded-full bg-[#004aad]/10 text-[#004aad] text-[10px] font-black uppercase tracking-widest">
                                    {app.selectedProgram.name} · {app.selectedProgram.price}만원
                                  </span>
                                </>
                              )}
                            </div>

                            <div className="flex gap-4 flex-wrap text-left">
                              {app.portfolioUrl && (
                                <AdminLink href={app.portfolioUrl} icon={<Paperclip size={14} />} label="포트폴리오 파일" />
                              )}
                              {app.workListUrl && (
                                <AdminLink href={app.workListUrl} icon={<FileText size={14} />} label="작품리스트 파일" />
                              )}
                              {app.highResPhotosUrl && (
                                <AdminLink href={app.highResPhotosUrl} icon={<ImageIcon size={14} />} label="대표작 고화질 원본" />
                              )}
                            </div>
                          </div>

                          <div className="w-full lg:w-70 space-y-3 text-left">
                            <button
                              onClick={() => {
                                const opening = expandedId !== app.id;
                                setExpandedId(opening ? app.id : null);
                                if (opening) requestAnimationFrame(() => document.getElementById(`application-detail-${app.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
                              }}
                              aria-expanded={expandedId === app.id}
                              aria-controls={`application-detail-${app.id}`}
                              className="w-full py-4 bg-zinc-50 border border-zinc-100 rounded-2xl text-[10px] font-black uppercase flex items-center justify-center gap-2 hover:bg-zinc-100 transition-all text-center"
                            >
                              {expandedId === app.id ? (
                                <>
                                  <ChevronUp size={14} /> 상세내용 닫기
                                </>
                              ) : (
                                <>
                                  <ChevronDown size={14} /> 신청서 상세 보기
                                </>
                              )}
                            </button>

                            {applicationScope === "rental" ? <div className="mb-3"><RentalCalendarControls app={app} /></div> : null}
                            {isSalonApplication(app) ? (
                              <div className="rounded-2xl border border-[#004aad]/15 bg-[#004aad]/5 p-4 text-left">
                                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#004aad]">
                                  Salon Workflow
                                </p>
                                <p className="mt-2 text-xs font-bold leading-5 text-zinc-600 break-keep">
                                  참가 승인, QR 발급, 체크인은 상단의 살롱 관리 탭에서 처리합니다.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => selectAdminTab("salons")}
                                  className="mt-4 w-full rounded-xl bg-zinc-950 px-4 py-3 text-[10px] font-black uppercase tracking-[0.16em] text-white"
                                >
                                  살롱 관리로 이동
                                </button>
                              </div>
                            ) : rejectId === app.id ? (
                              <div className="space-y-3 animate-in fade-in zoom-in-95 text-left">
                                <textarea
                                  value={rejectReason}
                                  onChange={(e) => setRejectReason(e.target.value)}
                                  placeholder="거절 안내 메모 입력..."
                                  className="w-full bg-zinc-50 p-4 rounded-xl text-xs outline-none h-24 font-bold border border-red-100 text-left transition-all"
                                />
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => handleAction(app, date, "rejected", rejectReason)}
                                    className="flex-1 py-3 bg-red-400 text-white rounded-xl text-[10px] font-black uppercase transition-all text-center"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    onClick={() => setRejectId(null)}
                                    className="py-3 px-4 bg-zinc-100 rounded-xl text-[10px] font-black uppercase transition-all text-center"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col gap-3 text-left">
                                {applicationScope === "rental" ? null : (
                                  <button
                                    disabled={app.status === "confirmed"}
                                    onClick={() => handleAction(app, date, "confirmed")}
                                    className="w-full py-5 bg-black text-white rounded-2xl font-black uppercase text-[10px] flex items-center justify-center gap-3 hover:bg-[#004aad] shadow-xl disabled:bg-zinc-100 transition-all text-center"
                                  >
                                    Approve
                                  </button>
                                )}

                                <button
                                  onClick={() => {
                                    setExpandedId(app.id);
                                    setDetailTool(app.id, "request");
                                  }}
                                  className="w-full py-5 border border-amber-200 text-amber-700 rounded-2xl font-black uppercase text-[10px] flex items-center justify-center gap-3 hover:bg-amber-50 transition-all text-center"
                                >
                                  Request More
                                </button>

                                <button
                                  onClick={() => {
                                    setExpandedId(app.id);
                                    setDetailTool(app.id, "guide");
                                  }}
                                  className="w-full py-5 border border-blue-100 text-[#004aad] rounded-2xl font-black uppercase text-[10px] flex items-center justify-center gap-3 hover:bg-blue-50 transition-all text-center"
                                >
                                  Guide
                                </button>

                                <button
                                  disabled={app.status === "rejected"}
                                  onClick={() => {
                                    setExpandedId(app.id);
                                    setDetailTool(app.id, "review");
                                    setRejectId(app.id);
                                  }}
                                  className="w-full py-5 border border-red-100 text-red-400 rounded-2xl font-black uppercase text-[10px] flex items-center justify-center gap-3 hover:bg-red-50 transition-all text-center"
                                >
                                  Reject
                                </button>

                                <button
                                  onClick={() => handleAction(app, date, "delete")}
                                  className="text-[9px] font-black uppercase text-zinc-300 hover:text-red-500 py-2 text-center transition-colors"
                                >
                                  Permanent Delete
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {expandedId === app.id && (
                        <div id={`application-detail-${app.id}`} className="scroll-mt-28 bg-zinc-50 border-t border-gray-100 p-8 md:p-16 animate-in slide-in-from-top-4 duration-500 text-left space-y-10">
                          <div className={`grid text-left ${isSalonApplication(app) ? "gap-10" : "md:grid-cols-2 gap-20"}`}>
                            <div className="space-y-12 text-left">
                              <div>
                                <h5 className="text-[10px] font-black text-[#004aad] uppercase tracking-[0.2em] mb-6 border-b border-[#004aad]/10 pb-2">
                                  지원자 정보
                                </h5>
                                {isSalonApplication(app) ? (
                                  <div className="grid gap-4 text-left">
                                    <DetailItem label="신청자" value={app.applicantName || app.nickname || "-"} />
                                    <DetailItem label="관심 분야" value={app.nickname || "-"} />
                                    <DetailItem label="연락처" value={app.phone || "-"} />
                                    <DetailItem label="이메일" value={app.email || "-"} />
                                    <DetailItem label="SALON" value={app.salonTitle || "-"} />
                                    <DetailItem label="QR 발급" value={app.qrTokenHash ? "발급 완료" : "미발급"} />
                                    <DetailItem label="입장 확인" value={app.checkedInAt ? `입장 완료 · ${formatSentAt(app.checkedInAt)}` : "미입장"} />
                                  </div>
                                ) : isOpenCallApplication(app) ? (
                                  <div className="grid gap-4 text-left">
                                    <DetailItem label="이름" value={app.name || "-"} />
                                    {app.englishName ? <DetailItem label="영어 이름" value={app.englishName} /> : null}
                                    {app.stageName ? <DetailItem label="활동명" value={app.stageName} /> : null}
                                    <DetailItem label="연락처" value={app.phone || "-"} />
                                    <DetailItem label="이메일" value={app.email || app.applicantEmail || "-"} />
                                    <DetailItem label="출생연도" value={app.birthYear || "-"} />
                                    {app.addressMain ? <DetailItem label="주소" value={`${app.addressMain} ${app.addressDetail || ""}`.trim()} /> : null}
                                    {app.medium ? <DetailItem label="매체" value={app.medium} /> : null}
                                    {app.otherLink ? <DetailItem label="기타 사이트" value={app.otherLink} /> : null}
                                  </div>
                                ) : app.inquiryType === "space-rental" ? (
                                  <div className="grid gap-4 text-left">
                                    {app.guest ? <DetailItem label="접수 방법" value={GUEST_INQUIRY_LABEL} /> : null}
                                    <DetailItem label="문의자" value={app.name || "-"} />
                                    <DetailItem label="팀 / 브랜드" value={app.organization || "-"} />
                                    <DetailItem label="연락처" value={app.phone || "-"} />
                                    <DetailItem label="회신 이메일" value={app.email || app.applicantEmail || "-"} />
                                    <DetailItem label="이용 목적" value={app.purpose || "-"} />
                                    <DetailItem label="희망 날짜" value={rentalDisplay(app.date, app.endDate) || app.date || "미정"} />
                                    <DetailItem label="이용 시간 / 기간" value={app.hours || "미정"} />
                                    <DetailItem label="예상 인원" value={app.attendees || "미정"} />
                                    <DetailItem label="예산 범위" value={app.budget || "미정"} />
                                    <DetailItem label="필요한 지원 범위" value={app.supportScope || "공간 이용"} />
                                    {app.school ? <DetailItem label="학교 / 학위 과정" value={[app.school, app.degreeCourse].filter(Boolean).join(" · ")} /> : null}
                                    {app.openingDiscount ? <DetailItem label="오픈 기념 할인" value={eventSummary(app.openingDiscount, app.rentalStartDate || app.date)} /> : null}
                                    {app.attendant ? <DetailItem label="전시장 지킴이" value={app.attendant} /> : null}
                                  </div>
                                ) : (
                                  <div className="grid gap-4 text-left">
                                    <DetailItem
                                      label="전체 성함"
                                      value={
                                        app.partnerType === "brand"
                                          ? app.brandName
                                          : `${app.realName || "-"} (${app.englishName || "-"})`
                                      }
                                    />
                                    <DetailItem
                                      label="활동/예명"
                                      value={app.partnerType === "brand" ? "-" : app.stageName || app.realName || "-"}
                                    />
                                    <DetailItem label="이메일" value={app.applicantEmail || "-"} />
                                    <DetailItem label="연락처" value={app.phone || "-"} />
                                    <DetailItem label="생년/설립일" value={app.birthDate || "-"} />
                                    <DetailItem label="주소" value={`${app.addressMain || ""} ${app.addressDetail || ""}`.trim() || "-"} />
                                    <DetailItem label="신청 프로그램" value={getProgramLabel(app.selectedProgram)} />
                                  </div>
                                )}
                              </div>

                              <div>
                                <h5 className="text-[10px] font-black text-[#004aad] uppercase tracking-[0.2em] mb-6 border-b border-[#004aad]/10 pb-2">
                                  {isSalonApplication(app) ? "SALON 신청 답변" : app.inquiryType === "space-rental" ? "공간 이용 계획" : "작업 소개"}
                                </h5>
                                {isSalonApplication(app) ? (
                                  <div className="rounded-[28px] border border-zinc-100 bg-white p-6 md:p-7">
                                    <p className="text-sm font-bold leading-relaxed text-zinc-600 break-keep">
                                      SALON 참가 신청입니다. 신청 상태 변경, 확정 알림톡, QR 발급과 체크인은
                                      살롱 관리 탭에서 처리해 주세요.
                                    </p>
                                    {getCustomFieldAnswersList(app.customFieldAnswers).length > 0 ? (
                                      <div className="mt-6 grid gap-4">
                                        {getCustomFieldAnswersList(app.customFieldAnswers).map((answer) => (
                                          <div
                                            key={`${app.id}-${answer.fieldId}`}
                                            className="rounded-[20px] border border-zinc-100 bg-zinc-50 px-5 py-4"
                                          >
                                            <p className="text-[10px] font-black uppercase tracking-[0.12em] text-zinc-300">
                                              {answer.label}
                                            </p>
                                            <p className="mt-2 whitespace-pre-line text-sm font-bold leading-relaxed text-zinc-700 break-keep">
                                              {renderCustomFieldAnswerValue(answer)}
                                            </p>
                                          </div>
                                        ))}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : isOpenCallApplication(app) ? (
                                  <p className="text-sm font-bold text-zinc-700 leading-relaxed whitespace-pre-wrap text-left">
                                    {app.artistStatement || "-"}
                                  </p>
                                ) : app.inquiryType === "space-rental" ? (
                                  <div className="rounded-[28px] border border-zinc-100 bg-white p-6 md:p-7">
                                    <p className="whitespace-pre-wrap text-sm font-semibold leading-7 text-zinc-700">{app.plan || "-"}</p>
                                    {app.equipment && <div className="mt-5 border-t border-zinc-100 pt-4"><p className="text-[10px] font-black text-zinc-400">반입 장비 / 설치 요청</p><p className="mt-2 whitespace-pre-wrap text-sm font-semibold leading-6 text-zinc-700">{app.equipment}</p></div>}
                                  </div>
                                ) : (
                                  <p className="text-sm font-bold text-zinc-700 leading-relaxed whitespace-pre-wrap text-left">
                                    {app.partnerType === "brand" ? app.projectPurpose : app.artistNote}
                                  </p>
                                )}
                              </div>
                            </div>

                            {!isSalonApplication(app) ? <div className="space-y-12 text-left">
                              <div>
                                <h5 className="text-[10px] font-black text-[#004aad] uppercase tracking-[0.2em] mb-6 border-b border-[#004aad]/10 pb-2">
                                  포트폴리오 / 외부 링크
                                </h5>
                                {isSalonApplication(app) ? (
                                  <div className="rounded-2xl border border-zinc-100 bg-white p-5">
                                    <p className="text-sm font-bold leading-relaxed text-zinc-500 break-keep">
                                      참가자용 외부 링크는 참가 확정 후 개인 QR 페이지와 알림톡에서 안내됩니다.
                                    </p>
                                  </div>
                                ) : isOpenCallApplication(app) ? (
                                  <div className="flex flex-col gap-4 text-left">
                                    {app.snsLink && (
                                      <a
                                        href={normalizeSnsOrWebsiteUrl(app.snsLink)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-4 p-5 bg-white rounded-2xl border border-zinc-100 text-[#004aad] text-xs font-black hover:bg-[#004aad] hover:text-white transition-all shadow-sm"
                                      >
                                        <Globe size={18} /> {getSnsOrWebsiteLinkLabel(app.snsLink)}
                                      </a>
                                    )}

                                    {app.portfolioUrl && (
                                      <StoredFileAnchor
                                        value={app.portfolioUrl}
                                        className="flex items-center gap-4 p-5 bg-white rounded-2xl border border-zinc-100 text-[#004aad] text-xs font-black hover:bg-[#004aad] hover:text-white transition-all shadow-sm"
                                      >
                                        <FileText size={18} /> 포트폴리오 링크 바로가기
                                      </StoredFileAnchor>
                                    )}

                                    {getCustomFieldAnswersList(app.customFieldAnswers).length > 0 && (
                                      <div className="rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm">
                                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-300">
                                          추가 입력 답변
                                        </p>
                                        <div className="mt-4 grid gap-3 md:grid-cols-2">
                                          {getCustomFieldAnswersList(app.customFieldAnswers).map((answer) => (
                                            <div
                                              key={`${app.id}-${answer.fieldId}`}
                                              className="rounded-[18px] border border-zinc-100 bg-zinc-50 px-4 py-4"
                                            >
                                              <p className="text-[10px] font-black uppercase tracking-[0.12em] text-zinc-300">
                                                {answer.label}
                                              </p>
                                              <p className="mt-2 whitespace-pre-line text-sm font-bold leading-relaxed text-zinc-700 break-keep">
                                                {renderCustomFieldAnswerValue(answer)}
                                              </p>
                                              <p className="mt-2 text-[10px] font-black uppercase tracking-[0.12em] text-zinc-400">
                                                {answer.type}
                                              </p>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="flex flex-col gap-4 text-left">
                                    {app.snsLink && (
                                      <a
                                        href={normalizeSnsOrWebsiteUrl(app.snsLink)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-4 p-5 bg-white rounded-2xl border border-zinc-100 text-[#004aad] text-xs font-black hover:bg-[#004aad] hover:text-white transition-all shadow-sm"
                                      >
                                        <Globe size={18} /> {getSnsOrWebsiteLinkLabel(app.snsLink)}
                                      </a>
                                    )}

                                    {app.profilePhotoUrl && (
                                      <a
                                        href={app.profilePhotoUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-4 p-5 bg-white rounded-2xl border border-zinc-100 text-[#004aad] text-xs font-black hover:bg-[#004aad] hover:text-white transition-all shadow-sm"
                                      >
                                        <ImageIcon size={18} /> 프로필 사진 / 로고 원본 크게보기
                                      </a>
                                    )}

                                    {app.highResPhotosUrl && (
                                      <a
                                        href={app.highResPhotosUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-4 p-5 bg-white rounded-2xl border border-zinc-100 text-[#004aad] text-xs font-black hover:bg-[#004aad] hover:text-white transition-all shadow-sm"
                                      >
                                        <ImageIcon size={18} /> 대표작 고화질 이미지 원본 보기
                                      </a>
                                    )}
                                  </div>
                                )}
                              </div>

                              {isOpenCallApplication(app) ? (
                                <div>
                                  <h5 className="text-[10px] font-black text-[#004aad] uppercase tracking-[0.2em] mb-6 border-b border-[#004aad]/10 pb-2">
                                    출품작
                                  </h5>
                                  <div className="grid gap-4">
                                    {(app.works || []).map((work, index) => {
                                      if (
                                        !work?.imageUrl &&
                                        !work?.title &&
                                        !work?.material &&
                                        !work?.size &&
                                        !work?.year
                                      ) {
                                        return null;
                                      }

                                      return (
                                        <div
                                          key={`${app.id}-work-${index}`}
                                          className="rounded-[22px] border border-zinc-100 bg-white p-4"
                                        >
                                          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-zinc-300 mb-2">
                                            작품 {index + 1}
                                          </p>
                                          <div className="space-y-1.5 text-sm font-bold text-zinc-700 break-keep">
                                            <p>제목: {work.title || "-"}</p>
                                            <p>재료: {work.material || "-"}</p>
                                            {work.size ? <p>크기(세로 x 가로): {work.size}</p> : null}
                                            <p>제작연도: {work.year || "-"}</p>
                                            {work.price ? <p>작품가격: {work.price}</p> : null}
                                            {work.imageUrl ? <StoredFileAnchor value={work.imageUrl} className="block text-[#004aad] underline">이미지 원본 보기</StoredFileAnchor> : null}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : app.experimentText ? (
                                <div>
                                  <h5 className="text-[10px] font-black text-[#004aad] uppercase tracking-[0.2em] mb-6 border-b border-[#004aad]/10 pb-2">
                                    Experimental Trial
                                  </h5>
                                  <p className="text-sm font-bold text-zinc-600 italic leading-relaxed whitespace-pre-wrap text-left">
                                    {app.experimentText}
                                  </p>
                                </div>
                              ) : null}
                            </div> : null}
                          </div>

                          <div className="rounded-[28px] border border-zinc-100 bg-white p-6 md:p-7">
                            <div className="flex items-center gap-2 mb-5">
                              <Mail size={16} />
                              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-zinc-300">
                                발송 상태
                              </p>
                            </div>

                            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
                              <DeliveryStatusItem
                                label="승인 메일"
                                value={app.approvedMailSentAt}
                                tone="blue"
                              />
                              <DeliveryStatusItem
                                label="승인 알림톡"
                                value={app.approvedKakaoSentAt}
                                tone="blue"
                              />
                              <DeliveryStatusItem
                                label="미선정 메일"
                                value={app.rejectedMailSentAt}
                                tone="red"
                              />
                              <DeliveryStatusItem
                                label="미선정 알림톡"
                                value={app.rejectedKakaoSentAt}
                                tone="red"
                              />
                              <DeliveryStatusItem
                                label="추가요청 메일"
                                value={app.additionalRequestedMailSentAt}
                                tone="amber"
                              />
                              <DeliveryStatusItem
                                label="추가요청 알림톡"
                                value={app.additionalRequestedKakaoSentAt}
                                tone="amber"
                              />
                            </div>
                          </div>

                          {!isSalonApplication(app) && activeTool ? (
                          <div className="max-w-5xl">
                            {activeTool === "review" ? <div className="rounded-[28px] border border-zinc-100 bg-white p-6 md:p-7">
                              <div className="flex items-center gap-2 mb-5">
                                <NotebookPen size={16} />
                                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-zinc-300">
                                  공개용 검토 결과 입력
                                </p>
                              </div>

                              <div className="space-y-5">
                                <AdminNotice
                                  title="사용 위치"
                                  body="이 내용은 미선정 상태의 신청 상세 페이지에 노출됩니다. 단순 거절 문구보다, 검토 결과와 다음 보완 방향이 느껴지도록 쓰는 편이 좋습니다."
                                />

                                <AdminField
                                  label="검토 결과"
                                  required
                                  hint="이번 회차에서 왜 함께하지 않게 되었는지, 그러나 지나치게 직접적이거나 차갑지 않게 작성합니다."
                                  example={`이번 회차에서는 제출 자료의 방향성과 전시 구성의 전달 밀도를 중심으로 검토했습니다.
현재 단계에서는 프로젝트의 핵심 메시지가 다소 넓게 퍼져 있어, 인상적인 강점이 한 번에 응집되어 보이기 어려웠습니다.`}
                                  value={reviewDraft.reviewSummary}
                                  onChange={(e) => setReviewDraft(app.id, "reviewSummary", e.target.value)}
                                  placeholder="신청자에게 공개될 검토 결과 요약"
                                  textarea
                                  rows={6}
                                />

                                <AdminField
                                  label="보완 제안"
                                  hint="다음 지원 때 무엇을 보완하면 더 좋아질지, 실제 도움이 되는 말로 적습니다."
                                  example={`대표 이미지의 선명도와 작품 설명의 구조를 조금 더 정리해 주시면, 프로젝트의 강점이 더 분명하게 전달될 수 있습니다.
전시 구성안이나 공간 활용 방식도 한두 문단 정도 더 구체화해 주시면 좋습니다.`}
                                  value={reviewDraft.improvementSuggestions}
                                  onChange={(e) => setReviewDraft(app.id, "improvementSuggestions", e.target.value)}
                                  placeholder="다음 지원 시 참고할 보완 제안"
                                  textarea
                                  rows={6}
                                />

                                <ApplicantPreviewCard
                                  eyebrow="Review Result"
                                  title="검토 결과"
                                  description={
                                    reviewDraft.reviewSummary ||
                                    "이번 회차 검토 결과와 다음 지원 시 참고하실 수 있는 보완 포인트를 안내드립니다."
                                  }
                                  note={
                                    reviewDraft.improvementSuggestions ||
                                    "보완 제안이 여기에 함께 노출됩니다."
                                  }
                                />

                                <button
                                  onClick={() => handleSaveReviewDraft(app)}
                                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-4 rounded-2xl bg-zinc-900 text-white text-[10px] font-black uppercase tracking-[0.2em] hover:scale-[1.01] transition-all"
                                >
                                  검토 결과 저장
                                </button>
                              </div>
                            </div> : null}

                            {activeTool === "guide" ? <div className="rounded-[28px] border border-zinc-100 bg-white p-6 md:p-7">
                              <div className="flex items-center gap-2 mb-5">
                                <Mail size={16} />
                                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-zinc-300">
                                  승인용 가이드 입력
                                </p>
                              </div>

                              <div className="space-y-5">
                                <AdminNotice
                                  title="사용 위치"
                                  body="이 내용은 승인된 신청자의 상세 페이지 최상단에 노출됩니다. '축하 메시지'보다는 '이제 무엇을 보면 되는지'가 바로 읽히는 구조가 좋습니다."
                                />

                                <AdminField
                                  label="가이드 제목"
                                  required
                                  hint="승인 페이지의 메인 제목입니다. 너무 추상적이지 않게, 신청자가 바로 이해할 수 있게 씁니다."
                                  example="예: 진행 가이드 / 전시 진행 안내 / 브랜드 협업 진행 가이드"
                                  value={guideDraft.customGuideTitle}
                                  onChange={(e) => setGuideDraft(app.id, "customGuideTitle", e.target.value)}
                                  placeholder="예: 진행 가이드"
                                />

                                <AdminField
                                  label="가이드 소개"
                                  hint="승인 이후 신청자가 이 페이지에서 무엇을 확인하게 되는지 짧게 설명합니다."
                                  example={`승인 이후 필요한 자료와 진행 흐름을 이 페이지에서 확인하실 수 있습니다.
세부 일정 및 준비 사항은 순차적으로 안내드릴 예정입니다.`}
                                  value={guideDraft.customGuideIntro}
                                  onChange={(e) => setGuideDraft(app.id, "customGuideIntro", e.target.value)}
                                  placeholder="승인 상세 페이지 상단에 보일 소개 문구"
                                  textarea
                                  rows={5}
                                />

                                <AdminField
                                  label="개별 안내 메모"
                                  hint="이 신청 건에만 따로 전하고 싶은 설치, 제출, 운영 관련 메모를 적습니다."
                                  example={`설치 참고 이미지는 추후 메일로 추가 요청드릴 수 있습니다.
오프닝 관련 운영 여부는 프로젝트 성격에 맞춰 별도 안내드릴 예정입니다.`}
                                  value={guideDraft.guideNotes}
                                  onChange={(e) => setGuideDraft(app.id, "guideNotes", e.target.value)}
                                  placeholder="설치, 운영, 제출물 관련 개별 메모"
                                  textarea
                                  rows={6}
                                />

                                <ApplicantPreviewCard
                                  eyebrow="Approved Guide"
                                  title={guideDraft.customGuideTitle || "진행 가이드"}
                                  description={
                                    guideDraft.customGuideIntro ||
                                    "승인 이후 필요한 자료와 진행 흐름을 이 페이지에서 바로 확인하실 수 있습니다."
                                  }
                                  note={guideDraft.guideNotes}
                                />

                                <button
                                  onClick={() => handleSaveGuideDraft(app)}
                                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-4 rounded-2xl bg-zinc-900 text-white text-[10px] font-black uppercase tracking-[0.2em] hover:scale-[1.01] transition-all"
                                >
                                  가이드 저장
                                </button>
                              </div>
                            </div> : null}

                            {activeTool === "request" ? <div className="rounded-[28px] border border-zinc-100 bg-white p-6 md:p-7">
                              <div className="flex items-center gap-2 mb-5">
                                <Mail size={16} />
                                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-zinc-300">
                                  추가자료 요청 입력
                                </p>
                              </div>

                              <div className="space-y-5">
                                <AdminNotice
                                  title="사용 위치"
                                  body="이 문안은 신청 상세 페이지와 추가자료 요청 메일에 함께 노출됩니다. '무엇이 부족한지'보다 '무엇을 어떻게 보내주면 되는지'가 분명해야 합니다."
                                  tone="amber"
                                />

                                <AdminField
                                  label="추가자료 요청 내용"
                                  required
                                  hint="신청자에게 다시 받아야 할 자료, 보완 방향, 회신 시 참고할 점을 한 번에 안내합니다."
                                  example={`아래 항목을 추가로 확인하고자 합니다.

1) 최신 포트폴리오 PDF 또는 ZIP
2) 대표작 이미지 원본 3~5점
3) 이번 전시/프로젝트의 핵심 구성 의도를 3~5문장 정도로 정리한 설명

가능하신 범위에서 보완 후, 신청 상세 페이지에서 재업로드 부탁드립니다.`}
                                  value={requestDraft.requestMessage}
                                  onChange={(e) => setRequestDraft(app.id, "requestMessage", e.target.value)}
                                  placeholder="신청자에게 요청할 추가 자료와 보완 방향을 입력하세요"
                                  textarea
                                  rows={8}
                                />

                                <ApplicantPreviewCard
                                  eyebrow="Additional Request"
                                  title="보완 요청"
                                  description={
                                    requestDraft.requestMessage ||
                                    "추가 확인이 필요한 자료와 요청사항이 이 영역에 노출됩니다."
                                  }
                                />

                                <div className="grid grid-cols-2 gap-3">
                                  <button
                                    onClick={() => handleSaveRequestDraft(app)}
                                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-4 rounded-2xl border border-zinc-200 bg-white text-zinc-700 text-[10px] font-black uppercase tracking-[0.2em] hover:bg-zinc-50 transition-all"
                                  >
                                    요청 문안 저장
                                  </button>

                                  <button
                                    onClick={() => {
                                      const message = (requestDraft.requestMessage || "").trim();
                                      if (!message) {
                                        alert("추가자료 요청 문안을 먼저 입력해 주세요.");
                                        return;
                                      }
                                      handleAction(app, date, "additional_requested", message);
                                    }}
                                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-4 rounded-2xl bg-amber-500 text-white text-[10px] font-black uppercase tracking-[0.2em] hover:brightness-95 transition-all"
                                  >
                                    추가자료 요청 발송
                                  </button>
                                </div>
                              </div>
                            </div> : null}
                          </div>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        ) : (
          <div className="py-60 flex flex-col items-center justify-center text-zinc-300 gap-8 animate-pulse text-center">
            <BarChart3 size={80} strokeWidth={1} />
            <p className="font-black uppercase tracking-[0.4em] text-sm">No matching proposals</p>
          </div>
        )}
      </div>
        </DashboardPanel>
      ) : null}
      </div>
      </div>
    </section>
  );
};

export default AdminDashboard;
