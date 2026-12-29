"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Mail,
  MapPin,
  MoveHorizontal,
  Phone,
  X,
} from "lucide-react";
import {
  getStageStatusMeta,
  hexToRgba,
  type ScheduleStageStatus,
  type ScheduleStageStatusDef,
} from "@/lib/scheduleStages";

const MS_PER_DAY = 86_400_000;

type ZoomLevel = "day" | "week" | "month";

const ZOOM_DAY_WIDTH: Record<ZoomLevel, number> = {
  day: 46,
  week: 28,
  month: 16,
};

const WEEKDAY_SHORT = ["Nd", "Pn", "Wt", "Śr", "Cz", "Pt", "Sb"];

export interface SharedClientStageAssignee {
  fullName: string;
  phone?: string;
  email?: string;
  image?: string;
  color?: string;
}

export interface SharedClientOrderStage {
  key: string;
  label: string;
  color: string;
  startDate: number;
  endDate: number;
  stageStatus?: ScheduleStageStatus;
  completedAt?: number;
  assignedUser?: SharedClientStageAssignee;
}

export interface SharedClientLegendItem {
  key: string;
  label: string;
  color: string;
}

export interface SharedClientOrder {
  _id: string;
  name: string;
  customText?: string;
  investmentCity?: string;
  status: string;
  statusLabel: string;
  stageKey: "kitting" | "installation" | null;
  completionStartDate?: number;
  completionEndDate?: number;
  installationPhaseStartDate?: number;
  installationPhaseEndDate?: number;
  stages?: SharedClientOrderStage[];
}

interface SelectedBarInfo {
  orderName: string;
  city?: string;
  stageLabel: string;
  stageKey: string;
  stageColor: string;
  stageStatus?: ScheduleStageStatus;
  completedAt?: number;
  assignedUser?: SharedClientStageAssignee;
  start: number;
  end: number;
  spanDays: number;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function normalizeDayStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function addDays(ts: number, days: number): number {
  const d = new Date(ts);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

function diffDays(a: number, b: number): number {
  return Math.round((b - a) / MS_PER_DAY);
}

function formatPlDate(ts?: number): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

type ClientScheduleViewProps = Readonly<{
  clientName: string;
  orders: SharedClientOrder[];
  visibleLegend?: SharedClientLegendItem[];
  stageStatuses?: ScheduleStageStatusDef[];
  onLogout: () => void;
}>;

export default function ClientScheduleView({
  clientName,
  orders,
  stageStatuses,
  onLogout,
}: ClientScheduleViewProps) {
  const [zoom, setZoom] = useState<ZoomLevel>("week");
  const [isPanning, setIsPanning] = useState(false);
  const [selectedBar, setSelectedBar] = useState<SelectedBarInfo | null>(null);
  const [lastSelectedBar, setLastSelectedBar] = useState<SelectedBarInfo | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScrollLeft: 0, moved: false });

  const [todayTs] = useState<number>(() => normalizeDayStart(Date.now()));
  const dayWidth = ZOOM_DAY_WIDTH[zoom];

  // Wyznacz zakres osi czasu obejmujący wszystkie etapy klienta + margines
  const { windowStartTs, totalDays } = useMemo(() => {
    let minTs = addDays(todayTs, -14);
    let maxTs = addDays(todayTs, 60);

    for (const o of orders) {
      const stageDates = (o.stages ?? []).flatMap((st) => [
        st.startDate,
        st.endDate,
      ]);
      const candidates = [
        ...stageDates,
        o.completionStartDate,
        o.completionEndDate,
        o.installationPhaseStartDate,
        o.installationPhaseEndDate,
      ].filter((v): v is number => typeof v === "number");

      for (const ts of candidates) {
        const norm = normalizeDayStart(ts);
        if (norm < minTs) minTs = addDays(norm, -10);
        if (norm > maxTs) maxTs = addDays(norm, 14);
      }
    }

    const span = Math.max(45, diffDays(minTs, maxTs) + 1);
    return { windowStartTs: minTs, totalDays: span };
  }, [orders, todayTs]);

