export type ScheduleStageStatus = string;

export interface ScheduleStageStatusDef {
  key: string;
  label: string;
  color: string;
  sortOrder?: number;
}

export interface ScheduleStageStatusMeta {
  key: string;
  label: string;
  color: string;
  bgClass?: string;
  textClass?: string;
  borderClass?: string;
}

export const COMPLETED_STAGE_STATUS_META: ScheduleStageStatusMeta = {
  key: "completed",
  label: "Zakończony",
  color: "#059669",
  bgClass: "bg-emerald-50",
  textClass: "text-emerald-700",
  borderClass: "border-emerald-300",
};

export const SCHEDULE_STAGE_STATUS_COLOR_PRESETS: readonly string[] = [
  "#64748b",
  "#0284c7",
  "#059669",
  "#e11d48",
  "#d97706",
  "#7c3aed",
  "#0d9488",
  "#ea580c",
];

/**
 * Zwraca metadane statusu etapu na podstawie globalnej listy zdefiniowanej przez użytkowników
 * (oraz wbudowanego statusu "completed" z przycisku "Potwierdź zakończenie etapu").
 */
export function getStageStatusMeta(
  status?: string | null,
  customStatuses?: ReadonlyArray<ScheduleStageStatusDef>,
): ScheduleStageStatusMeta | null {
  if (!status) return null;
  const custom = customStatuses?.find((s) => s.key === status);
  if (custom) {
    return {
      key: custom.key,
      label: custom.label,
      color: custom.color,
    };
  }
  if (status === "completed") {
    return COMPLETED_STAGE_STATUS_META;
  }
  return null;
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
