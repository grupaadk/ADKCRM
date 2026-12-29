"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import toast from "react-hot-toast";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import SideDrawer from "@/components/SideDrawer";
import {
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
  Mail,
  Phone,
  RotateCcw,
  Save,
  StickyNote,
  UserCheck,
  UserPlus,
  UserX,
} from "lucide-react";

export interface StageAssignedUserInfo {
  id: Id<"users">;
  fullName: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  email?: string;
  image?: string;
  color?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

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
  assignedUserId?: Id<"users">;
  assignedUser?: StageAssignedUserInfo;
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
  assignedUserId,
  assignedUser,
  checklistProgress,
  onToggleClientVisibility,
  onOpenChecklist,
  onClose,
}: StageDetailsBottomModalProps) {
  const updateDetails = useMutation(
    api.stageChecklists.updateOrderScheduleStageDetails,
  );
  const activeUsers = useQuery(api.users.listAllActive, open ? {} : "skip") ?? [];

  const [noteInput, setNoteInput] = useState(internalNote ?? "");
  const [savingNote, setSavingNote] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [savingAssignee, setSavingAssignee] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const stageKey = stage?.key ?? "";

  // Synchronizuj pole notatki i zamknij picker przy zmianie wybranego etapu / zlecenia
  useEffect(() => {
    setNoteInput(internalNote ?? "");
    setPickerOpen(false);
  }, [orderId, stageKey, internalNote]);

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
      toast.success(
        next === "completed"
          ? "Oznaczono etap jako zakończony."
          : "Cofnięto zakończenie etapu.",
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Nie udało się zapisać statusu.",
      );
    } finally {
      setSavingStatus(false);
    }
  };

  const handleAssignUser = async (nextUserId: Id<"users"> | null) => {
    if (!orderId || !stage || savingAssignee) return;
    setSavingAssignee(true);
    try {
      await updateDetails({
        orderId,
        stageKey: stage.key,
        assignedUserId: nextUserId,
      });
      setPickerOpen(false);
      toast.success(
        nextUserId
          ? "Przypisano osobę do etapu."
          : "Usunięto przypisanie osoby z etapu.",
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Nie udało się zapisać przypisania.",
      );
    } finally {
      setSavingAssignee(false);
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
    <SideDrawer
      open={open}
      onClose={onClose}
      width={500}
      title={
        stage ? (
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="inline-flex shrink-0 items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold text-white shadow-2xs"
                style={{ backgroundColor: stage.color }}
              >
                {stage.label}
              </span>
              <span className="truncate text-[15px] font-bold text-slate-900 tracking-tight">
                {orderTitle}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-normal text-slate-500">
              <span className="truncate font-medium text-slate-600">
                {clientName}
              </span>
              <span className="text-slate-300 select-none">•</span>
              <span className="inline-flex items-center gap-1 tabular-nums text-slate-500">
                <Calendar className="size-3 text-slate-400 shrink-0" />
                {formatPlDate(startDate)} – {formatPlDate(endDate ?? startDate)}
                {spanDays !== null && (
                  <span className="text-slate-400">({spanDays} dn.)</span>
                )}
              </span>
            </div>
          </div>
        ) : (
          "Szczegóły etapu"
        )
      }
      headerActions={
        stage ? (
          stage.clientAllowed ? (
            <button
              type="button"
              onClick={() => onToggleClientVisibility?.(!visibleToClient)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer focus:outline-none ${
                visibleToClient
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                  : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/80"
              }`}
              title="Kliknij, aby przełączyć widoczność tego etapu pod linkiem klienta"
            >
              {visibleToClient ? (
                <>
                  <Eye className="size-3.5 shrink-0" />
                  <span>Widoczny dla klienta</span>
                </>
              ) : (
                <>
                  <EyeOff className="size-3.5 shrink-0" />
                  <span>Ukryty dla klienta</span>
                </>
              )}
            </button>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200"
              title="Ten etap jest oznaczony jako wewnętrzny i nigdy nie jest widoczny dla klienta"
            >
              <Lock className="size-3.5 shrink-0" />
              <span>Wewnętrzny</span>
            </span>
          )
        ) : undefined
      }
      footer={
        stage ? (
          <div className="flex items-center justify-end gap-2">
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
        ) : undefined
      }
    >
      {stage && (
        <div className="p-5 space-y-5">
          {/* Wyróżniona karta osoby przypisanej do etapu (styl profilu z avatarem) */}
          <div className="space-y-2.5">
            {assignedUser ? (
              <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-br from-slate-50 via-white to-sky-50/40 p-4 shadow-2xs">
                <div className="flex items-center gap-3.5">
                  <div className="relative shrink-0">
                    {assignedUser.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={assignedUser.image}
                        alt={assignedUser.fullName}
                        className="size-14 rounded-full object-cover ring-2 ring-white shadow-md"
                      />
                    ) : (
                      <div
                        className="size-14 rounded-full flex items-center justify-center text-white text-lg font-bold ring-2 ring-white shadow-md select-none"
                        style={{
                          backgroundColor: assignedUser.color || "#4dbdc6",
                        }}
                      >
                        {getInitials(assignedUser.fullName)}
                      </div>
                    )}
                    <span
                      className="absolute -bottom-0.5 -right-0.5 size-4 rounded-full bg-emerald-500 ring-2 ring-white flex items-center justify-center"
                      title="Osoba przypisana do etapu"
                    >
                      <UserCheck className="size-2.5 text-white stroke-[2.5]" />
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                        Osoba odpowiedzialna za etap
                      </span>
                    </div>
                    <div className="mt-0.5 text-base font-bold text-slate-900 truncate">
                      {assignedUser.fullName}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      {assignedUser.phone ? (
                        <a
                          href={`tel:${assignedUser.phone.replace(/\s+/g, "")}`}
                          className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800 hover:underline tabular-nums"
                        >
                          <Phone className="size-3 shrink-0" />
                          <span>{assignedUser.phone}</span>
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-600">
                          <Phone className="size-3 shrink-0" />
                          <span>Brak numeru telefonu w profilu</span>
                        </span>
                      )}
                      {assignedUser.email && assignedUser.email.includes("@") && (
                        <a
                          href={`mailto:${assignedUser.email}`}
                          className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 hover:underline truncate"
                        >
                          <Mail className="size-3 shrink-0" />
                          <span className="truncate">{assignedUser.email}</span>
                        </a>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={savingAssignee}
                    onClick={() => setPickerOpen((prev) => !prev)}
                    className="shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                  >
                    {pickerOpen ? "Zwiń" : "Zmień"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="size-12 rounded-full bg-slate-200/80 text-slate-500 flex items-center justify-center shrink-0">
                    <UserPlus className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800">
                      Nie przypisano osoby do etapu
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Przypisz opiekuna — jego dane i telefon zobaczy klient w linku harmonogramu.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingAssignee}
                  onClick={() => setPickerOpen((prev) => !prev)}
                  className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition cursor-pointer"
                >
                  {pickerOpen ? "Anuluj" : "Przypisz"}
                </button>
              </div>
            )}

            {pickerOpen && (
              <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Wybierz osobę odpowiedzialną za etap
                  </span>
                  {assignedUserId && (
                    <button
                      type="button"
                      disabled={savingAssignee}
                      onClick={() => void handleAssignUser(null)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                    >
                      <UserX className="size-3" />
                      Usuń przypisanie
                    </button>
                  )}
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {activeUsers.map((u) => {
                    const joined = [u.firstName, u.lastName]
                      .filter(Boolean)
                      .join(" ")
                      .trim();
                    const fullName =
                      joined || u.displayName?.trim() || u.login || "Użytkownik";
                    const isSelected = assignedUserId === u._id;
                    return (
                      <button
                        key={u._id}
                        type="button"
                        disabled={savingAssignee}
                        onClick={() => void handleAssignUser(u._id)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 text-left transition cursor-pointer ${
                          isSelected
                            ? "bg-sky-50/80"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        {u.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={u.image}
                            alt={fullName}
                            className="size-9 rounded-full object-cover shrink-0 ring-1 ring-black/10"
                          />
                        ) : (
                          <div
                            className="size-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 ring-1 ring-black/10"
                            style={{ backgroundColor: u.color || "#4dbdc6" }}
                          >
                            {getInitials(fullName)}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate tabular-nums">
                            {u.phone || "Brak telefonu"}
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="size-4 text-sky-600 shrink-0 stroke-[2.5]" />
                        )}
                      </button>
                    );
                  })}
                  {activeUsers.length === 0 && (
                    <div className="px-3 py-4 text-center text-xs text-slate-400">
                      Brak aktywnych użytkowników.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Akcje etapu */}
          <div className="pb-4 border-b border-slate-200 flex flex-wrap items-center gap-2">
            {stageStatus === "completed" ? (
              <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 pl-2.5 pr-1 py-1 text-xs">
                <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
                <span className="font-bold text-emerald-800">Zakończony</span>
                {completedAt && (
                  <span className="text-[11px] text-emerald-600 tabular-nums">
                    ({formatPlDateTime(completedAt)})
                  </span>
                )}
                <button
                  type="button"
                  disabled={savingStatus}
                  onClick={() => void handleSelectStatus(null)}
                  title="Cofnij zakończenie etapu"
                  className="ml-1 inline-flex items-center gap-1 rounded-md bg-white border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100/70 disabled:opacity-50 transition cursor-pointer"
                >
                  <RotateCcw className="size-3" />
                  Cofnij
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={savingStatus}
                onClick={() => void handleSelectStatus("completed")}
                title="Potwierdź zakończenie etapu — oznaczenie Zakończony pojawi się na harmonogramie"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition cursor-pointer shadow-2xs"
              >
                <CheckCircle2 className="size-3.5" />
                Zakończ etap
              </button>
            )}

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
          </div>

          {/* Notatka wewnętrzna — niewidoczna dla klienta */}
          <div className="space-y-2">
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
              rows={5}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleSaveNote();
                }
              }}
              placeholder="Wpisz notatkę wewnętrzną dla zespołu dotyczącą tego etapu (np. uwagi produkcyjne, braki materiałowe, ustalenia z ekipą)..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-500 focus:outline-none resize-y"
            />
          </div>
        </div>
      )}
    </SideDrawer>
  );
}