  const timelineWidth = totalDays * dayWidth;
  const todayOffsetDays = diffDays(windowStartTs, todayTs);

  const days = useMemo(() => {
    const arr: Array<{
      ts: number;
      dayNum: number;
      weekday: number;
      isWeekend: boolean;
      isToday: boolean;
      monthKey: string;
      monthLabel: string;
    }> = [];
    for (let i = 0; i < totalDays; i++) {
      const ts = addDays(windowStartTs, i);
      const d = new Date(ts);
      const weekday = d.getDay();
      arr.push({
        ts,
        dayNum: d.getDate(),
        weekday,
        isWeekend: weekday === 0 || weekday === 6,
        isToday: ts === todayTs,
        monthKey: `${d.getFullYear()}-${d.getMonth()}`,
        monthLabel: d.toLocaleDateString("pl-PL", {
          month: "long",
          year: "numeric",
        }),
      });
    }
    return arr;
  }, [windowStartTs, totalDays, todayTs]);

  const months = useMemo(() => {
    const groups: Array<{ key: string; label: string; span: number }> = [];
    for (const d of days) {
      const last = groups[groups.length - 1];
      if (last && last.key === d.monthKey) {
        last.span += 1;
      } else {
        groups.push({ key: d.monthKey, label: d.monthLabel, span: 1 });
      }
    }
    return groups;
  }, [days]);

  const scrollToToday = useCallback(() => {
    if (!scrollRef.current) return;
    const targetX = Math.max(0, todayOffsetDays * dayWidth - 140);
    scrollRef.current.scrollTo({ left: targetX, behavior: "smooth" });
  }, [todayOffsetDays, dayWidth]);

  const scrollByStep = useCallback(
    (direction: -1 | 1) => {
      if (!scrollRef.current) return;
      const stepDays = zoom === "day" ? 7 : zoom === "week" ? 14 : 30;
      scrollRef.current.scrollBy({
        left: direction * stepDays * dayWidth,
        behavior: "smooth",
      });
    },
    [zoom, dayWidth],
  );

  // Centruj na dzisiejszym dniu po załadowaniu lub zmianie zoomu
  useEffect(() => {
    if (!scrollRef.current) return;
    const targetX = Math.max(0, todayOffsetDays * dayWidth - 140);
    scrollRef.current.scrollLeft = targetX;
  }, [todayOffsetDays, dayWidth]);

