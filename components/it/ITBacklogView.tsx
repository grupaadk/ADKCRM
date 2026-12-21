"use client";

import { useMemo, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import {
  Search,
  Plus,
  Archive,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { ITSprintSection } from "./ITSprintSection";
import { ITBacklogTaskRowOverlay } from "./ITBacklogTaskRow";
import { ITTaskDetailPanel } from "./ITTaskDetailPanel";
import { ManageStatusesModal } from "./ITSprintModals";

const BACKLOG_CONTAINER_ID = "container:backlog";

function sprintContainerId(sprintId: Id<"itKanbanSprints">): string {
  return `container:${sprintId}`;
}

function parseContainerSprintId(containerId: string): Id<"itKanbanSprints"> | null {
  if (containerId === BACKLOG_CONTAINER_ID) return null;
  if (containerId.startsWith("container:")) {
    return containerId.slice("container:".length) as Id<"itKanbanSprints">;
  }
  return null;
}

export function ITBacklogView() {
  const columnsQuery = useQuery(api.itKanban.getColumns);
  const tasksQuery = useQuery(api.itKanban.getTasks);
  const sprintsQuery = useQuery(api.itKanban.getSprints);

  const columns = useMemo(() => columnsQuery ?? [], [columnsQuery]);
  const tasks = useMemo(() => tasksQuery ?? [], [tasksQuery]);
  const sprints = useMemo(() => sprintsQuery ?? [], [sprintsQuery]);

  const createColumn = useMutation(api.itKanban.createColumn);
  const updateColumn = useMutation(api.itKanban.updateColumn);
  const deleteColumn = useMutation(api.itKanban.deleteColumn);
  const createDefaultColumns = useMutation(api.itKanban.createDefaultColumns);

  const createTask = useMutation(api.itKanban.createTask);
  const updateTask = useMutation(api.itKanban.updateTask);
  const deleteTask = useMutation(api.itKanban.deleteTask);
  const moveTaskToSprint = useMutation(api.itKanban.moveTaskToSprint);

  const createNextWeek = useMutation(api.itKanban.createNextWeek);
  const setWeekArchived = useMutation(api.itKanban.setWeekArchived);
  const deleteSprint = useMutation(api.itKanban.deleteSprint);

  // Filters & view state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [showArchive, setShowArchive] = useState(false);

  // Selection & DnD
  const [selectedTaskId, setSelectedTaskId] = useState<Id<"itKanbanTasks"> | null>(null);
  const [activeDragTaskId, setActiveDragTaskId] = useState<Id<"itKanbanTasks"> | null>(null);

  // Modals & action state
  const [manageStatusesOpen, setManageStatusesOpen] = useState(false);
  const [addingWeek, setAddingWeek] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  // Weeks (non-completed buckets sorted chronologically)
  const weeks = useMemo(
    () =>
      sprints
        .filter((s) => s.status !== "completed")
        .sort(
          (a, b) =>
            (a.startDate ?? a._creationTime) - (b.startDate ?? b._creationTime),
        ),
    [sprints],
  );

  const archivedWeeks = useMemo(
    () =>
      sprints
        .filter((s) => s.status === "completed")
        .sort(
          (a, b) =>
            (b.endDate ?? b.startDate ?? b._creationTime) -
            (a.endDate ?? a.startDate ?? a._creationTime),
        ),
    [sprints],
  );

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter !== "all" && t.columnId !== statusFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (q) {
        const matchTitle = t.title.toLowerCase().includes(q);
        const matchDesc = (t.description ?? "").toLowerCase().includes(q);
        if (!matchTitle && !matchDesc) return false;
      }
      return true;
    });
  }, [tasks, searchQuery, statusFilter, priorityFilter]);

  const getTasksForSprint = (sprintId: Id<"itKanbanSprints"> | undefined) =>
    filteredTasks
      .filter((t) => t.sprintId === sprintId)
      .sort((a, b) => a.position - b.position);

  const backlogTasks = useMemo(
    () =>
      filteredTasks
        .filter((t) => t.sprintId === undefined)
        .sort((a, b) => a.position - b.position),
    [filteredTasks],
  );

  const taskCountsByColumn = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of tasks) {
      counts[t.columnId] = (counts[t.columnId] ?? 0) + 1;
    }
    return counts;
  }, [tasks]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t._id === selectedTaskId) ?? null,
    [tasks, selectedTaskId],
  );

  const activeDragTask = useMemo(
    () => tasks.find((t) => t._id === activeDragTaskId) ?? null,
    [tasks, activeDragTaskId],
  );

  const defaultColumnId = columns.length > 0 ? columns[0]._id : undefined;

  const hasActiveFilters =
    searchQuery.trim().length > 0 || statusFilter !== "all" || priorityFilter !== "all";

  // Handlers
  const handleQuickCreateTask = async (
    title: string,
    sprintId?: Id<"itKanbanSprints">,
  ) => {
    let colId = defaultColumnId;
    if (!colId) {
      const createdIds = await createDefaultColumns({});
      colId = createdIds[0];
    }
    if (!colId) return;
    await createTask({
      columnId: colId,
      sprintId,
      title,
      priority: "normal",
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragTaskId(event.active.id as Id<"itKanbanTasks">);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveDragTaskId(null);
    const { active, over } = event;
    if (!over) return;

    const draggedId = active.id as Id<"itKanbanTasks">;
    const draggedTask = tasks.find((t) => t._id === draggedId);
    if (!draggedTask) return;

    const overData = over.data.current as
      | { type: "container"; containerId: string }
      | { type: "task"; task: Doc<"itKanbanTasks">; containerId: string }
      | undefined;

    if (!overData) return;

    const targetContainerId = overData.containerId;
    const targetSprintId = parseContainerSprintId(targetContainerId);
    const currentSprintId = draggedTask.sprintId ?? null;

    // Build full target container list (from unfiltered tasks so positions stay consistent)
    const targetList = tasks
      .filter((t) => (t.sprintId ?? null) === targetSprintId && t._id !== draggedId)
      .sort((a, b) => a.position - b.position);

    let insertIndex = targetList.length;
    if (overData.type === "task" && over.id !== draggedId) {
      const overIdx = targetList.findIndex((t) => t._id === over.id);
      if (overIdx !== -1) {
        insertIndex = overIdx;
      }
    }

    // If dropped in same container on itself, no-op
    if (currentSprintId === targetSprintId && over.id === draggedId) {
      return;
    }

    const nextList = [
      ...targetList.slice(0, insertIndex),
      draggedTask,
      ...targetList.slice(insertIndex),
    ];

    const otherUpdates: { id: Id<"itKanbanTasks">; position: number }[] = [];
    nextList.forEach((t, idx) => {
      if (t._id !== draggedId && t.position !== idx) {
        otherUpdates.push({ id: t._id, position: idx });
      }
    });

    await moveTaskToSprint({
      id: draggedId,
      sprintId: targetSprintId,
      position: insertIndex,
      otherUpdates: otherUpdates.length > 0 ? otherUpdates : undefined,
    });
  };

  const handleAddNextWeek = async () => {
    if (addingWeek) return;
    setAddingWeek(true);
    try {
      const now = new Date();
      const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      await createNextWeek({ localDate });
    } finally {
      setAddingWeek(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          {/* Search */}
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="size-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Szukaj w backlogu i tygodniach..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-[#4dbdc6] transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-[#4dbdc6] cursor-pointer"
          >
            <option value="all">Wszystkie statusy</option>
            {columns.map((col) => (
              <option key={col._id} value={col._id}>
                {col.title}
              </option>
            ))}
          </select>

          {/* Priority Filter */}
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-[#4dbdc6] cursor-pointer"
          >
            <option value="all">Wszystkie priorytety</option>
            <option value="high">Wysoki</option>
            <option value="normal">Normalny</option>
            <option value="low">Niski</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setStatusFilter("all");
                setPriorityFilter("all");
              }}
              className="text-xs font-semibold text-[#3caeb7] hover:underline px-1"
            >
              Wyczyść filtry
            </button>
          )}
        </div>

        {/* Right Toolbar Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setManageStatusesOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 hover:bg-slate-100 transition"
          >
            <SlidersHorizontal className="size-3.5" />
            Statusy
          </button>

          <button
            type="button"
            onClick={() => setShowArchive((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
              showArchive
                ? "bg-slate-900 text-white border-slate-900"
                : "text-slate-600 bg-slate-50 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <Archive className="size-3.5" />
            Archiwum ({archivedWeeks.length})
          </button>

          <button
            type="button"
            onClick={() => void handleAddNextWeek()}
            disabled={addingWeek}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#4dbdc6] text-white hover:bg-[#3caeb7] shadow-2xs transition disabled:opacity-50"
          >
            <Plus className="size-3.5" />
            Dodaj kolejny tydzień
          </button>
        </div>
      </div>

      {/* Empty columns helper */}
      {columnsQuery !== undefined && columns.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-medium text-amber-800">
            Nie zdefiniowano jeszcze żadnych statusów zadań. Utwórz domyślne statusy (Do zrobienia, W trakcie, Gotowe), aby zacząć.
          </p>
          <button
            type="button"
            onClick={() => void createDefaultColumns({})}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition"
          >
            <Sparkles className="size-3.5" />
            Utwórz domyślne statusy
          </button>
        </div>
      )}

      {/* Main Split View: Sprints + Backlog on left, Task Detail on right */}
      <div className="flex flex-col xl:flex-row items-start gap-4">
        <div className="flex-1 min-w-0 w-full space-y-4">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={(e) => void handleDragEnd(e)}
          >
            {/* Weeks */}
            {weeks.map((week) => (
              <ITSprintSection
                key={week._id}
                containerId={sprintContainerId(week._id)}
                title={week.name}
                variant="week"
                sprint={week}
                tasks={getTasksForSprint(week._id)}
                columns={columns}
                allSprints={sprints}
                selectedTaskId={selectedTaskId}
                defaultExpanded
                onSelectTask={setSelectedTaskId}
                onCreateTask={(title) => handleQuickCreateTask(title, week._id)}
                onUpdateTask={async (id, updates) => {
                  await updateTask({ id, ...updates });
                }}
                onDeleteTask={async (id) => {
                  if (selectedTaskId === id) setSelectedTaskId(null);
                  await deleteTask({ id });
                }}
                onArchiveWeek={() => {
                  void setWeekArchived({ id: week._id, archived: true });
                }}
                onDeleteSprint={async () => {
                  if (confirm("Usunąć ten tydzień? Zadania wrócą do Backlogu.")) {
                    await deleteSprint({ id: week._id });
                  }
                }}
              />
            ))}

            {/* Backlog */}
            <ITSprintSection
              containerId={BACKLOG_CONTAINER_ID}
              title="Backlog"
              variant="backlog"
              tasks={backlogTasks}
              columns={columns}
              allSprints={sprints}
              selectedTaskId={selectedTaskId}
              defaultExpanded
              onSelectTask={setSelectedTaskId}
              onCreateTask={(title) => handleQuickCreateTask(title, undefined)}
              onUpdateTask={async (id, updates) => {
                await updateTask({ id, ...updates });
              }}
              onDeleteTask={async (id) => {
                if (selectedTaskId === id) setSelectedTaskId(null);
                await deleteTask({ id });
              }}
              onCreateSprintFromBacklog={() => void handleAddNextWeek()}
            />

            <DragOverlay dropAnimation={null}>
              {activeDragTask ? (
                <ITBacklogTaskRowOverlay
                  task={activeDragTask}
                  column={columns.find((c) => c._id === activeDragTask.columnId)}
                />
              ) : null}
            </DragOverlay>
          </DndContext>

          {/* Archived Weeks */}
          {showArchive && (
            <div className="pt-2 space-y-3">
              <div className="flex items-center justify-between px-1">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Archiwum tygodni ({archivedWeeks.length})
                </h4>
              </div>
              {archivedWeeks.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 py-8 text-center text-xs text-slate-400">
                  Brak zarchiwizowanych tygodni.
                </div>
              ) : (
                archivedWeeks.map((week) => (
                  <ITSprintSection
                    key={week._id}
                    containerId={sprintContainerId(week._id)}
                    title={week.name}
                    variant="completed"
                    sprint={week}
                    tasks={getTasksForSprint(week._id)}
                    columns={columns}
                    allSprints={sprints}
                    selectedTaskId={selectedTaskId}
                    defaultExpanded={false}
                    onSelectTask={setSelectedTaskId}
                    onUpdateTask={async (id, updates) => {
                      await updateTask({ id, ...updates });
                    }}
                    onDeleteTask={async (id) => {
                      if (selectedTaskId === id) setSelectedTaskId(null);
                      await deleteTask({ id });
                    }}
                    onRestoreWeek={() => {
                      void setWeekArchived({ id: week._id, archived: false });
                    }}
                    onDeleteSprint={async () => {
                      if (confirm("Usunąć ten tydzień? Zadania wrócą do Backlogu.")) {
                        await deleteSprint({ id: week._id });
                      }
                    }}
                  />
                ))
              )}
            </div>
          )}
        </div>

        {/* Right-hand Task Detail Inspector */}
        {selectedTask && (
          <ITTaskDetailPanel
            key={selectedTask._id}
            task={selectedTask}
            columns={columns}
            sprints={sprints}
            onClose={() => setSelectedTaskId(null)}
            onUpdate={async (updates) => {
              await updateTask({ id: selectedTask._id, ...updates });
            }}
            onDelete={async () => {
              const idToDelete = selectedTask._id;
              setSelectedTaskId(null);
              await deleteTask({ id: idToDelete });
            }}
          />
        )}
      </div>

      {/* Modals */}
      {manageStatusesOpen && (
        <ManageStatusesModal
          columns={columns}
          taskCountsByColumn={taskCountsByColumn}
          onClose={() => setManageStatusesOpen(false)}
          onCreateColumn={async (title, color) => {
            await createColumn({ title, color });
          }}
          onUpdateColumn={async (id, title, color) => {
            await updateColumn({ id, title, color });
          }}
          onDeleteColumn={async (id) => {
            await deleteColumn({ id });
          }}
          onCreateDefaults={async () => {
            await createDefaultColumns({});
          }}
        />
      )}
    </div>
  );
}
