"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, LogOut, MapPin } from "lucide-react";

const MS_PER_DAY = 86_400_000;
const LEFT_COL_WIDTH = 240;

type ZoomLevel = "day" | "week" | "month";

const ZOOM_DAY_WIDTH: Record<ZoomLevel, number> = {
  day: 44,
  week: 26,
  month: 16,
};

const WEEKDAY_SHORT = ["Nd", "Pn", "Wt", "Śr", "Cz", "Pt", "Sb"];

export interface SharedClientOrder {
  _id: string;
  name: string;
  customText?: string;
  investmentCity?: string;
  status: string;
  statusLabel: string;
  stageKey: "kitting" | "installation";
  completionStartDate?: number;
  completionEndDate?: number;
  installationPhaseStartDate?: number;
  installationPhaseEndDate?: number;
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
  onLogout: () => void;
}>;

export default function ClientScheduleView({
  clientName,
  orders,
  onLogout,
}: ClientScheduleViewProps) {
  const [zoom, setZoom] = useState<ZoomLevel>("week");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const [todayTs] = useState<number>(() => normalizeDayStart(Date.now()));
  const dayWidth = ZOOM_DAY_WIDTH[zoom];

  // Wyznacz zakres osi czasu obejmujący wszystkie etapy klienta + margines
  const { windowStartTs, totalDays } = useMemo(() => {
    let minTs = addDays(todayTs, -14);
    let maxTs = addDays(todayTs, 60);

    for (const o of orders) {
      const candidates = [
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

  const scrollToToday = () => {
    if (!scrollRef.current) return;
    const targetX = Math.max(0, todayOffsetDays * dayWidth - 160);
    scrollRef.current.scrollTo({ left: targetX, behavior: "smooth" });
  };

  useEffect(() => {
    if (!scrollRef.current) return;
    const targetX = Math.max(0, todayOffsetDays * dayWidth - 160);
    scrollRef.current.scrollLeft = targetX;
  }, [todayOffsetDays, dayWidth]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-9 rounded-xl bg-[#4dbdc6] text-white font-bold flex items-center justify-center shadow-xs shrink-0">
            <Calendar className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#3caeb7]">
                Grupa ADK • Harmonogram realizacji
              </span>
            </div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
              {clientName}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Legenda */}
          <div className="hidden md:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-sky-600" />
              Kompletacja
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-emerald-600" />
              Montaż
            </span>
          </div>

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
                className={`px-2.5 py-1 rounded-md transition ${
                  zoom === opt.id
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={scrollToToday}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            Dziś
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition"
          >
            <LogOut className="size-3.5" />
            Wyloguj
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 flex flex-col min-h-0">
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
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col flex-1 min-h-[380px]">
            <div ref={scrollRef} className="overflow-x-auto flex-1">
              <div style={{ width: LEFT_COL_WIDTH + timelineWidth }} className="min-w-full">
                {/* Timeline Header */}
                <div className="flex border-b border-slate-200 bg-slate-50 sticky top-0 z-20">
                  <div
                    style={{ width: LEFT_COL_WIDTH }}
                    className="sticky left-0 z-30 shrink-0 bg-slate-50 border-r border-slate-200 px-4 py-3 flex items-center text-[11px] font-bold uppercase tracking-wider text-slate-500"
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
                          className="px-2 py-1 text-[11px] font-bold capitalize text-slate-700 border-r border-slate-200/80 truncate"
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
                          className={`py-1 text-center border-r border-slate-100 select-none ${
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
                    const kittingStart = order.completionStartDate
                      ? normalizeDayStart(order.completionStartDate)
                      : null;
                    const kittingEnd = order.completionEndDate
                      ? normalizeDayStart(order.completionEndDate)
                      : kittingStart;

                    const instStart = order.installationPhaseStartDate
                      ? normalizeDayStart(order.installationPhaseStartDate)
                      : null;
                    const instEnd = order.installationPhaseEndDate
                      ? normalizeDayStart(order.installationPhaseEndDate)
                      : instStart;

                    const bars: Array<{
                      key: string;
                      label: string;
                      start: number;
                      end: number;
                      bg: string;
                      border: string;
                      text: string;
                      top: number;
                    }> = [];

                    if (kittingStart && kittingEnd) {
                      bars.push({
                        key: "kitting",
                        label: "Kompletacja",
                        start: kittingStart,
                        end: Math.max(kittingStart, kittingEnd),
                        bg: "rgba(2, 132, 199, 0.16)",
                        border: "rgba(2, 132, 199, 0.5)",
                        text: "#0369a1",
                        top: instStart ? 6 : 16,
                      });
                    }

                    if (instStart && instEnd) {
                      bars.push({
                        key: "installation",
                        label: "Montaż",
                        start: instStart,
                        end: Math.max(instStart, instEnd),
                        bg: "rgba(5, 150, 105, 0.16)",
                        border: "rgba(5, 150, 105, 0.5)",
                        text: "#047857",
                        top: kittingStart ? 32 : 16,
                      });
                    }

                    return (
                      <div key={order._id} className="flex min-h-[60px] bg-white hover:bg-slate-50/40">
                        {/* Left sticky order info */}
                        <div
                          style={{ width: LEFT_COL_WIDTH }}
                          className="sticky left-0 z-10 shrink-0 bg-white border-r border-slate-200 px-4 py-2.5 flex flex-col justify-center shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)]"
                        >
                          <div
                            className="text-xs font-bold text-slate-900 truncate"
                            title={order.customText?.trim() || order.name}
                          >
                            {order.customText?.trim() || order.name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                            {order.investmentCity && (
                              <span className="inline-flex items-center gap-0.5 truncate">
                                <MapPin className="size-3 text-slate-400 shrink-0" />
                                <span className="truncate">{order.investmentCity}</span>
                              </span>
                            )}
                            {order.investmentCity && <span>•</span>}
                            <span className="font-medium text-slate-600 truncate">
                              {order.statusLabel}
                            </span>
                          </div>
                        </div>

                        {/* Timeline cells & bars */}
                        <div
                          style={{ width: timelineWidth, height: 60 }}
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
                              className="absolute top-0 bottom-0 w-0.5 bg-[#4dbdc6]/70 pointer-events-none z-10"
                            />
                          )}

                          {/* Stage bars */}
                          {bars.map((bar) => {
                            const leftDays = diffDays(windowStartTs, bar.start);
                            const spanDays = Math.max(1, diffDays(bar.start, bar.end) + 1);
                            const leftPx = leftDays * dayWidth + 2;
                            const widthPx = Math.max(24, spanDays * dayWidth - 4);
                            return (
                              <div
                                key={bar.key}
                                style={{
                                  left: leftPx,
                                  width: widthPx,
                                  top: bar.top,
                                  height: 22,
                                  backgroundColor: bar.bg,
                                  borderColor: bar.border,
                                  color: bar.text,
                                }}
                                title={`${bar.label}: ${formatPlDate(bar.start)} – ${formatPlDate(bar.end)} (${spanDays} dn.)`}
                                className="absolute rounded-md border px-2 flex items-center gap-1.5 text-[11px] font-bold truncate z-10"
                              >
                                <span className="truncate">{bar.label}</span>
                                {widthPx > 120 && (
                                  <span className="text-[10px] font-medium opacity-80 truncate">
                                    {formatPlDate(bar.start)} – {formatPlDate(bar.end)}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