  // Zamknięcie dolnego panelu etapu klawiszem Esc
  useEffect(() => {
    if (!selectedBar) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedBar(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedBar]);

  // Obsługa kółka myszy -> płynne przewijanie horyzontalne na osi czasu
  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;

    // Jeśli użytkownik już przewija poziomo (np. gładzik), zostaw natywne zachowanie
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

    const canScrollVertically = el.scrollHeight > el.clientHeight + 2;
    if (e.shiftKey || !canScrollVertically) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  }, []);

  // Obsługa przeciągania (drag-to-pan) po osi czasu
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !scrollRef.current) return;
    // Ignoruj kliknięcia w przyciski / paski
    const target = e.target as HTMLElement;
    if (target.closest("button")) return;

    panStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: scrollRef.current.scrollLeft,
      moved: false,
    };
    setIsPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStateRef.current.active || !scrollRef.current) return;
    const dx = e.clientX - panStateRef.current.startX;
    if (Math.abs(dx) > 4) {
      panStateRef.current.moved = true;
    }
    scrollRef.current.scrollLeft = panStateRef.current.startScrollLeft - dx;
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStateRef.current.active) return;
    panStateRef.current.active = false;
    setIsPanning(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  return (
    <div className="h-[100dvh] bg-slate-50 flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 z-30 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-9 rounded-xl bg-[#4dbdc6] text-white font-bold flex items-center justify-center shadow-xs shrink-0">
            <Calendar className="size-5" />
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-[#3caeb7]">
              Grupa ADK • Harmonogram realizacji
            </span>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {clientName}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Zoom */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
            {(
              [
                { id: "day", label: "Dzień" },
                { id: "week", label: "Tydzień" },
                { id: "month", label: "Miesiąc" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setZoom(opt.id)}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  zoom === opt.id
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Nawigacja horyzontalna < Dziś > */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => scrollByStep(-1)}
              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
              title="Przewiń w lewo"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={scrollToToday}
              className="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              Dziś
            </button>
            <button
              type="button"
              onClick={() => scrollByStep(1)}
              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
              title="Przewiń w prawo"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
          >
            <LogOut className="size-3.5" />
            Wyloguj
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-3 sm:p-5 flex flex-col min-h-0 overflow-hidden">
        {orders.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-2xs max-w-lg mx-auto my-auto">
            <Calendar className="size-10 text-slate-300 mx-auto mb-3" />
            <h2 className="text-base font-bold text-slate-800">
              Brak aktywnych zleceń w harmonogramie
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Gdy nowe etapy realizacji zostaną zaplanowane, pojawią się automatycznie na tej osi czasu.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col flex-1 min-h-0">
            {/* Subtelny pasek podpowiedzi nawigacji */}
            <div className="px-4 py-1.5 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <MoveHorizontal className="size-3.5 text-[#4dbdc6]" />
                Chwyć i przeciągnij oś czasu, użyj kółka myszy lub przycisków{" "}
                <strong className="text-slate-700">&lt; Dziś &gt;</strong>
              </span>
              <span className="hidden sm:inline text-slate-400">
                Kliknij pasek etapu, aby zobaczyć dokładne daty
              </span>
            </div>

            {/* Scrollable Gantt Container */}
            <div
              ref={scrollRef}
              onWheel={handleWheel}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`flex-1 overflow-auto min-h-0 select-none ${
                isPanning ? "cursor-grabbing" : "cursor-grab"
              }`}
              style={{
                scrollbarWidth: "auto",
                scrollbarColor: "#94a3b8 #f1f5f9",
              }}
            >
              <div
                style={{ width: `calc(var(--left-col, 240px) + ${timelineWidth}px)` }}
                className="min-w-full [--left-col:185px] sm:[--left-col:240px]"
              >
                {/* Timeline Header */}
                <div className="flex border-b border-slate-200 bg-slate-50 sticky top-0 z-20">
                  <div
                    style={{ width: "var(--left-col)" }}
                    className="sticky left-0 z-30 shrink-0 bg-slate-50 border-r border-slate-200 px-3 sm:px-4 py-3 flex items-center text-[11px] font-bold uppercase tracking-wider text-slate-500 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)]"
                  >
                    Zlecenie ({orders.length})
                  </div>

                  <div style={{ width: timelineWidth }}>
                    {/* Months */}
                    <div className="flex border-b border-slate-200/80">
                      {months.map((m) => (
                        <div
                          key={m.key}
                          style={{ width: m.span * dayWidth }}
                          className="px-2.5 py-1.5 text-[11px] font-bold capitalize text-slate-700 border-r border-slate-200/80 truncate"
                        >
                          {m.label}
                        </div>
                      ))}
                    </div>
                    {/* Days */}
                    <div className="flex">
                      {days.map((d) => (
                        <div
                          key={d.ts}
                          style={{ width: dayWidth }}
                          className={`py-1 text-center border-r border-slate-100 ${
                            d.isToday
                              ? "bg-teal-50 text-[#2b8f98] font-bold"
                              : d.isWeekend
                                ? "bg-slate-100/80 text-slate-400"
                                : "text-slate-500"
                          }`}
                        >
                          <div className="text-[10px] leading-tight">{d.dayNum}</div>
                          {zoom !== "month" && (
                            <div className="text-[9px] leading-tight opacity-70">
                              {WEEKDAY_SHORT[d.weekday]}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Rows */}
                <div className="divide-y divide-slate-200/80">
                  {orders.map((order) => {
                    const orderTitle = order.customText?.trim() || order.name;

                    const rawStages: SharedClientOrderStage[] =
                      order.stages !== undefined
                        ? order.stages
                        : [
                            ...(order.completionStartDate
                              ? [
                                  {
                                    key: "kitting",
                                    label: "Kompletacja",
                                    color: "#0284c7",
                                    startDate: order.completionStartDate,
                                    endDate:
                                      order.completionEndDate ??
                                      order.completionStartDate,
                                  },
                                ]
                              : []),
                            ...(order.installationPhaseStartDate
                              ? [
                                  {
                                    key: "installation",
                                    label: "Montaż",
                                    color: "#059669",
                                    startDate: order.installationPhaseStartDate,
                                    endDate:
                                      order.installationPhaseEndDate ??
                                      order.installationPhaseStartDate,
                                  },
                                ]
                              : []),
                          ];

                    const bars = rawStages.map((st, idx) => {
                      const start = normalizeDayStart(st.startDate);
                      const end = Math.max(start, normalizeDayStart(st.endDate));
                      const top =
                        rawStages.length === 1 ? 20 : 8 + idx * 28;
                      return {
                        key: st.key,
                        label: st.label,
                        color: st.color,
                        stageStatus: st.stageStatus,
                        completedAt: st.completedAt,
                        assignedUser: st.assignedUser,
                        start,
                        end,
                        bg: hexToRgba(st.color, 0.16),
                        border: hexToRgba(st.color, 0.55),
                        text: st.color,
                        top,
                      };
                    });

                    const rowHeightPx = Math.max(
                      64,
                      16 + bars.length * 28,
                    );

                    return (
                      <div
                        key={order._id}
                        className="flex min-h-[64px] bg-white hover:bg-slate-50/40"
                      >
                        {/* Left sticky order info */}
                        <div
                          style={{ width: "var(--left-col)" }}
                          className="sticky left-0 z-10 shrink-0 bg-white border-r border-slate-200 px-3 sm:px-4 py-2.5 flex flex-col justify-center shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)]"
                        >
                          <div
                            className="text-xs font-bold text-slate-900 truncate"
                            title={orderTitle}
                          >
                            {orderTitle}
                          </div>
                          {order.investmentCity && (
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                              <span className="inline-flex items-center gap-0.5 truncate">
                                <MapPin className="size-3 text-slate-400 shrink-0" />
                                <span className="truncate">{order.investmentCity}</span>
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Timeline cells & bars */}
                        <div
                          style={{ width: timelineWidth, height: rowHeightPx }}
                          className="relative flex"
                        >
                          {/* Background day grid */}
                          {days.map((d) => (
                            <div
                              key={d.ts}
                              style={{ width: dayWidth }}
                              className={`h-full border-r border-slate-100 ${
                                d.isWeekend ? "bg-slate-50/80" : ""
                              }`}
                            />
                          ))}

                          {/* Today vertical line */}
                          {todayOffsetDays >= 0 && todayOffsetDays < totalDays && (
                            <div
                              style={{ left: todayOffsetDays * dayWidth + dayWidth / 2 }}
                              className="absolute top-0 bottom-0 w-0.5 bg-[#4dbdc6]/80 pointer-events-none z-10"
                            />
                          )}

                          {/* Stage bars */}
                          {bars.map((bar) => {
                            const leftDays = diffDays(windowStartTs, bar.start);
                            const spanDays = Math.max(1, diffDays(bar.start, bar.end) + 1);
                            const leftPx = leftDays * dayWidth + 2;
                            const widthPx = Math.max(26, spanDays * dayWidth - 4);
                            const statusMeta = getStageStatusMeta(
                              bar.stageStatus,
                              stageStatuses,
                            );
                            return (
                              <button
                                key={bar.key}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const nextInfo: SelectedBarInfo = {
                                    orderName: orderTitle,
                                    city: order.investmentCity,
                                    stageLabel: bar.label,
                                    stageKey: bar.key,
                                    stageColor: bar.color,
                                    stageStatus: bar.stageStatus,
                                    completedAt: bar.completedAt,
                                    assignedUser: bar.assignedUser,
                                    start: bar.start,
                                    end: bar.end,
                                    spanDays,
                                  };
                                  setSelectedBar(nextInfo);
                                  setLastSelectedBar(nextInfo);
                                }}
                                style={{
                                  left: leftPx,
                                  width: widthPx,
                                  top: bar.top,
                                  height: 24,
                                  backgroundColor: bar.bg,
                                  borderColor: bar.border,
                                  color: bar.text,
                                }}
                                title={`${bar.label}: ${formatPlDate(bar.start)} – ${formatPlDate(bar.end)} (${spanDays} dn.)${statusMeta ? ` • Status: ${statusMeta.label}` : ""}`}
                                className="absolute rounded-md border px-2 flex items-center gap-1.5 text-[11px] font-bold truncate z-10 cursor-pointer hover:brightness-95 transition text-left"
                              >
                                {bar.stageStatus === "completed" ? (
                                  <CheckCircle2
                                    className="size-3.5 text-emerald-600 shrink-0"
                                    aria-label="Zakończony"
                                  />
                                ) : statusMeta ? (
                                  <span
                                    className="size-2 rounded-full shrink-0"
                                    style={{ backgroundColor: statusMeta.color }}
                                    title={`Status: ${statusMeta.label}`}
                                  />
                                ) : null}
                                <span className="truncate">{bar.label}</span>
                                {statusMeta && widthPx > 120 && (
                                  <span
                                    style={{
                                      backgroundColor: hexToRgba(statusMeta.color, 0.16),
                                      color: statusMeta.color,
                                    }}
                                    className="px-1.5 py-0.2 rounded text-[9.5px] font-bold shrink-0"
                                  >
                                    {statusMeta.label}
                                  </span>
                                )}
                                {widthPx > 190 && (
                                  <span className="text-[10px] font-medium opacity-85 truncate">
                                    {formatPlDate(bar.start)} – {formatPlDate(bar.end)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Wysuwany od dołu pełnoszerokościowy panel szczegółów etapu (wyłącznie dane widoczne dla klienta) */}
            {(() => {
              const isOpen = Boolean(selectedBar);
              const displayBar = selectedBar ?? lastSelectedBar;
              const statusMeta = displayBar
                ? getStageStatusMeta(displayBar.stageStatus, stageStatuses)
                : null;
              return (
                <div
                  className="fixed inset-0 z-50"
                  style={{ pointerEvents: isOpen ? "auto" : "none" }}
                  aria-hidden={!isOpen}
                >
                  {/* Tło z płynnym fade */}
                  <div
                    onClick={() => setSelectedBar(null)}
                    className="absolute inset-0 bg-slate-900/35 backdrop-blur-[1px] transition-opacity duration-300 ease-out"
                    style={{ opacity: isOpen ? 1 : 0 }}
                  />

                  {/* Panel na całą szerokość ekranu, płynnie wysuwany od dołu */}
                  <div
                    role="dialog"
                    aria-modal={isOpen}
                    aria-label={
                      displayBar
                        ? `Szczegóły etapu ${displayBar.stageLabel}`
                        : "Szczegóły etapu"
                    }
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      transform: isOpen ? "translateY(0)" : "translateY(100%)",
                    }}
                    className="absolute inset-x-0 bottom-0 w-full rounded-t-2xl bg-white border-t border-slate-200 shadow-[0_-16px_48px_-12px_rgba(15,23,42,0.28)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-transform overflow-hidden"
                  >
                    <div className="pt-2.5 pb-1 flex justify-center">
                      <div className="w-12 h-1 rounded-full bg-slate-300" />
                    </div>

                    {displayBar && (
                      <div className="px-5 sm:px-8 pb-6 pt-1 space-y-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span
                                style={{ backgroundColor: displayBar.stageColor }}
                                className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-bold text-white shadow-2xs"
                              >
                                {displayBar.stageLabel}
                              </span>
                              <h2 className="text-base font-bold text-slate-900 truncate">
                                {displayBar.orderName}
                              </h2>
                            </div>
                            {displayBar.city && (
                              <div className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500">
                                <MapPin className="size-3.5 text-slate-400 shrink-0" />
                                <span>{displayBar.city}</span>
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedBar(null)}
                            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
                            title="Zamknij (Esc)"
                          >
                            <X className="size-4" />
                          </button>
                        </div>

                        {displayBar.assignedUser && (
                          <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-teal-50/40 p-4 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
                            <div className="flex items-center gap-3.5 min-w-0">
                              {displayBar.assignedUser.image ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={displayBar.assignedUser.image}
                                  alt={displayBar.assignedUser.fullName}
                                  className="size-14 rounded-full object-cover ring-2 ring-white shadow-md shrink-0"
                                />
                              ) : (
                                <div
                                  className="size-14 rounded-full flex items-center justify-center text-white text-lg font-bold ring-2 ring-white shadow-md shrink-0 select-none"
                                  style={{
                                    backgroundColor:
                                      displayBar.assignedUser.color || "#4dbdc6",
                                  }}
                                >
                                  {getInitials(displayBar.assignedUser.fullName)}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                                  Osoba odpowiedzialna za ten etap
                                </div>
                                <div className="mt-0.5 text-base font-bold text-slate-900 truncate">
                                  {displayBar.assignedUser.fullName}
                                </div>
                                {displayBar.assignedUser.email &&
                                  displayBar.assignedUser.email.includes("@") && (
                                    <a
                                      href={`mailto:${displayBar.assignedUser.email}`}
                                      className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 hover:underline truncate"
                                    >
                                      <Mail className="size-3.5 shrink-0" />
                                      <span className="truncate">
                                        {displayBar.assignedUser.email}
                                      </span>
                                    </a>
                                  )}
                              </div>
                            </div>

                            {displayBar.assignedUser.phone && (
                              <a
                                href={`tel:${displayBar.assignedUser.phone.replace(/\s+/g, "")}`}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition shadow-xs tabular-nums shrink-0"
                              >
                                <Phone className="size-4 shrink-0" />
                                <span>{displayBar.assignedUser.phone}</span>
                              </a>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                              Termin realizacji etapu
                            </div>
                            <div className="mt-1 text-sm font-bold text-slate-800 tabular-nums">
                              {formatPlDate(displayBar.start)} –{" "}
                              {formatPlDate(displayBar.end)}{" "}
                              <span className="text-xs font-medium text-slate-500">
                                ({displayBar.spanDays} dn.)
                              </span>
                            </div>
                          </div>

                          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                              Status etapu
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              {statusMeta ? (
                                <span
                                  style={{
                                    backgroundColor: hexToRgba(statusMeta.color, 0.12),
                                    borderColor: hexToRgba(statusMeta.color, 0.4),
                                    color: statusMeta.color,
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-bold border"
                                >
                                  {displayBar.stageStatus === "completed" ? (
                                    <CheckCircle2 className="size-3.5 shrink-0" />
                                  ) : (
                                    <span
                                      className="size-2 rounded-full shrink-0"
                                      style={{ backgroundColor: statusMeta.color }}
                                    />
                                  )}
                                  {statusMeta.label}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                                  Zaplanowany
                                </span>
                              )}
                              {displayBar.stageStatus === "completed" &&
                                displayBar.completedAt && (
                                  <span className="text-xs font-medium text-emerald-700 tabular-nums">
                                    ({formatPlDate(displayBar.completedAt)})
                                  </span>
                                )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </main>
    </div>
  );
}
