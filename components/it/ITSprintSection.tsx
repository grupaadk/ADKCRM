"use client";

import { useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import {
  ChevronDown,
  ChevronRight,
  Plus,
  MoreHorizontal,
  Play,
  CheckCircle2,
  Pencil,
  Trash2,
  Calendar,
} from "lucide-react";
import { ITBacklogTaskRow } from "./ITBacklogTaskRow";

function formatSprintDateRange(startDate?: number, endDate?: number): string | null {
  if (!startDate && !endDate) return null;
  const fmt = (ts: number) =>
    new Date(ts).toLocaleDateString("pl-PL", { day: "numeric", month: "short" });
  if (startDate && endDate) return `${fmt(startDate)} – ${fmt(endDate)}`;
  if (startDate) return `od ${fmt(startDate)}`;
  return `do ${fmt(endDate!)}`;
}

function pluralizeTasks(count: number): string {
  if (count === 1) return "1 zadanie";
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} zadania`;
  }
  return `${count} zadań`;
}

type ITSprintSectionProps = Readonly<{
  containerId: string;
  title: string;
  variant: "active" | "planned" | "backlog" | "completed";
  sprint?: Doc<"itKanbanSprints">;
  tasks: Doc<"itKanbanTasks">[];
  columns: Doc<"itKanbanColumns">[];
  allSprints: Doc<"itKanbanSprints">[];
  selectedTaskId: Id<"itKanbanTasks"> | null;
  defaultExpanded?: boolean;
  onSelectTask: (taskId: Id<"itKanbanTasks">) => void;
  onCreateTask?: (title: string) => Promise<void>;
  onUpdateTask: (
    taskId: Id<"itKanbanTasks">,
    updates: {
      title?: string;
      columnId?: Id<"itKanbanColumns">;
      sprintId?: Id<"itKanbanSprints"> | null;
      isCompleted?: boolean;
    },
  ) => Promise<void>;
  onDeleteTask: (taskId: Id<"itKanbanTasks">) => Promise<void>;
  onStartSprint?: () => void;
  onCompleteSprint?: () => void;
  onEditSprint?: () => void;
  onDeleteSprint?: () => void;
  onCreateSprintFromBacklog?: () => void;
}>;

export function ITSprintSection({
  containerId,
  title,
  variant,
  sprint,
  tasks,
  columns,
  allSprints,
  selectedTaskId,
  defaultExpanded = true,
  onSelectTask,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onStartSprint,
  onCompleteSprint,
  onEditSprint,
  onDeleteSprint,
  onCreateSprintFromBacklog,
}: ITSprintSectionProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [isAddingTask, setIsAddingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const readOnly = variant === "completed";

  const { setNodeRef, isOver } = useDroppable({
    id: containerId,
    disabled: readOnly,
    data: {
      type: "container",
      containerId,
    },
  });

  const dateRange = sprint
    ? formatSprintDateRange(sprint.startDate, sprint.endDate)
    : null;

  const handleQuickCreate = async () => {
    const trimmed = newTaskTitle.trim();
    if (!trimmed || !onCreateTask) {
      setIsAddingTask(false);
      setNewTaskTitle("");
      return;
    }
    await onCreateTask(trimmed);
    setNewTaskTitle("");
  };

  // Status breakdown counts (Jira-style colored pills in sprint header)
  const columnCounts = columns
    .map((col) => ({
      col,
      count: tasks.filter((t) => t.columnId === col._id).length,
    }))
    .filter((entry) => entry.count > 0);

  const containerClasses =
    variant === "active"
      ? "bg-slate-50/90 border-teal-200/90"
      : variant === "completed"
        ? "bg-slate-50/50 border-slate-200/70"
        : "bg-slate-50/70 border-slate-200/80";

  return (
    <section
      ref={setNodeRef}
      className={`rounded-2xl border transition-colors ${containerClasses} ${
        isOver ? "ring-2 ring-[#4dbdc6] bg-teal-50/40" : ""
      }`}
    >
      {/* Accordion Header */}
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1 -ml-1 text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-md transition flex-shrink-0"
            aria-label={expanded ? "Zwiń sekcję" : "Rozwiń sekcję"}
          >
            {expanded ? (
              <ChevronDown className="size-4" />
            ) : (
              <ChevronRight className="size-4" />
            )}
          </button>

          <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h3
              onClick={() => setExpanded((v) => !v)}
              className="text-sm font-bold text-slate-900 cursor-pointer truncate"
            >
              {title}
            </h3>

            {variant === "active" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-teal-100 text-[#2b8f98]">
                <span className="size-1.5 rounded-full bg-[#4dbdc6]" />
                Aktywny
              </span>
            )}

            {variant === "planned" && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-200/80 text-slate-600">
                Planowany
              </span>
            )}

            {variant === "completed" && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-700">
                Zakończony
              </span>
            )}

            {dateRange && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Calendar className="size-3 text-slate-400" />
                {dateRange}
              </span>
            )}

            <span className="text-xs font-medium text-slate-500">
              ({pluralizeTasks(tasks.length)})
            </span>
          </div>
        </div>

        {/* Right Header Controls: Status count pills + Primary CTA + Menu */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {/* Status breakdown pills */}
          {columnCounts.length > 0 && (
            <div className="hidden sm:flex items-center gap-1">
              {columnCounts.map(({ col, count }) => (
                <span
                  key={col._id}
                  title={`${col.title}: ${count}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-white border border-slate-200/90 text-slate-700"
                >
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: col.color || "#94a3b8" }}
                  />
                  {count}
                </span>
              ))}
            </div>
          )}

          {variant === "active" && onCompleteSprint && (
            <button
              type="button"
              onClick={onCompleteSprint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-800 hover:bg-slate-100 shadow-2xs transition"
            >
              <CheckCircle2 className="size-3.5 text-emerald-600" />
              Zakończ sprint
            </button>
          )}

          {variant === "planned" && onStartSprint && (
            <button
              type="button"
              onClick={onStartSprint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-800 hover:bg-slate-100 shadow-2xs transition"
            >
              <Play className="size-3.5 text-[#4dbdc6]" />
              Rozpocznij sprint
            </button>
          )}

          {variant === "backlog" && onCreateSprintFromBacklog && (
            <button
              type="button"
              onClick={onCreateSprintFromBacklog}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 shadow-2xs transition"
            >
              <Plus className="size-3.5" />
              Utwórz sprint
            </button>
          )}

          {sprint && !readOnly && (onEditSprint || onDeleteSprint) && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition"
                title="Opcje sprintu"
              >
                <MoreHorizontal className="size-4" />
              </button>
              {menuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-1 w-40 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-40 text-xs">
                    {onEditSprint && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onEditSprint();
                        }}
                        className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                      >
                        <Pencil className="size-3.5 text-slate-400" />
                        Edytuj sprint
                      </button>
                    )}
                    {onDeleteSprint && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onDeleteSprint();
                        }}
                        className="w-full text-left px-3 py-1.5 text-red-600 hover:bg-red-50 flex items-center gap-2 font-medium"
                      >
                        <Trash2 className="size-3.5" />
                        Usuń sprint
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sprint Goal (if set) */}
      {expanded && sprint?.goal && (
        <div className="px-10 pb-2 -mt-1 text-xs text-slate-500">
          {sprint.goal}
        </div>
      )}

      {/* Body: Task List + Quick Add */}
      {expanded && (
        <div className="px-2.5 pb-2.5 space-y-2">
          <SortableContext
            items={tasks.map((t) => t._id)}
            strategy={verticalListSortingStrategy}
          >
            {tasks.length === 0 ? (
              <div
                className={`rounded-xl border border-dashed px-4 py-5 text-center text-xs transition-colors ${
                  isOver
                    ? "border-[#4dbdc6] bg-teal-50/70 text-[#2b8f98] font-medium"
                    : "border-slate-300/80 bg-white/60 text-slate-400"
                }`}
              >
                {variant === "backlog"
                  ? "Backlog jest pusty — dodaj nowe zadanie poniżej lub przeciągnij je ze sprintu."
                  : variant === "completed"
                    ? "Brak zadań w tym sprincie."
                    : "Zaplanuj sprint — przeciągnij zadania z Backlogu lub utwórz nowe poniżej."}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200/90 bg-white overflow-visible shadow-2xs">
                {tasks.map((task) => (
                  <ITBacklogTaskRow
                    key={task._id}
                    task={task}
                    containerId={containerId}
                    columns={columns}
                    sprints={allSprints}
                    isSelected={selectedTaskId === task._id}
                    readOnly={readOnly}
                    onSelect={() => onSelectTask(task._id)}
                    onUpdate={(updates) => onUpdateTask(task._id, updates)}
                    onDelete={() => onDeleteTask(task._id)}
                  />
                ))}
              </div>
            )}
          </SortableContext>

          {/* Inline quick-create footer */}
          {!readOnly && onCreateTask && (
            <div>
              {isAddingTask ? (
                <div className="flex items-center gap-2 rounded-xl border border-[#4dbdc6] bg-white px-3 py-1.5 shadow-2xs">
                  <Plus className="size-4 text-[#4dbdc6] flex-shrink-0" />
                  <input
                    autoFocus
                    type="text"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleQuickCreate();
                      }
                      if (e.key === "Escape") {
                        setNewTaskTitle("");
                        setIsAddingTask(false);
                      }
                    }}
                    onBlur={() => void handleQuickCreate()}
                    placeholder="Co trzeba zrobić? (Enter, aby dodać)"
                    className="flex-1 text-sm text-slate-900 bg-transparent outline-none"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsAddingTask(true)}
                  className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 transition"
                >
                  <Plus className="size-3.5" />
                  Utwórz zadanie
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
