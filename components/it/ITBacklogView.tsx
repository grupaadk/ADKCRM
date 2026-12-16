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
  History,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { ITSprintSection } from "./ITSprintSection";
import { ITBacklogTaskRowOverlay } from "./ITBacklogTaskRow";
import { ITTaskDetailPanel } from "./ITTaskDetailPanel";
import {
  CreateEditSprintModal,
  StartSprintModal,
  CompleteSprintModal,
  ManageStatusesModal,
} from "./ITSprintModals";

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

  const createSprint = useMutation(api.itKanban.createSprint);
  const updateSprint = useMutation(api.itKanban.updateSprint);
  const updateSprintStatus = useMutation(api.itKanban.updateSprintStatus);
  const deleteSprint = useMutation(api.itKanban.deleteSprint);

  // Filters & view state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [showHistory, setShowHistory] = useState(false);

  // Selection & DnD
  const [selectedTaskId, setSelectedTaskId] = useState<Id<"itKanbanTasks"> | null>(null);
  const [activeDragTaskId, setActiveDragTaskId] = useState<Id<"itKanbanTasks"> | null>(null);

  // Modals
  const [createSprintOpen, setCreateSprintOpen] = useState(false);
  const [editingSprint, setEditingSprint] = useState<Doc<"itKanbanSprints"> | null>(null);
  const [startingSprint, setStartingSprint] = useState<Doc<"itKanbanSprints"> | null>(null);
  const [completingSprint, setCompletingSprint] = useState<Doc<"itKanbanSprints"> | null>(null);
  const [manageStatusesOpen, setManageStatusesOpen] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  // Sprint buckets
  const activeSprints = useMemo(
    () => sprints.filter((s) => s.status === "active"),
    [sprints],
  );
  const plannedSprints = useMemo(
    () =>
      sprints
        .filter((s) => s.status === "planned")
        .sort((a, b) => a._creationTime - b._creationTime),
    [sprints],
  );
  const completedSprints = useMemo(
    () =>
      sprints
        .filter((s) => s.status === "completed")
        .sort((a, b) => (b.endDate ?? b._creationTime) - (a.endDate ?? a._creationTime)),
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

  const nextDefaultSprintName = `Sprint ${sprints.length + 1}`;

  return (
    <div className="space-y-4">
      {/* Top Toolbar (Jira Backlog style) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          {/* Search */}
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="size-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Szukaj w backlogu i sprintach..."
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
            onClick={() => setShowHistory((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
              showHistory
                ? "bg-slate-900 text-white border-slate-900"
                : "text-slate-600 bg-slate-50 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <History className="size-3.5" />
            Historia ({completedSprints.length})
          </button>

          <button
            type="button"
            onClick={() => setCreateSprintOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#4dbdc6] text-white hover:bg-[#3caeb7] shadow-2xs transition"
          >
            <Plus className="size-3.5" />
            Utwórz sprint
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
            {/* Active Sprints */}
            {activeSprints.map((sprint) => (
              <ITSprintSection
                key={sprint._id}
                containerId={sprintContainerId(sprint._id)}
                title={sprint.name}
                variant="active"
                sprint={sprint}
                tasks={getTasksForSprint(sprint._id)}
                columns={columns}
                allSprints={sprints}
                selectedTaskId={selectedTaskId}
                defaultExpanded
                onSelectTask={setSelectedTaskId}
                onCreateTask={(title) => handleQuickCreateTask(title, sprint._id)}
                onUpdateTask={async (id, updates) => {
                  await updateTask({ id, ...updates });
                }}
                onDeleteTask={async (id) => {
                  if (selectedTaskId === id) setSelectedTaskId(null);
                  await deleteTask({ id });
                }}
                onCompleteSprint={() => setCompletingSprint(sprint)}
                onEditSprint={() => setEditingSprint(sprint)}
                onDeleteSprint={async () => {
                  if (confirm("Usunąć ten sprint? Zadania wrócą do Backlogu.")) {
                    await deleteSprint({ id: sprint._id });
                  }
                }}
              />
            ))}

            {/* Planned Sprints */}
            {plannedSprints.map((sprint) => (
              <ITSprintSection
                key={sprint._id}
                containerId={sprintContainerId(sprint._id)}
                title={sprint.name}
                variant="planned"
                sprint={sprint}
                tasks={getTasksForSprint(sprint._id)}
                columns={columns}
                allSprints={sprints}
                selectedTaskId={selectedTaskId}
                defaultExpanded
                onSelectTask={setSelectedTaskId}
                onCreateTask={(title) => handleQuickCreateTask(title, sprint._id)}
                onUpdateTask={async (id, updates) => {
                  await updateTask({ id, ...updates });
                }}
                onDeleteTask={async (id) => {
                  if (selectedTaskId === id) setSelectedTaskId(null);
                  await deleteTask({ id });
                }}
                onStartSprint={() => setStartingSprint(sprint)}
                onEditSprint={() => setEditingSprint(sprint)}
                onDeleteSprint={async () => {
                  if (confirm("Usunąć ten sprint? Zadania wrócą do Backlogu.")) {
                    await deleteSprint({ id: sprint._id });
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
              onCreateSprintFromBacklog={() => setCreateSprintOpen(true)}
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

          {/* Completed Sprints (History) */}
          {showHistory && (
            <div className="pt-2 space-y-3">
              <div className="flex items-center justify-between px-1">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Zakończone sprinty ({completedSprints.length})
                </h4>
              </div>
              {completedSprints.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 py-8 text-center text-xs text-slate-400">
                  Brak zakończonych sprintów.
                </div>
              ) : (
                completedSprints.map((sprint) => (
                  <ITSprintSection
                    key={sprint._id}
                    containerId={sprintContainerId(sprint._id)}
                    title={sprint.name}
                    variant="completed"
                    sprint={sprint}
                    tasks={getTasksForSprint(sprint._id)}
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
      {createSprintOpen && (
        <CreateEditSprintModal
          mode="create"
          defaultName={nextDefaultSprintName}
          onClose={() => setCreateSprintOpen(false)}
          onSubmit={async (data) => {
            await createSprint(data);
          }}
        />
      )}

      {editingSprint && (
        <CreateEditSprintModal
          mode="edit"
          sprint={editingSprint}
          onClose={() => setEditingSprint(null)}
          onSubmit={async (data) => {
            await updateSprint({
              id: editingSprint._id,
              name: data.name,
              goal: data.goal ?? null,
              startDate: data.startDate ?? null,
              endDate: data.endDate ?? null,
            });
          }}
        />
      )}

      {startingSprint && (
        <StartSprintModal
          sprint={startingSprint}
          taskCount={tasks.filter((t) => t.sprintId === startingSprint._id).length}
          hasActiveSprint={activeSprints.length > 0}
          onClose={() => setStartingSprint(null)}
          onConfirm={async (data) => {
            await updateSprintStatus({
              id: startingSprint._id,
              status: "active",
              name: data.name,
              goal: data.goal ?? null,
              startDate: data.startDate,
              endDate: data.endDate,
            });
          }}
        />
      )}

      {completingSprint && (
        <CompleteSprintModal
          sprint={completingSprint}
          completedCount={
            tasks.filter((t) => t.sprintId === completingSprint._id && t.isCompleted).length
          }
          incompleteCount={
            tasks.filter((t) => t.sprintId === completingSprint._id && !t.isCompleted).length
          }
          plannedSprints={plannedSprints}
          onClose={() => setCompletingSprint(null)}
          onConfirm={async (moveIncompleteToSprintId) => {
            await updateSprintStatus({
              id: completingSprint._id,
              status: "completed",
              moveIncompleteToSprintId,
            });
          }}
        />
      )}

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
