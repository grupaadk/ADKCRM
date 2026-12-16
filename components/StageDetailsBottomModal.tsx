"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import toast from "react-hot-toast";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  SCHEDULE_STAGE_STATUS_COLOR_PRESETS,
  getStageStatusMeta,
  hexToRgba,
  isCoreStageKey,
  type ScheduleStageDef,
  type ScheduleStageStatus,
} from "@/lib/scheduleStages";
import {
  Calendar,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  ListChecks,
  Lock,
  Plus,
  RotateCcw,
  Save,
  StickyNote,
  X,
} from "lucide-react";

function formatPlDate(ts?: number): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatPlDateTime(ts?: number): string {
  if (!ts) return "";
  return new Date(ts).toLocaleString("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type StageDetailsBottomModalProps = Readonly<{
  open: boolean;
  orderId: Id<"orders"> | null;
  orderTitle: string;
  clientName: string;
  stage: ScheduleStageDef | null;
  startDate?: number;
  endDate?: number;
  visibleToClient: boolean;
  stageStatus?: ScheduleStageStatus;
  completedAt?: number;
  internalNote?: string;
  checklistProgress?: { done: number; total: number };
  onToggleClientVisibility?: (nextVisible: boolean) => void;
  onOpenChecklist?: () => void;
  onClose: () => void;
}>;

export default function StageDetailsBottomModal({
  open,
  orderId,
  orderTitle,
  clientName,
  stage,
  startDate,
  endDate,
  visibleToClient,
  stageStatus,
  completedAt,
  internalNote,
  checklistProgress,
  onToggleClientVisibility,
  onOpenChecklist,
  onClose,
}: StageDetailsBottomModalProps) {
  const updateDetails = useMutation(
    api.stageChecklists.updateOrderScheduleStageDetails,
  );
  const globalStatuses =
    useQuery(api.stageChecklists.listScheduleStageStatuses, open ? {} : "skip") ?? [];
  const createGlobalStatus = useMutation(
    api.stageChecklists.createScheduleStageStatus,
  );
  const deleteGlobalStatus = useMutation(
    api.stageChecklists.deleteScheduleStageStatus,
  );

  const [noteInput, setNoteInput] = useState(internalNote ?? "");
  const [savingNote, setSavingNote] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [addingStatus, setAddingStatus] = useState(false);
  const [newStatusLabel, setNewStatusLabel] = useState("");
  const [newStatusColor, setNewStatusColor] = useState<string>(
    SCHEDULE_STAGE_STATUS_COLOR_PRESETS[1],
  );
  const [creatingStatus, setCreatingStatus] = useState(false);

  const stageKey = stage?.key ?? "";

  // Synchronizuj pole notatki przy zmianie wybranego etapu / zlecenia
  useEffect(() => {
    setNoteInput(internalNote ?? "");
  }, [orderId, stageKey, internalNote]);

  // Zamknięcie klawiszem Escape (aktywne tylko gdy otwarty)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const spanDays =
    startDate && endDate
      ? Math.max(1, Math.round((endDate - startDate) / 86_400_000) + 1)
      : startDate
        ? 1
        : null;

  const isNoteDirty = noteInput.trim() !== (internalNote ?? "").trim();

  const handleSelectStatus = async (next: ScheduleStageStatus | null) => {
    if (!orderId || !stage || savingStatus) return;
    setSavingStatus(true);
    try {
      await updateDetails({
        orderId,
        stageKey: stage.key,
        stageStatus: next,
      });
      const label = getStageStatusMeta(next, globalStatuses)?.label;
      toast.success(
        label
          ? `Ustawiono status etapu: ${label}`
          : "Wyczyszczono status etapu.",
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Nie udało się zapisać statusu.",
      );
    } finally {
      setSavingStatus(false);
    }
  };

  const handleSaveNote = async () => {
    if (!orderId || !stage || savingNote) return;
    setSavingNote(true);
    try {
      await updateDetails({
        orderId,
        stageKey: stage.key,
        internalNote: noteInput.trim() ? noteInput.trim() : null,
      });
      toast.success("Zapisano notatkę wewnętrzną.");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Nie udało się zapisać notatki.",
      );
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100]"
      style={{ pointerEvents: open ? "auto" : "none" }}
      aria-hidden={!open}
    >
      {/* Tło z płynnym fade */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/35 backdrop-blur-[1px] transition-opacity duration-300 ease-out"
        style={{ opacity: open ? 1 : 0 }}
      />

      {/* Panel na całą szerokość ekranu, płynnie wysuwany od dołu */}
      <div
        role="dialog"
        aria-modal={open}
        aria-label={stage ? `Szczegóły etapu ${stage.label}` : "Szczegóły etapu"}
        onClick={(e) => e.stopPropagation()}
        style={{
          transform: open ? "translateY(0)" : "translateY(100%)",
        }}
        className="absolute inset-x-0 bottom-0 w-full rounded-t-2xl bg-white border-t border-slate-200 shadow-[0_-16px_48px_-12px_rgba(15,23,42,0.28)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-transform overflow-hidden"
      >
        {/* Drag handle indicator */}
        <div className="pt-2.5 pb-1 flex justify-center">
          <div className="w-12 h-1 rounded-full bg-slate-300" />
        </div>

        {stage && (
          <>
            {/* Header */}
            <div className="px-5 sm:px-8 pb-3.5 pt-1 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-bold text-white shadow-2xs"
                    style={{ backgroundColor: stage.color }}
                  >
                    {stage.label}
                  </span>
                  <h2 className="text-base font-bold text-slate-900 truncate">
                    {orderTitle}
                  </h2>
                  <span className="text-xs text-slate-400 truncate">
                    • {clientName}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="size-3.5 text-slate-400" />
                    {formatPlDate(startDate)} – {formatPlDate(endDate ?? startDate)}
                    {spanDays !== null && (
                      <span className="text-slate-400">({spanDays} dn.)</span>
                    )}
                  </span>

                  {stage.clientAllowed ? (
                    <button
                      type="button"
                      onClick={() => onToggleClientVisibility?.(!visibleToClient)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border transition cursor-pointer ${
                        visibleToClient
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                          : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70"
                      }`}
                      title="Kliknij, aby przełączyć widoczność tego etapu pod linkiem klienta"
                    >
                      {visibleToClient ? (
                        <>
                          <Eye className="size-3" />
                          Widoczny dla klienta
                        </>
                      ) : (
                        <>
                          <EyeOff className="size-3" />
                          Ukryty dla klienta
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                      <Lock className="size-3" />
                      Etap wewnętrzny (niedostępny dla klienta)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {isCoreStageKey(stage.key) && onOpenChecklist && (
                  <button
                    type="button"
                    onClick={onOpenChecklist}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                  >
                    <ListChecks className="size-3.5 text-slate-500" />
                    <span>Checklista</span>
                    {checklistProgress && checklistProgress.total > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-slate-200 text-[10.5px] font-bold tabular-nums">
                        {checklistProgress.done}/{checklistProgress.total}
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                  title="Zamknij (Esc)"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            {/* Body — pełna szerokość, na desktopie 2 kolumny */}
            <div className="px-5 sm:px-8 py-5 max-h-[72vh] overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Lewa kolumna: Potwierdzenie zakończenia + Status etapu dla klienta */}
              <div className="space-y-4">
                {stageStatus === "completed" ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="size-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                        <CheckCircle2 className="size-4.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-emerald-950">
                          Zakończenie etapu zostało potwierdzone
                        </div>
                        {completedAt && (
                          <div className="text-[11px] text-emerald-700 tabular-nums">
                            Potwierdzono: {formatPlDateTime(completedAt)}
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={savingStatus}
                      onClick={() => void handleSelectStatus(null)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100/70 disabled:opacity-50 transition cursor-pointer shrink-0"
                    >
                      <RotateCcw className="size-3.5" />
                      Cofnij zakończenie
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-600">
                      Po ukończeniu prac potwierdź zakończenie etapu — oznaczenie{" "}
                      <strong className="font-semibold text-slate-800">
                        Zakończony
                      </strong>{" "}
                      pojawi się na etykiecie harmonogramu.
                    </div>
                    <button
                      type="button"
                      disabled={savingStatus}
                      onClick={() => void handleSelectStatus("completed")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition cursor-pointer shadow-xs shrink-0"
                    >
                      <CheckCircle2 className="size-4" />
                      Potwierdź zakończenie etapu
                    </button>
                  </div>
                )}

                {/* Status etapu — widoczny dla klienta */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        Status etapu
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200/80 text-[10.5px] font-semibold">
                        <Eye className="size-3" />
                        Widoczny dla klienta
                      </span>
                    </div>
                    {stageStatus && (
                      <button
                        type="button"
                        disabled={savingStatus}
                        onClick={() => void handleSelectStatus(null)}
                        className="text-[11px] font-semibold text-slate-400 hover:text-slate-700 transition cursor-pointer"
                      >
                        Wyczyść status
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {globalStatuses.map((st) => {
                      const selected = stageStatus === st.key;
                      return (
                        <div
                          key={st._id}
                          className="group/pill relative inline-flex items-center"
                        >
                          <button
                            type="button"
                            disabled={savingStatus}
                            onClick={() =>
                              void handleSelectStatus(selected ? null : st.key)
                            }
                            style={
                              selected
                                ? {
                                    backgroundColor: st.color,
                                    borderColor: st.color,
                                    color: "#ffffff",
                                  }
                                : {
                                    backgroundColor: hexToRgba(st.color, 0.1),
                                    borderColor: hexToRgba(st.color, 0.35),
                                    color: st.color,
                                  }
                            }
                            className={`inline-flex items-center gap-1.5 pl-3 pr-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer disabled:opacity-60 hover:brightness-95 ${
                              selected ? "shadow-xs" : ""
                            }`}
                          >
                            {selected ? (
                              <Check className="size-3.5 shrink-0" />
                            ) : (
                              <span
                                className="size-2 rounded-full shrink-0"
                                style={{ backgroundColor: st.color }}
                              />
                            )}
                            <span>{st.label}</span>
                          </button>
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              if (
                                !confirm(
                                  `Usunąć globalny status „${st.label}”?`,
                                )
                              ) {
                                return;
                              }
                              try {
                                if (stageStatus === st.key) {
                                  await handleSelectStatus(null);
                                }
                                await deleteGlobalStatus({ id: st._id });
                                toast.success("Usunięto globalny status.");
                              } catch (err: unknown) {
                                toast.error(
                                  err instanceof Error
                                    ? err.message
                                    : "Nie udało się usunąć statusu.",
                                );
                              }
                            }}
                            title={`Usuń globalny status „${st.label}”`}
                            className="ml-0.5 p-0.5 rounded-full text-slate-300 hover:text-rose-600 hover:bg-rose-50 opacity-0 group-hover/pill:opacity-100 focus:opacity-100 transition cursor-pointer"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      );
                    })}

                    {!addingStatus && (
                      <button
                        type="button"
                        onClick={() => setAddingStatus(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:border-[#4dbdc6] hover:text-[#2b8f98] hover:bg-teal-50/40 transition cursor-pointer"
                      >
                        <Plus className="size-3.5" />
                        Dodaj status
                      </button>
                    )}
                  </div>

                  {globalStatuses.length === 0 && !addingStatus && (
                    <p className="text-[11px] text-slate-400">
                      Brak zdefiniowanych statusów. Dodane statusy będą dostępne globalnie dla wszystkich etapów.
                    </p>
                  )}

                  {addingStatus && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          autoFocus
                          type="text"
                          maxLength={48}
                          value={newStatusLabel}
                          onChange={(e) => setNewStatusLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void (async () => {
                                const trimmed = newStatusLabel.trim();
                                if (!trimmed || creatingStatus) return;
                                setCreatingStatus(true);
                                try {
                                  const created = await createGlobalStatus({
                                    label: trimmed,
                                    color: newStatusColor,
                                  });
                                  setNewStatusLabel("");
                                  setAddingStatus(false);
                                  await handleSelectStatus(created.key);
                                  toast.success(
                                    `Dodano globalny status „${created.label}”.`,
                                  );
                                } catch (err: unknown) {
                                  toast.error(
                                    err instanceof Error
                                      ? err.message
                                      : "Nie udało się dodać statusu.",
                                  );
                                } finally {
                                  setCreatingStatus(false);
                                }
                              })();
                            } else if (e.key === "Escape") {
                              e.stopPropagation();
                              setAddingStatus(false);
                              setNewStatusLabel("");
                            }
                          }}
                          placeholder="Nazwa globalnego statusu (np. W produkcji, Czeka na szybę...)"
                          className="flex-1 min-w-[200px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#4dbdc6]"
                        />
                        <button
                          type="button"
                          disabled={!newStatusLabel.trim() || creatingStatus}
                          onClick={async () => {
                            const trimmed = newStatusLabel.trim();
                            if (!trimmed || creatingStatus) return;
                            setCreatingStatus(true);
                            try {
                              const created = await createGlobalStatus({
                                label: trimmed,
                                color: newStatusColor,
                              });
                              setNewStatusLabel("");
                              setAddingStatus(false);
                              await handleSelectStatus(created.key);
                              toast.success(
                                `Dodano globalny status „${created.label}”.`,
                              );
                            } catch (err: unknown) {
                              toast.error(
                                err instanceof Error
                                  ? err.message
                                  : "Nie udało się dodać statusu.",
                              );
                            } finally {
                              setCreatingStatus(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer"
                        >
                          {creatingStatus ? "Dodawanie..." : "Dodaj"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAddingStatus(false);
                            setNewStatusLabel("");
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer"
                          title="Anuluj"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-medium text-slate-500 mr-1">
                          Kolor:
                        </span>
                        {SCHEDULE_STAGE_STATUS_COLOR_PRESETS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setNewStatusColor(c)}
                            style={{ backgroundColor: c }}
                            className={`size-4.5 rounded-full transition-transform cursor-pointer ${
                              newStatusColor === c
                                ? "ring-2 ring-offset-1 ring-slate-900 scale-110"
                                : "opacity-80 hover:opacity-100"
                            }`}
                            title={c}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Prawa kolumna: Notatka wewnętrzna — niewidoczna dla klienta */}
              <div className="space-y-2 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StickyNote className="size-3.5 text-amber-600" />
                    <span className="text-xs font-bold text-slate-800">
                      Notatka wewnętrzna
                    </span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 text-[10.5px] font-semibold">
                      <Lock className="size-3" />
                      Klient jej nie widzi
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Cmd/Ctrl + Enter aby zapisać
                  </span>
                </div>

                <textarea
                  rows={4}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                      e.preventDefault();
                      void handleSaveNote();
                    }
                  }}
                  placeholder="Wpisz notatkę wewnętrzną dla zespołu dotyczącą tego etapu (np. uwagi produkcyjne, braki materiałowe, ustalenia z ekipą)..."
                  className="w-full flex-1 rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-500 focus:outline-none resize-y"
                />

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                  >
                    Zamknij
                  </button>
                  <button
                    type="button"
                    disabled={savingNote || !isNoteDirty}
                    onClick={() => void handleSaveNote()}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-45 transition cursor-pointer shadow-xs"
                  >
                    <Save className="size-3.5" />
                    {savingNote ? "Zapisywanie..." : "Zapisz notatkę"}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
