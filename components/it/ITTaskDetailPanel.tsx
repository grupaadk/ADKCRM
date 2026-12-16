"use client";

import { useState } from "react";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import {
  X,
  CheckCircle2,
  Trash2,
  Calendar,
  Flag,
  Layers,
  AlignLeft,
  ArrowUp,
  Minus,
  ArrowDown,
} from "lucide-react";

type TaskPriority = "low" | "normal" | "high";

type ITTaskDetailPanelProps = Readonly<{
  task: Doc<"itKanbanTasks">;
  columns: Doc<"itKanbanColumns">[];
  sprints: Doc<"itKanbanSprints">[];
  onClose: () => void;
  onUpdate: (updates: {
    title?: string;
    description?: string;
    columnId?: Id<"itKanbanColumns">;
    sprintId?: Id<"itKanbanSprints"> | null;
    priority?: TaskPriority;
    isCompleted?: boolean;
  }) => Promise<void>;
  onDelete: () => Promise<void>;
}>;

const PRIORITY_OPTIONS: {
  value: TaskPriority;
  label: string;
  colorClass: string;
}[] = [
  { value: "high", label: "Wysoki", colorClass: "text-red-600" },
  { value: "normal", label: "Normalny", colorClass: "text-amber-600" },
  { value: "low", label: "Niski", colorClass: "text-sky-600" },
];

export function ITTaskDetailPanel({
  task,
  columns,
  sprints,
  onClose,
  onUpdate,
  onDelete,
}: ITTaskDetailPanelProps) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [savingDesc, setSavingDesc] = useState(false);

  const assignableSprints = sprints.filter((s) => s.status !== "completed");
  const currentColumn = columns.find((c) => c._id === task.columnId);

  const handleSaveTitle = async () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setTitle(task.title);
      return;
    }
    if (trimmed !== task.title) {
      await onUpdate({ title: trimmed });
    }
  };

  const handleSaveDescription = async () => {
    const trimmed = description.trim();
    if (trimmed === (task.description ?? "")) return;
    setSavingDesc(true);
    try {
      await onUpdate({ description: trimmed });
    } finally {
      setSavingDesc(false);
    }
  };

  return (
    <aside className="w-full xl:w-[390px] flex-shrink-0 bg-white border border-slate-200/90 rounded-2xl shadow-xs flex flex-col overflow-hidden self-start xl:sticky xl:top-6">
      {/* Top Bar */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => void onUpdate({ isCompleted: !task.isCompleted })}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
              task.isCompleted
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
            }`}
          >
            <CheckCircle2 className="size-3.5" />
            {task.isCompleted ? "Ukończone" : "Oznacz jako ukończone"}
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (confirm("Usunąć to zadanie?")) {
                void onDelete();
              }
            }}
            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
            title="Usuń zadanie"
          >
            <Trash2 className="size-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition"
            title="Zamknij panel"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 space-y-5 overflow-y-auto max-h-[calc(100vh-12rem)]">
        {/* Editable Title */}
        <div>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => void handleSaveTitle()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
            className={`w-full text-base font-bold bg-transparent border border-transparent hover:border-slate-200 focus:border-[#4dbdc6] focus:bg-white rounded-lg px-2 py-1.5 -mx-2 outline-none transition ${
              task.isCompleted ? "text-slate-400 line-through" : "text-slate-900"
            }`}
          />
        </div>

        {/* Jira-style Metadata Fields */}
        <div className="rounded-xl border border-slate-200/80 divide-y divide-slate-100 bg-slate-50/40">
          {/* Status */}
          <div className="px-3 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
              <Layers className="size-3.5" />
              Status
            </span>
            <div className="flex items-center gap-2">
              {currentColumn && (
                <span
                  className="size-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: currentColumn.color || "#94a3b8" }}
                />
              )}
              <select
                value={task.columnId}
                onChange={(e) =>
                  void onUpdate({
                    columnId: e.target.value as Id<"itKanbanColumns">,
                  })
                }
                className="text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-[#4dbdc6] cursor-pointer"
              >
                {columns.map((col) => (
                  <option key={col._id} value={col._id}>
                    {col.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Sprint */}
          <div className="px-3 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
              <Calendar className="size-3.5" />
              Sprint
            </span>
            <select
              value={task.sprintId ?? "backlog"}
              onChange={(e) => {
                const val = e.target.value;
                void onUpdate({
                  sprintId: val === "backlog" ? null : (val as Id<"itKanbanSprints">),
                });
              }}
              className="text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-[#4dbdc6] cursor-pointer max-w-[200px]"
            >
              <option value="backlog">Backlog</option>
              {assignableSprints.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                  {s.status === "active" ? " (Aktywny)" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Priority */}
          <div className="px-3 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
              <Flag className="size-3.5" />
              Priorytet
            </span>
            <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200">
              {PRIORITY_OPTIONS.map((opt) => {
                const active = task.priority === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => void onUpdate({ priority: opt.value })}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition ${
                      active
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {opt.value === "high" ? (
                      <ArrowUp className={`size-3 ${active ? "text-red-300" : opt.colorClass}`} />
                    ) : opt.value === "low" ? (
                      <ArrowDown className={`size-3 ${active ? "text-sky-300" : opt.colorClass}`} />
                    ) : (
                      <Minus className={`size-3 ${active ? "text-amber-300" : opt.colorClass}`} />
                    )}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Description */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              <AlignLeft className="size-3.5" />
              Opis
            </label>
            {savingDesc && (
              <span className="text-[11px] text-slate-400">Zapisywanie...</span>
            )}
          </div>
          <textarea
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => void handleSaveDescription()}
            placeholder="Dodaj szczegóły zadania, kryteria akceptacji lub notatki techniczne..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/40 focus:bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#4dbdc6] focus:ring-2 focus:ring-[#4dbdc6]/15 resize-y transition"
          />
        </div>

        {/* Footer metadata */}
        <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
          <span>
            Utworzono:{" "}
            {new Date(task.createdAt).toLocaleDateString("pl-PL", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </span>
        </div>
      </div>
    </aside>
  );
}
