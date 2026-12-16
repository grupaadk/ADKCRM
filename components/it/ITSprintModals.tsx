"use client";

import { useState } from "react";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { X, Plus, Trash2, CheckCircle2, Play, Sparkles } from "lucide-react";

function toDateInputValue(timestamp?: number): string {
  if (!timestamp) return "";
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function fromDateInputValue(value: string): number | undefined {
  if (!value) return undefined;
  const parsed = new Date(`${value}T00:00:00`).getTime();
  return Number.isNaN(parsed) ? undefined : parsed;
}

const PRESET_COLORS = [
  "#94a3b8",
  "#3b82f6",
  "#4dbdc6",
  "#f59e0b",
  "#8b5cf6",
  "#22c55e",
  "#ef4444",
];

type CreateEditSprintModalProps = Readonly<{
  mode: "create" | "edit";
  sprint?: Doc<"itKanbanSprints">;
  defaultName?: string;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    goal?: string;
    startDate?: number;
    endDate?: number;
  }) => Promise<void>;
}>;

export function CreateEditSprintModal({
  mode,
  sprint,
  defaultName = "",
  onClose,
  onSubmit,
}: CreateEditSprintModalProps) {
  const [name, setName] = useState(sprint?.name ?? defaultName);
  const [goal, setGoal] = useState(sprint?.goal ?? "");
  const [startDate, setStartDate] = useState(toDateInputValue(sprint?.startDate));
  const [endDate, setEndDate] = useState(toDateInputValue(sprint?.endDate));
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        goal: goal.trim() || undefined,
        startDate: fromDateInputValue(startDate),
        endDate: fromDateInputValue(endDate),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            {mode === "create" ? "Utwórz sprint" : "Edytuj sprint"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
          >
            <X className="size-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="px-5 py-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nazwa sprintu *
              </label>
              <input
                autoFocus
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="np. Sprint 14"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4dbdc6] focus:ring-2 focus:ring-[#4dbdc6]/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Data rozpoczęcia
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4dbdc6]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Data zakończenia
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4dbdc6]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Cel sprintu
              </label>
              <textarea
                rows={3}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Co zespół chce dowieźć w tym sprincie?"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4dbdc6] focus:ring-2 focus:ring-[#4dbdc6]/20 resize-none"
              />
            </div>
          </div>
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 transition"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={!name.trim() || saving}
              className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 transition"
            >
              {mode === "create" ? "Utwórz sprint" : "Zapisz zmiany"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

type StartSprintModalProps = Readonly<{
  sprint: Doc<"itKanbanSprints">;
  taskCount: number;
  hasActiveSprint: boolean;
  onClose: () => void;
  onConfirm: (data: {
    name: string;
    goal?: string;
    startDate: number;
    endDate?: number;
  }) => Promise<void>;
}>;

export function StartSprintModal({
  sprint,
  taskCount,
  hasActiveSprint,
  onClose,
  onConfirm,
}: StartSprintModalProps) {
  const today = Date.now();
  const twoWeeksLater = today + 14 * 24 * 60 * 60 * 1000;

  const [name, setName] = useState(sprint.name);
  const [goal, setGoal] = useState(sprint.goal ?? "");
  const [startDate, setStartDate] = useState(
    toDateInputValue(sprint.startDate ?? today),
  );
  const [endDate, setEndDate] = useState(
    toDateInputValue(sprint.endDate ?? twoWeeksLater),
  );
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onConfirm({
        name: name.trim(),
        goal: goal.trim() || undefined,
        startDate: fromDateInputValue(startDate) ?? Date.now(),
        endDate: fromDateInputValue(endDate),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Play className="size-4 text-[#4dbdc6]" />
            <h3 className="text-base font-bold text-slate-900">Rozpocznij sprint</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="px-5 py-4 space-y-4">
            <p className="text-xs text-slate-600">
              W tym sprincie znajduje się <strong>{taskCount}</strong>{" "}
              {taskCount === 1 ? "zadanie" : taskCount >= 2 && taskCount <= 4 ? "zadania" : "zadań"}.
            </p>

            {hasActiveSprint && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Uwaga: inny sprint jest obecnie aktywny — jego uruchomienie automatycznie oznaczy poprzedni sprint jako zakończony.
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nazwa sprintu *
              </label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4dbdc6]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Data rozpoczęcia
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4dbdc6]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Data zakończenia
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4dbdc6]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Cel sprintu
              </label>
              <textarea
                rows={2}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Opcjonalny cel sprintu..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4dbdc6] resize-none"
              />
            </div>
          </div>
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 transition"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={!name.trim() || saving}
              className="px-4 py-2 text-xs font-semibold bg-[#4dbdc6] text-white rounded-lg hover:bg-[#3caeb7] disabled:opacity-50 transition"
            >
              Rozpocznij sprint
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

type CompleteSprintModalProps = Readonly<{
  sprint: Doc<"itKanbanSprints">;
  completedCount: number;
  incompleteCount: number;
  plannedSprints: Doc<"itKanbanSprints">[];
  onClose: () => void;
  onConfirm: (moveIncompleteToSprintId: Id<"itKanbanSprints"> | null) => Promise<void>;
}>;

export function CompleteSprintModal({
  sprint,
  completedCount,
  incompleteCount,
  plannedSprints,
  onClose,
  onConfirm,
}: CompleteSprintModalProps) {
  const [target, setTarget] = useState<string>("backlog");
  const [saving, setSaving] = useState(false);

  const handleConfirm = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const targetId =
        target === "backlog" ? null : (target as Id<"itKanbanSprints">);
      await onConfirm(targetId);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-emerald-600" />
            <h3 className="text-base font-bold text-slate-900">
              Zakończ sprint: {sprint.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <div className="bg-slate-50 p-4 rounded-xl flex items-center justify-around border border-slate-100">
            <div className="text-center">
              <div className="text-2xl font-bold text-emerald-600">{completedCount}</div>
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mt-0.5">
                Ukończone
              </div>
            </div>
            <div className="w-px h-10 bg-slate-200" />
            <div className="text-center">
              <div className="text-2xl font-bold text-amber-500">{incompleteCount}</div>
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mt-0.5">
                Otwarte
              </div>
            </div>
          </div>

          {incompleteCount > 0 && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Przenieś otwarte zadania ({incompleteCount}) do:
              </label>
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#4dbdc6]"
              >
                <option value="backlog">Backlog</option>
                {plannedSprints.map((ps) => (
                  <option key={ps._id} value={ps._id}>
                    {ps.name} (planowany)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 transition"
          >
            Anuluj
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleConfirm}
            className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 transition"
          >
            Zakończ sprint
          </button>
        </div>
      </div>
    </div>
  );
}

type ManageStatusesModalProps = Readonly<{
  columns: Doc<"itKanbanColumns">[];
  taskCountsByColumn: Record<string, number>;
  onClose: () => void;
  onCreateColumn: (title: string, color: string) => Promise<void>;
  onUpdateColumn: (id: Id<"itKanbanColumns">, title: string, color: string) => Promise<void>;
  onDeleteColumn: (id: Id<"itKanbanColumns">) => Promise<void>;
  onCreateDefaults: () => Promise<void>;
}>;

export function ManageStatusesModal({
  columns,
  taskCountsByColumn,
  onClose,
  onCreateColumn,
  onUpdateColumn,
  onDeleteColumn,
  onCreateDefaults,
}: ManageStatusesModalProps) {
  const [newTitle, setNewTitle] = useState("");
  const [newColor, setNewColor] = useState(PRESET_COLORS[1]);
  const [editingId, setEditingId] = useState<Id<"itKanbanColumns"> | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editColor, setEditColor] = useState("#94a3b8");

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await onCreateColumn(newTitle.trim(), newColor);
    setNewTitle("");
  };

  const handleSaveEdit = async (id: Id<"itKanbanColumns">) => {
    if (!editTitle.trim()) return;
    await onUpdateColumn(id, editTitle.trim(), editColor);
    setEditingId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Statusy zadań IT</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4 max-h-[70vh] overflow-y-auto">
          {columns.length === 0 ? (
            <div className="text-center py-4 space-y-3">
              <p className="text-xs text-slate-500">
                Brak zdefiniowanych statusów zadań. Możesz utworzyć domyślny zestaw (Do zrobienia, W trakcie, Gotowe).
              </p>
              <button
                type="button"
                onClick={() => void onCreateDefaults()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#4dbdc6] text-white rounded-lg hover:bg-[#3caeb7]"
              >
                <Sparkles className="size-3.5" />
                Utwórz domyślne statusy
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {columns.map((col) => {
                const count = taskCountsByColumn[col._id] ?? 0;
                const isEditing = editingId === col._id;
                return (
                  <div
                    key={col._id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 bg-slate-50/60"
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-2 flex-1">
                        <input
                          type="color"
                          value={editColor}
                          onChange={(e) => setEditColor(e.target.value)}
                          className="size-6 rounded border-0 bg-transparent cursor-pointer"
                        />
                        <input
                          autoFocus
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleSaveEdit(col._id);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          className="flex-1 text-sm bg-white border border-slate-200 rounded px-2 py-1 outline-none focus:border-[#4dbdc6]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit(col._id)}
                          className="text-xs font-semibold text-[#4dbdc6] hover:underline"
                        >
                          Zapisz
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(col._id);
                            setEditTitle(col.title);
                            setEditColor(col.color || "#94a3b8");
                          }}
                          className="flex items-center gap-2.5 flex-1 text-left"
                          title="Kliknij, aby edytować"
                        >
                          <span
                            className="size-3 rounded-full flex-shrink-0"
                            style={{ backgroundColor: col.color || "#94a3b8" }}
                          />
                          <span className="text-sm font-medium text-slate-800">{col.title}</span>
                          <span className="text-[11px] text-slate-400">({count})</span>
                        </button>
                        <button
                          type="button"
                          disabled={count > 0}
                          onClick={() => void onDeleteColumn(col._id)}
                          title={
                            count > 0
                              ? "Nie można usunąć statusu z przypisanymi zadaniami"
                              : "Usuń status"
                          }
                          className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleAdd} className="pt-2 border-t border-slate-100 space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">
              Dodaj nowy status
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="np. Do testów"
                className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-[#4dbdc6]"
              />
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-40"
              >
                <Plus className="size-3.5" />
                Dodaj
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewColor(c)}
                  className={`size-5 rounded-full transition-transform ${
                    newColor === c ? "ring-2 ring-offset-1 ring-slate-900 scale-110" : ""
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </form>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-100"
          >
            Gotowe
          </button>
        </div>
      </div>
    </div>
  );
}
