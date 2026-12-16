export type ScheduleStageStatus =
  | "planned"
  | "in_progress"
  | "completed"
  | "delayed"
  | "on_hold";

export interface ScheduleStageStatusMeta {
  key: ScheduleStageStatus;
  label: string;
  color: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

export const SCHEDULE_STAGE_STATUSES: readonly ScheduleStageStatusMeta[] = [
  {
    key: "planned",
    label: "Zaplanowany",
    color: "#64748b",
    bgClass: "bg-slate-100",
    textClass: "text-slate-700",
    borderClass: "border-slate-300",
  },
  {
    key: "in_progress",
    label: "W trakcie",
    color: "#0284c7",
    bgClass: "bg-sky-50",
    textClass: "text-sky-700",
    borderClass: "border-sky-300",
  },
  {
    key: "completed",
    label: "Zakończony",
    color: "#059669",
    bgClass: "bg-emerald-50",
    textClass: "text-emerald-700",
    borderClass: "border-emerald-300",
  },
  {
    key: "delayed",
    label: "Opóźniony",
    color: "#e11d48",
    bgClass: "bg-rose-50",
    textClass: "text-rose-700",
    borderClass: "border-rose-300",
  },
  {
    key: "on_hold",
    label: "Wstrzymany",
    color: "#d97706",
    bgClass: "bg-amber-50",
    textClass: "text-amber-800",
    borderClass: "border-amber-300",
  },
];

export function getStageStatusMeta(
  status?: string | null,
): ScheduleStageStatusMeta | null {
  if (!status) return null;
  return SCHEDULE_STAGE_STATUSES.find((s) => s.key === status) ?? null;
}

export interface ScheduleStageDef {
  key: string;
  label: string;
  color: string;
  defaultDays: number;
  clientAllowed: boolean;
  defaultClientVisible: boolean;
  isCore: boolean;
  sortOrder: number;
  isArchived?: boolean;
}

export const CORE_STAGE_KEYS = ["kitting", "installation"] as const;
export type CoreStageKey = (typeof CORE_STAGE_KEYS)[number];

export const CORE_SCHEDULE_STAGES: readonly ScheduleStageDef[] = [
  {
    key: "kitting",
    label: "Kompletacja",
    color: "#0284c7",
    defaultDays: 3,
    clientAllowed: true,
    defaultClientVisible: true,
    isCore: true,
    sortOrder: 0,
  },
  {
    key: "installation",
    label: "Montaż",
    color: "#059669",
    defaultDays: 2,
    clientAllowed: true,
    defaultClientVisible: true,
    isCore: true,
    sortOrder: 1,
  },
];

export const CORE_STAGE_KEY_SET: ReadonlySet<string> = new Set(CORE_STAGE_KEYS);

export function isCoreStageKey(key: string): key is CoreStageKey {
  return CORE_STAGE_KEY_SET.has(key);
}

/**
 * Scala etapy zapisane w tabeli `scheduleStages` z domyślnymi etapami bazowymi
 * (`kitting`, `installation`), dzięki czemu nie jest wymagana ręczna migracja.
 */
export function resolveScheduleStages(
  dbStages?: ReadonlyArray<ScheduleStageDef>,
  options?: { includeArchived?: boolean },
): ScheduleStageDef[] {
  const includeArchived = options?.includeArchived ?? false;
  const byKey = new Map<string, ScheduleStageDef>();

  for (const core of CORE_SCHEDULE_STAGES) {
    byKey.set(core.key, { ...core });
  }

  for (const doc of dbStages ?? []) {
    const isCore = CORE_STAGE_KEY_SET.has(doc.key);
    byKey.set(doc.key, {
      key: doc.key,
      label: doc.label,
      color: doc.color,
      defaultDays: doc.defaultDays,
      clientAllowed: doc.clientAllowed,
      defaultClientVisible: doc.clientAllowed ? doc.defaultClientVisible : false,
      isCore,
      sortOrder: doc.sortOrder,
      isArchived: isCore ? false : Boolean(doc.isArchived),
    });
  }

  return Array.from(byKey.values())
    .filter((s) => includeArchived || !s.isArchived)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "pl"));
}

/**
 * Kanoniczna reguła widoczności etapu pod publicznym linkiem klienta.
 * Etap z `clientAllowed === false` (wewnętrzny) nigdy nie jest widoczny dla klienta.
 */
export function isStageVisibleToClient(
  stage: Pick<ScheduleStageDef, "clientAllowed" | "defaultClientVisible">,
  overrideVisibleToClient?: boolean | null,
): boolean {
  if (!stage.clientAllowed) return false;
  if (typeof overrideVisibleToClient === "boolean") {
    return overrideVisibleToClient;
  }
  return stage.defaultClientVisible;
}

/**
 * Konwertuje kolor HEX (#rrggbb) na rgba(...) dla subtelnego tła i obramowania w widoku klienta.
 */
export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `rgba(71, 85, 105, ${alpha})`;
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
