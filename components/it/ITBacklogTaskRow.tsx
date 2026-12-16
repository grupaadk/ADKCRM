"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import {
  GripVertical,
  CheckCircle2,
  ArrowUp,
  Minus,
  ArrowDown,
  ChevronDown,
  MoreHorizontal,
  Trash2,
  CornerRightUp,
  CornerRightDown,
} from "lucide-react";

type ITBacklogTaskRowProps = Readonly<{
  task: Doc<"itKanbanTasks">;
  containerId: string;
  columns: Doc<"itKanbanColumns">[];
  sprints: Doc<"itKanbanSprints">[];
  isSelected: boolean;
  readOnly?: boolean;
  onSelect: () => void;
  onUpdate: (updates: {
    title?: string;
    columnId?: Id<"itKanbanColumns">;
    sprintId?: Id<"itKanbanSprints"> | null;
    isCompleted?: boolean;
  }) => Promise<void>;
  onDelete: () => Promise<void>;
}>;

function PriorityBadge({ priority }: Readonly<{ priority: "low" | "normal" | "high" }>) {
  if (priority === "high") {
    return (
      <span
        className="inline-flex items-center justify-center size-6 rounded-md bg-red-50 text-red-600"
        title="Priorytet: Wysoki"
      >
        <ArrowUp className="size-3.5" />
      </span>
    );
  }
  if (priority === "low") {
    return (
      <span
        className="inline-flex items-center justify-center size-6 rounded-md bg-sky-50 text-sky-600"
        title="Priorytet: Niski"
      >
        <ArrowDown className="size-3.5" />
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center justify-center size-6 rounded-md bg-amber-50/70 text-amber-600"
      title="Priorytet: Normalny"
    >
      <Minus className="size-3.5" />
    </span>
  );
}

export function ITBacklogTaskRow({
  task,
  containerId,
  columns,
  sprints,
  isSelected,
  readOnly = false,
  onSelect,
  onUpdate,
  onDelete,
}: ITBacklogTaskRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task._id,
    disabled: readOnly,
    data: {
      type: "task",
      task,
      containerId,
    },
  });

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(task.title);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);

  const currentCol = columns.find((c) => c._id === task.columnId);
  const assignableSprints = sprints.filter(
    (s) => s.status !== "completed" && s._id !== task.sprintId,
  );

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const handleSaveInlineTitle = async () => {
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== task.title) {
      await onUpdate({ title: trimmed });
    }
    setIsEditingTitle(false);
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={`group relative flex items-center gap-2 px-2.5 py-2 border-b last:border-b-0 border-slate-100 text-sm transition-colors cursor-pointer select-none ${
        isDragging
          ? "opacity-35 bg-teal-50/50"
          : isSelected
            ? "bg-teal-50/60 ring-1 ring-inset ring-[#4dbdc6]/40"
            : "bg-white hover:bg-slate-50/90"
      }`}
    >
      {/* Drag Handle */}
      {!readOnly ? (
        <button
          type="button"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          className="p-0.5 -ml-0.5 text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing flex-shrink-0"
          title="Przeciągnij, aby zmienić kolejność lub przenieść do sprintu"
        >
          <GripVertical className="size-4" />
        </button>
      ) : (
        <span className="w-4 flex-shrink-0" />
      )}

      {/* Completion toggle */}
      <button
        type="button"
        disabled={readOnly}
        onClick={(e) => {
          e.stopPropagation();
          void onUpdate({ isCompleted: !task.isCompleted });
        }}
        className={`flex-shrink-0 transition-colors ${
          task.isCompleted
            ? "text-emerald-500"
            : "text-slate-300 hover:text-slate-500"
        } ${readOnly ? "cursor-default" : ""}`}
        title={task.isCompleted ? "Oznacz jako otwarte" : "Oznacz jako ukończone"}
      >
        <CheckCircle2 className="size-4" />
      </button>

      {/* Title */}
      <div className="flex-1 min-w-0">
        {isEditingTitle && !readOnly ? (
          <input
            autoFocus
            value={draftTitle}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={() => void handleSaveInlineTitle()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSaveInlineTitle();
              }
              if (e.key === "Escape") {
                setDraftTitle(task.title);
                setIsEditingTitle(false);
              }
            }}
            className="w-full text-sm font-medium text-slate-900 bg-white border border-[#4dbdc6] rounded px-1.5 py-0.5 outline-none"
          />
        ) : (
          <span
            onDoubleClick={(e) => {
              if (readOnly) return;
              e.stopPropagation();
              setDraftTitle(task.title);
              setIsEditingTitle(true);
            }}
            className={`block truncate font-medium ${
              task.isCompleted
                ? "text-slate-400 line-through"
                : "text-slate-800"
            }`}
            title={task.title}
          >
            {task.title}
          </span>
        )}
      </div>

      {/* Right side metadata: Status pill + Priority + Actions */}
      <div
        className="flex items-center gap-1.5 flex-shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Status Pill Dropdown */}
        {currentCol && (
          <div className="relative">
            <button
              type="button"
              disabled={readOnly}
              onClick={() => {
                setActionsMenuOpen(false);
                setStatusMenuOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide border border-slate-200/80 bg-slate-50 text-slate-700 transition ${
                readOnly ? "cursor-default opacity-80" : "hover:bg-slate-100 hover:border-slate-300"
              }`}
            >
              <span
                className="size-2 rounded-full flex-shrink-0"
                style={{ backgroundColor: currentCol.color || "#94a3b8" }}
              />
              <span className="max-w-[110px] truncate">{currentCol.title}</span>
              {!readOnly && <ChevronDown className="size-3 text-slate-400" />}
            </button>

            {statusMenuOpen && !readOnly && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setStatusMenuOpen(false)}
                />
                <div className="absolute right-0 mt-1 w-44 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-40">
                  <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100">
                    Zmień status
                  </div>
                  {columns.map((col) => (
                    <button
                      key={col._id}
                      type="button"
                      onClick={() => {
                        setStatusMenuOpen(false);
                        if (col._id !== task.columnId) {
                          void onUpdate({ columnId: col._id });
                        }
                      }}
                      className={`w-full text-left px-2.5 py-1.5 text-xs font-medium flex items-center gap-2 hover:bg-slate-50 ${
                        col._id === task.columnId
                          ? "bg-teal-50/60 text-slate-900 font-semibold"
                          : "text-slate-700"
                      }`}
                    >
                      <span
                        className="size-2.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: col.color || "#94a3b8" }}
                      />
                      <span className="truncate">{col.title}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* Priority */}
        <PriorityBadge priority={task.priority} />

        {/* Quick Actions Menu */}
        {!readOnly && (
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setStatusMenuOpen(false);
                setActionsMenuOpen((v) => !v);
              }}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 opacity-0 group-hover:opacity-100 focus:opacity-100 transition"
              title="Więcej akcji"
            >
              <MoreHorizontal className="size-4" />
            </button>

            {actionsMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setActionsMenuOpen(false)}
                />
                <div className="absolute right-0 mt-1 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-40 text-xs">
                  {task.sprintId && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        void onUpdate({ sprintId: null });
                      }}
                      className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <CornerRightDown className="size-3.5 text-slate-400" />
                      Przenieś do Backlogu
                    </button>
                  )}

                  {assignableSprints.length > 0 && (
                    <>
                      <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-t border-slate-100 mt-1 first:border-t-0 first:mt-0">
                        Przenieś do sprintu
                      </div>
                      {assignableSprints.map((s) => (
                        <button
                          key={s._id}
                          type="button"
                          onClick={() => {
                            setActionsMenuOpen(false);
                            void onUpdate({ sprintId: s._id });
                          }}
                          className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 flex items-center justify-between gap-2"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <CornerRightUp className="size-3.5 text-slate-400 flex-shrink-0" />
                            <span className="truncate">{s.name}</span>
                          </span>
                          {s.status === "active" && (
                            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-teal-50 text-[#3caeb7]">
                              Aktywny
                            </span>
                          )}
                        </button>
                      ))}
                    </>
                  )}

                  <div className="border-t border-slate-100 mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        if (confirm("Usunąć zadanie?")) {
                          void onDelete();
                        }
                      }}
                      className="w-full text-left px-3 py-1.5 text-red-600 hover:bg-red-50 flex items-center gap-2 font-medium"
                    >
                      <Trash2 className="size-3.5" />
                      Usuń zadanie
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function ITBacklogTaskRowOverlay({
  task,
  column,
}: Readonly<{
  task: Doc<"itKanbanTasks">;
  column?: Doc<"itKanbanColumns">;
}>) {
  return (
    <div className="flex items-center gap-2 px-3 py-2 bg-white border border-[#4dbdc6] rounded-xl shadow-lg text-sm">
      <GripVertical className="size-4 text-slate-400 flex-shrink-0" />
      <CheckCircle2
        className={`size-4 flex-shrink-0 ${
          task.isCompleted ? "text-emerald-500" : "text-slate-300"
        }`}
      />
      <span className="font-medium text-slate-800 truncate flex-1">{task.title}</span>
      {column && (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold uppercase bg-slate-50 border border-slate-200 text-slate-700">
          <span
            className="size-2 rounded-full"
            style={{ backgroundColor: column.color || "#94a3b8" }}
          />
          {column.title}
        </span>
      )}
      <PriorityBadge priority={task.priority} />
    </div>
  );
}
