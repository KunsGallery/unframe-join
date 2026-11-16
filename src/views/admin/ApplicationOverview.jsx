import React, { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { TRACKS, getApplicationOverview } from "../../lib/applicationStats";

// Decision states share one scale across tracks (see getDecisionStatus).
const SEGMENTS = [
  { key: "review", label: "검토 중", color: "#d97706" },
  { key: "confirmed", label: "확정·선정", color: "#059669" },
  { key: "rejected", label: "거절·미선정", color: "#a1a1aa" },
  { key: "other", label: "기타", color: "#e4e4e7" },
];

const Panel = ({ title, description, children, className = "" }) => (
  <section className={`rounded-xl border border-zinc-200 bg-white p-5 shadow-sm ${className}`}>
    <h4 className="text-base font-bold text-zinc-950">{title}</h4>
    {description ? <p className="mt-1 text-sm text-zinc-600 break-keep">{description}</p> : null}
    <div className="mt-4">{children}</div>
  </section>
);

const Legend = () => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
    {SEGMENTS.map((segment) => (
      <li key={segment.key} className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: segment.color }} aria-hidden="true" />
        {segment.label}
      </li>
    ))}
  </ul>
);

// One horizontal bar split by decision state, 2px gaps between segments.
const StackedBar = ({ breakdown, max }) => {
  const width = max > 0 ? (breakdown.total / max) * 100 : 0;
  return (
    <div className="h-3 w-full rounded bg-zinc-100">
      <div className="flex h-full gap-[2px]" style={{ width: `${width}%` }}>
        {SEGMENTS.filter((segment) => breakdown[segment.key] > 0).map((segment, index, shown) => (
          <span
            key={segment.key}
            title={`${segment.label} ${breakdown[segment.key]}건`}
            className={`h-full ${index === 0 ? "rounded-l" : ""} ${index === shown.length - 1 ? "rounded-r" : ""}`}
            style={{ flexGrow: breakdown[segment.key], background: segment.color }}
          />
        ))}
      </div>
    </div>
  );
};

const breakdownText = (breakdown) =>
  SEGMENTS.filter((segment) => breakdown[segment.key] > 0)
    .map((segment) => `${segment.label} ${breakdown[segment.key]}`)
    .join(" · ") || "신청 없음";

const DailyChart = ({ daily }) => {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...daily.map((d) => d.count));
  const total = daily.reduce((sum, d) => sum + d.count, 0);
  const shown = hover !== null ? daily[hover] : null;
  const label = (date) => `${Number(date.slice(5, 7))}.${Number(date.slice(8, 10))}`;

  return (
    <div>
      <p className="mb-2 h-5 text-sm text-zinc-700" aria-live="polite">
        {shown ? <><span className="font-semibold">{label(shown.date)}</span> · {shown.count}건</> : <>30일 합계 <span className="font-semibold">{total}건</span></>}
      </p>
      <div className="flex h-36 items-end gap-[2px] border-b border-zinc-200" onMouseLeave={() => setHover(null)}>
        {daily.map((d, index) => (
          <button
            key={d.date}
            type="button"
            onMouseEnter={() => setHover(index)}
            onFocus={() => setHover(index)}
            onBlur={() => setHover(null)}
            aria-label={`${label(d.date)} ${d.count}건`}
            className="group flex h-full min-w-0 flex-1 items-end"
          >
            <span
              className={`block w-full rounded-t ${hover === index ? "bg-zinc-950" : "bg-[#004aad]"}`}
              style={{ height: d.count ? `${Math.max(4, (d.count / max) * 100)}%` : "2px", opacity: d.count ? 1 : 0.25 }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
        <span>{label(daily[0].date)}</span>
        <span>{label(daily[Math.floor(daily.length / 2)].date)}</span>
        <span>오늘</span>
      </div>
    </div>
  );
};

const ApplicationOverview = ({ applications, onNavigate, onOpenCall }) => {
  const overview = useMemo(() => getApplicationOverview(applications), [applications]);
  const trackMax = Math.max(1, ...TRACKS.map((track) => overview.byTrack[track.id].total));
  const callMax = Math.max(1, ...overview.openCalls.map((call) => call.total));

  const tiles = [
    { label: "전체 신청", value: overview.total },
    { label: "검토 중", value: overview.pending },
    { label: "확정·선정", value: overview.confirmed },
    { label: "최근 7일", value: overview.lastWeek },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-xl border border-zinc-200 bg-white px-5 py-4 shadow-sm">
            <p className="text-sm text-zinc-600">{tile.label}</p>
            <p className="mt-1 text-3xl font-black tabular-nums text-zinc-950">{tile.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="트랙별 신청" description="항목을 누르면 해당 관리 화면으로 이동합니다.">
          <Legend />
          <ul className="mt-4 space-y-2">
            {TRACKS.map((track) => {
              const breakdown = overview.byTrack[track.id];
              return (
                <li key={track.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(track.adminTab, track.id)}
                    className="group w-full rounded-lg px-3 py-3 text-left hover:bg-zinc-50"
                  >
                    <span className="mb-2 flex items-baseline justify-between gap-3">
                      <span className="text-sm font-semibold text-zinc-950">{track.label}</span>
                      <span className="inline-flex items-center gap-1 text-sm tabular-nums text-zinc-700">
                        {breakdown.total}건
                        <ArrowRight size={14} className="text-zinc-400 group-hover:text-zinc-950" />
                      </span>
                    </span>
                    <StackedBar breakdown={breakdown} max={trackMax} />
                    <span className="mt-1.5 block text-xs text-zinc-500">{breakdownText(breakdown)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="최근 30일 접수" description="하루 단위 전체 신청 건수입니다. 막대에 올리면 날짜별 수치가 보입니다.">
          <DailyChart daily={overview.daily} />
        </Panel>
      </div>

      <Panel title="오픈콜 공고별 지원" description="공고를 누르면 오픈콜 관리의 지원자 목록이 열립니다.">
        {overview.openCalls.length === 0 ? (
          <p className="text-sm text-zinc-500">아직 오픈콜 지원서가 없습니다.</p>
        ) : (
          <>
            <Legend />
            <ul className="mt-4 divide-y divide-zinc-100">
              {overview.openCalls.map((call) => (
                <li key={call.id || call.title}>
                  <button
                    type="button"
                    disabled={!call.id}
                    onClick={() => onOpenCall(call.id)}
                    className="group grid w-full gap-2 px-3 py-3 text-left hover:bg-zinc-50 disabled:cursor-default md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto] md:items-center md:gap-4"
                  >
                    <span className="truncate text-sm font-semibold text-zinc-950">{call.title}</span>
                    <span>
                      <StackedBar breakdown={call} max={callMax} />
                      <span className="mt-1.5 block text-xs text-zinc-500">
                        {breakdownText(call)}{call.shortlisted ? ` (1차 후보 ${call.shortlisted})` : ""}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-sm tabular-nums text-zinc-700">
                      {call.total}명
                      {call.id ? <ArrowRight size={14} className="text-zinc-400 group-hover:text-zinc-950" /> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </div>
  );
};

export default ApplicationOverview;
