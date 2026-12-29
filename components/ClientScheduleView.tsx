"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Diamond,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Search,
  UserCheck,
  X,
} from "lucide-react";
import SideDrawer from "@/components/SideDrawer";
import { deriveStatusStyle } from "@/lib/statuses";
import {
  getStageStatusMeta,
  hexToRgba,
  type ScheduleStageStatus,
  type ScheduleStageStatusDef,
} from "@/lib/scheduleStages";

const MS_PER_DAY = 86_400_000;

type ZoomLevel = "day" | "week" | "month";

const ZOOM_DAY_WIDTH: Record<ZoomLevel, number> = {
  day: 44,
  week: 26,
  month: 18,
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
  statusColor?: string;
  statusSortOrder?: number;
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
  const [zoom, setZoom] = useState<ZoomLevel>("day");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedStatusKeys, setSelectedStatusKeys] = useState<string[]>([]);
  const [isPanning, setIsPanning] = useState(false);
  const [selectedBar, setSelectedBar] = useState<SelectedBarInfo | null>(null);
  const [lastSelectedBar, setLastSelectedBar] = useState<SelectedBarInfo | null>(
    null,
  );

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScrollLeft: 0, moved: false });

  const [todayTs] = useState<number>(() => normalizeDayStart(Date.now()));
  const dayWidth = ZOOM_DAY_WIDTH[zoom];

  // Statusy CRM obecne w zleceniach klienta (w kolejności Kanbanu od lewej do prawej)
  const availableStatuses = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; color: string; sortOrder: number; count: number }
    >();
    for (const o of orders) {
      const existing = map.get(o.status);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(o.status, {
          key: o.status,
          label: o.statusLabel || o.status,
          color: o.statusColor || "#64748b",
          sortOrder: o.statusSortOrder ?? 999,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "pl"),
    );
  }, [orders]);

  const toggleStatusFilter = useCallback((statusKey: string) => {
    setSelectedStatusKeys((prev) =>
      prev.includes(statusKey)
        ? prev.filter((k) => k !== statusKey)
        : [...prev, statusKey],
    );
  }, []);

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((o) => {
      if (selectedStatusKeys.length > 0 && !selectedStatusKeys.includes(o.status)) {
        return false;
      }
      if (q) {
        const hay = `${o.customText ?? ""} ${o.name} ${o.investmentCity ?? ""} ${o.statusLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, selectedStatusKeys, searchTerm]);

  const hasActiveFilters =
    Boolean(searchTerm.trim()) || selectedStatusKeys.length > 0;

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

  // Obsługa kółka myszy -> płynne przewijanie horyzontalne na osi czasu
  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;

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

  const displayBar = selectedBar ?? lastSelectedBar;
  const displayStatusMeta = displayBar
    ? getStageStatusMeta(displayBar.stageStatus, stageStatuses)
    : null;

  return (
    <div className="h-[100dvh] bg-slate-50 p-2 sm:p-3 flex flex-col overflow-hidden">
      <div className="flex flex-col h-full rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
        {/* Top Toolbar (spójny z /admin/harmonogram) */}
        <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-white shrink-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <CalendarRange size={19} className="text-[#4ABBC3] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-sm font-bold text-slate-900 truncate">
                  {clientName}
                </h1>
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 shrink-0 tabular-nums"
                  title={`${filteredOrders.length} zleceń`}
                >
                  {filteredOrders.length}{" "}
                  {filteredOrders.length === 1 ? "zlecenie" : "zl."}
                </span>
              </div>
              <span className="block text-[10.5px] font-medium text-slate-400">
                Grupa ADK • Harmonogram realizacji
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Wyszukiwarka (przy > 1 zleceniu) */}
            {orders.length > 1 && (
              <div className="relative">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Szukaj zlecenia..."
                  className="pl-7 pr-7 py-1 text-xs rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none w-[160px]"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title="Wyczyść"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            )}

            {/* Zoom */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/90 p-0.5 text-xs font-semibold">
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
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => scrollByStep(-1)}
                className="p-1 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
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
                className="p-1 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
                title="Przewiń w prawo"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
            >
              <LogOut className="size-3.5" />
              <span className="hidden sm:inline">Wyloguj</span>
            </button>
          </div>
        </header>

        {/* Dedykowany pasek filtrów statusów CRM (kolejność z Kanbanu od lewej do prawej) */}
        {availableStatuses.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-slate-200 bg-slate-50/70 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedStatusKeys([])}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                selectedStatusKeys.length === 0
                  ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                  : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-100/80"
              }`}
            >
              <span>Wszystkie</span>
              <span
                className={`text-[10.5px] tabular-nums px-1.5 py-0.2 rounded-full ${
                  selectedStatusKeys.length === 0
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {orders.length}
              </span>
            </button>

            {availableStatuses.map((st) => {
              const isSelected = selectedStatusKeys.includes(st.key);
              const style = deriveStatusStyle(st.color);
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => toggleStatusFilter(st.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-all cursor-pointer ${
                    isSelected
                      ? "shadow-xs font-semibold"
                      : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                  style={
                    isSelected
                      ? {
                          backgroundColor: style.solidBg,
                          borderColor: style.solidBorder,
                          color: style.solidText,
                        }
                      : undefined
                  }
                >
                  {isSelected ? (
                    <Check size={12} className="stroke-[2.5] shrink-0" />
                  ) : (
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: st.color }}
                    />
                  )}
                  <span className="whitespace-nowrap">{st.label}</span>
                  <span
                    className={`text-[10.5px] font-semibold tabular-nums px-1.5 py-0.2 rounded-full ${
                      isSelected ? "bg-black/15" : "bg-slate-100 text-slate-500"
                    }`}
                    style={isSelected ? { color: style.solidText } : undefined}
                  >
                    {st.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Main Content */}
        {orders.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center p-8">
            <Calendar className="size-9 text-slate-300" />
            <h2 className="text-sm font-bold text-slate-800">
              Brak aktywnych zleceń w harmonogramie
            </h2>
            <p className="text-xs text-slate-500 max-w-sm">
              Gdy nowe etapy realizacji zostaną zaplanowane, pojawią się automatycznie na tej osi czasu.
            </p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center p-8">
            <Calendar className="size-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-800">
              Brak zleceń spełniających wybrane filtry
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm("");
                  setSelectedStatusKeys([]);
                }}
                className="mt-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Wyczyść filtry
              </button>
            )}
          </div>
        ) : (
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
              style={{
                width: `calc(var(--left-col, 260px) + ${timelineWidth}px)`,
              }}
              className="min-w-full [--left-col:200px] sm:[--left-col:260px]"
            >
              {/* Timeline Header */}
              <div className="flex border-b border-slate-200 bg-slate-50 sticky top-0 z-20">
                <div
                  style={{ width: "var(--left-col)" }}
                  className="sticky left-0 z-30 shrink-0 bg-slate-50 border-r border-slate-200 px-3 sm:px-4 py-3 flex items-center text-[11px] font-bold uppercase tracking-wider text-slate-500 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)]"
                >
                  Zlecenie ({filteredOrders.length})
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
                            ? "bg-red-50 text-red-600 font-bold"
                            : d.isWeekend
                              ? "bg-slate-100/70 text-slate-400"
                              : "text-slate-500"
                        }`}
                      >
                        <div className="text-[10px] leading-tight">
                          {d.dayNum}
                        </div>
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

              {/* Order Rows — zawsze jedna kompaktowa linia (58px) */}
              <div className="divide-y divide-slate-200/90">
                {filteredOrders.map((order) => {
                  const orderTitle = order.customText?.trim() || order.name;
                  const orderStatusStyle = deriveStatusStyle(
                    order.statusColor || "#64748b",
                  );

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

                  const bars = rawStages.map((st) => {
                    const start = normalizeDayStart(st.startDate);
                    const end = Math.max(start, normalizeDayStart(st.endDate));
                    return {
                      key: st.key,
                      label: st.label,
                      color: st.color,
                      stageStatus: st.stageStatus,
                      completedAt: st.completedAt,
                      assignedUser: st.assignedUser,
                      start,
                      end,
                    };
                  });

                  const rowHeightPx = 58;
                  const subtitleParts = [
                    order.customText?.trim() ? order.name : "",
                    order.investmentCity ?? "",
                  ].filter(Boolean);

                  return (
                    <div
                      key={order._id}
                      className="flex bg-white hover:bg-slate-50/50 transition-colors"
                      style={{ height: rowHeightPx }}
                    >
                      {/* Left sticky order info (spójne z /admin/harmonogram) */}
                      <div
                        style={{ width: "var(--left-col)" }}
                        className="sticky left-0 z-10 shrink-0 bg-white border-r border-slate-200 px-3 sm:px-4 py-2 flex flex-col justify-center shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]"
                      >
                        <div
                          className="text-xs font-bold text-slate-900 truncate"
                          title={orderTitle}
                        >
                          {orderTitle}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 min-w-0">
                          <span
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none shrink-0 max-w-[125px]"
                            style={{
                              background: orderStatusStyle.bg,
                              color: orderStatusStyle.text,
                              boxShadow: `inset 0 0 0 1px ${orderStatusStyle.border}`,
                            }}
                            title={`Status: ${order.statusLabel}`}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: orderStatusStyle.dot }}
                            />
                            <span className="truncate">{order.statusLabel}</span>
                          </span>
                          {subtitleParts.length > 0 && (
                            <span
                              className="text-[11px] text-slate-500 truncate min-w-0"
                              title={subtitleParts.join(" • ")}
                            >
                              {subtitleParts.join(" • ")}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Timeline cells & bars (jedna linia) */}
                      <div
                        style={{ width: timelineWidth, height: rowHeightPx }}
                        className="relative flex"
                      >
                        {/* Background day grid */}
                        {days.map((d) => (
                          <div
                            key={d.ts}
                            style={{ width: dayWidth }}
                            className={`h-full border-r border-slate-200/60 ${
                              d.isWeekend ? "bg-slate-100/45" : ""
                            }`}
                          />
                        ))}

                        {/* Today vertical red line */}
                        {todayOffsetDays >= 0 && todayOffsetDays < totalDays && (
                          <div
                            style={{
                              left: todayOffsetDays * dayWidth + dayWidth / 2,
                            }}
                            className="absolute top-0 bottom-0 w-0.5 bg-red-500/75 pointer-events-none z-10"
                          />
                        )}

                        {/* Stage bars (wyraziste, spójne z /admin/harmonogram) */}
                        {bars.map((bar) => {
                          const leftDays = diffDays(windowStartTs, bar.start);
                          const spanDays = Math.max(
                            1,
                            diffDays(bar.start, bar.end) + 1,
                          );
                          const leftPx = leftDays * dayWidth + 2;
                          const widthPx = Math.max(28, spanDays * dayWidth - 4);
                          const isCompleted = bar.stageStatus === "completed";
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
                                top: 13,
                                height: 32,
                                backgroundColor: bar.color,
                              }}
                              title={`${bar.label}: ${formatPlDate(bar.start)} – ${formatPlDate(bar.end)} (${spanDays} dn.)${
                                bar.assignedUser
                                  ? ` • Opiekun: ${bar.assignedUser.fullName}`
                                  : ""
                              }${statusMeta ? ` • ${statusMeta.label}` : ""}`}
                              className={`absolute rounded-lg px-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-white truncate z-10 hover:z-20 cursor-pointer shadow-xs hover:brightness-105 transition text-left ${
                                isCompleted
                                  ? "ring-2 ring-emerald-400 ring-offset-1"
                                  : ""
                              }`}
                            >
                              {isCompleted ? (
                                <CheckCircle2
                                  className="size-3.5 text-emerald-200 shrink-0"
                                  aria-label="Zakończony"
                                />
                              ) : (
                                <Diamond
                                  size={10}
                                  className="fill-white/30 text-white shrink-0"
                                />
                              )}
                              <span className="truncate">
                                {bar.label}
                                {widthPx >= 78 ? ` (${spanDays}d)` : ""}
                              </span>
                            </button>
                          );
                        })}

                        {bars.length === 0 && (
                          <div className="absolute inset-0 flex items-center px-4 pointer-events-none">
                            <span className="text-[11px] italic text-slate-400">
                              Terminy etapów w trakcie ustalania
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Systemowy SideDrawer wysuwany z prawej strony po kliknięciu w etap */}
      <SideDrawer
        open={Boolean(selectedBar)}
        onClose={() => setSelectedBar(null)}
        width={480}
        title={
          displayBar ? (
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-flex shrink-0 items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold text-white shadow-2xs"
                  style={{ backgroundColor: displayBar.stageColor }}
                >
                  {displayBar.stageLabel}
                </span>
                <span className="truncate text-[15px] font-bold text-slate-900 tracking-tight">
                  {displayBar.orderName}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-normal text-slate-500">
                {displayBar.city && (
                  <>
                    <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                      <MapPin className="size-3 text-slate-400 shrink-0" />
                      {displayBar.city}
                    </span>
                    <span className="text-slate-300 select-none">•</span>
                  </>
                )}
                <span className="inline-flex items-center gap-1 tabular-nums text-slate-500">
                  <Calendar className="size-3 text-slate-400 shrink-0" />
                  {formatPlDate(displayBar.start)} –{" "}
                  {formatPlDate(displayBar.end)}{" "}
                  <span className="text-slate-400">
                    ({displayBar.spanDays} dn.)
                  </span>
                </span>
              </div>
            </div>
          ) : (
            "Szczegóły etapu"
          )
        }
        footer={
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setSelectedBar(null)}
              className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition cursor-pointer"
            >
              Zamknij
            </button>
          </div>
        }
      >
        {displayBar && (
          <div className="p-5 space-y-5">
            {/* Wyróżniona karta osoby odpowiedzialnej za etap (z numerem telefonu) */}
            {displayBar.assignedUser && (
              <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-br from-slate-50 via-white to-teal-50/40 p-4 space-y-3.5 shadow-2xs">
                <div className="flex items-center gap-3.5">
                  <div className="relative shrink-0">
                    {displayBar.assignedUser.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={displayBar.assignedUser.image}
                        alt={displayBar.assignedUser.fullName}
                        className="size-14 rounded-full object-cover ring-2 ring-white shadow-md"
                      />
                    ) : (
                      <div
                        className="size-14 rounded-full flex items-center justify-center text-white text-lg font-bold ring-2 ring-white shadow-md select-none"
                        style={{
                          backgroundColor:
                            displayBar.assignedUser.color || "#4dbdc6",
                        }}
                      >
                        {getInitials(displayBar.assignedUser.fullName)}
                      </div>
                    )}
                    <span className="absolute -bottom-0.5 -right-0.5 size-4 rounded-full bg-emerald-500 ring-2 ring-white flex items-center justify-center">
                      <UserCheck className="size-2.5 text-white stroke-[2.5]" />
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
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
                          className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 hover:underline truncate max-w-full"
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
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition shadow-xs tabular-nums"
                  >
                    <Phone className="size-4 shrink-0" />
                    <span>{displayBar.assignedUser.phone}</span>
                  </a>
                )}
              </div>
            )}

            {/* Termin i status realizacji */}
            <div className="space-y-3">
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
                  Stan etapu
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {displayStatusMeta ? (
                    <span
                      style={{
                        backgroundColor: hexToRgba(displayStatusMeta.color, 0.12),
                        borderColor: hexToRgba(displayStatusMeta.color, 0.4),
                        color: displayStatusMeta.color,
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-bold border"
                    >
                      {displayBar.stageStatus === "completed" ? (
                        <CheckCircle2 className="size-3.5 shrink-0" />
                      ) : (
                        <span
                          className="size-2 rounded-full shrink-0"
                          style={{ backgroundColor: displayStatusMeta.color }}
                        />
                      )}
                      {displayStatusMeta.label}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-semibold bg-white text-slate-600 border border-slate-200">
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
      </SideDrawer>
    </div>
  );
}
