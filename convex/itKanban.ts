import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { requireUser } from "./lib/auth";

export const getColumns = query({
  args: {},
  handler: async (ctx) => {
    const columns = await ctx.db.query("itKanbanColumns").withIndex("by_order").collect();
    return columns;
  },
});

export const getTasks = query({
  args: {},
  handler: async (ctx) => {
    const tasks = await ctx.db.query("itKanbanTasks").collect();
    return tasks;
  },
});

export const createColumn = mutation({
  args: {
    title: v.string(),
    color: v.string(),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const existing = await ctx.db.query("itKanbanColumns").withIndex("by_order").collect();
    const order = existing.length > 0 ? Math.max(...existing.map((c) => c.order)) + 1 : 0;

    await ctx.db.insert("itKanbanColumns", {
      title: args.title,
      color: args.color,
      order,
    });
  },
});

export const updateColumn = mutation({
  args: {
    id: v.id("itKanbanColumns"),
    title: v.optional(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const { id, ...updates } = args;
    const filtered: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(updates)) {
      if (val !== undefined) filtered[key] = val;
    }
    await ctx.db.patch(id, filtered);
  },
});

export const deleteColumn = mutation({
  args: {
    id: v.id("itKanbanColumns"),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const tasks = await ctx.db.query("itKanbanTasks").withIndex("by_column", (q) => q.eq("columnId", args.id)).collect();
    if (tasks.length > 0) {
      throw new Error("Nie można usunąć kolumny, w której są zadania.");
    }
    await ctx.db.delete(args.id);
  },
});

export const reorderColumns = mutation({
  args: {
    updates: v.array(v.object({ id: v.id("itKanbanColumns"), order: v.number() })),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    for (const update of args.updates) {
      await ctx.db.patch(update.id, { order: update.order });
    }
  },
});

export const createDefaultColumns = mutation({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    const existing = await ctx.db
      .query("itKanbanColumns")
      .withIndex("by_order")
      .collect();
    if (existing.length > 0) {
      return existing.map((c) => c._id);
    }

    const defaults = [
      { title: "Do zrobienia", color: "#94a3b8", order: 0 },
      { title: "W trakcie", color: "#3b82f6", order: 1 },
      { title: "Gotowe", color: "#22c55e", order: 2 },
    ];
    const ids = [];
    for (const col of defaults) {
      const id = await ctx.db.insert("itKanbanColumns", col);
      ids.push(id);
    }
    return ids;
  },
});

export const createTask = mutation({
  args: {
    columnId: v.id("itKanbanColumns"),
    sprintId: v.optional(v.id("itKanbanSprints")),
    title: v.string(),
    description: v.optional(v.string()),
    priority: v.union(v.literal("low"), v.literal("normal"), v.literal("high")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    
    const existing = await ctx.db.query("itKanbanTasks").withIndex("by_column", (q) => q.eq("columnId", args.columnId)).collect();
    const position = existing.length > 0 ? Math.max(...existing.map((t) => t.position)) + 1 : 0;

    return await ctx.db.insert("itKanbanTasks", {
      columnId: args.columnId,
      sprintId: args.sprintId,
      title: args.title,
      description: args.description,
      priority: args.priority,
      position,
      createdBy: user._id,
      createdAt: Date.now(),
    });
  },
});

export const updateTask = mutation({
  args: {
    id: v.id("itKanbanTasks"),
    columnId: v.optional(v.id("itKanbanColumns")),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    priority: v.optional(v.union(v.literal("low"), v.literal("normal"), v.literal("high"))),
    sprintId: v.optional(v.union(v.id("itKanbanSprints"), v.null())),
    isCompleted: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const { id, sprintId, ...updates } = args;
    const filtered: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(updates)) {
      if (val !== undefined) filtered[key] = val;
    }
    if (sprintId !== undefined) {
      filtered.sprintId = sprintId === null ? undefined : sprintId;
    }
    await ctx.db.patch(id, filtered);
  },
});

export const deleteTask = mutation({
  args: { id: v.id("itKanbanTasks") },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    await ctx.db.delete(args.id);
  },
});

export const moveTask = mutation({
  args: {
    id: v.id("itKanbanTasks"),
    columnId: v.id("itKanbanColumns"),
    position: v.number(),
    otherUpdates: v.optional(v.array(v.object({ id: v.id("itKanbanTasks"), position: v.number() }))),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    await ctx.db.patch(args.id, { columnId: args.columnId, position: args.position });
    
    if (args.otherUpdates) {
      for (const update of args.otherUpdates) {
        await ctx.db.patch(update.id, { position: update.position });
      }
    }
  },
});

export const moveTaskToSprint = mutation({
  args: {
    id: v.id("itKanbanTasks"),
    sprintId: v.union(v.id("itKanbanSprints"), v.null()),
    position: v.number(),
    otherUpdates: v.optional(
      v.array(v.object({ id: v.id("itKanbanTasks"), position: v.number() })),
    ),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    await ctx.db.patch(args.id, {
      sprintId: args.sprintId === null ? undefined : args.sprintId,
      position: args.position,
    });

    if (args.otherUpdates) {
      for (const update of args.otherUpdates) {
        await ctx.db.patch(update.id, { position: update.position });
      }
    }
  },
});

// --- SPRINTS / WEEKS ---

const DAY_MS = 24 * 60 * 60 * 1000;

function getMondayUtcNoon(ms: number): number {
  const d = new Date(ms);
  const day = d.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() + diffToMonday,
    12,
    0,
    0,
  );
}

function getIsoWeekNumber(utcNoonMs: number): number {
  const d = new Date(utcNoonMs);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil(((target.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
}

function parseLocalDateToUtcNoon(localDate?: string): number {
  if (localDate && /^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
    const [y, m, d] = localDate.split("-").map(Number);
    return Date.UTC(y, m - 1, d, 12, 0, 0);
  }
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12, 0, 0);
}

export const createNextWeek = mutation({
  args: {
    localDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const existing = await ctx.db.query("itKanbanSprints").collect();
    const withDates = existing.filter(
      (s) => s.endDate !== undefined || s.startDate !== undefined,
    );

    const todayNoon = parseLocalDateToUtcNoon(args.localDate);
    const currentWeekMonday = getMondayUtcNoon(todayNoon);

    let weekStart: number;
    if (withDates.length > 0) {
      const latestMs = Math.max(
        ...withDates.map((s) => s.endDate ?? s.startDate!),
      );
      weekStart = Math.max(
        getMondayUtcNoon(latestMs) + 7 * DAY_MS,
        currentWeekMonday,
      );
    } else {
      weekStart = currentWeekMonday;
    }

    const weekEnd = weekStart + 6 * DAY_MS;
    const weekNumber = getIsoWeekNumber(weekStart);

    return await ctx.db.insert("itKanbanSprints", {
      name: `Tydzień ${weekNumber}`,
      startDate: weekStart,
      endDate: weekEnd,
      status: "planned",
    });
  },
});

export const setWeekArchived = mutation({
  args: {
    id: v.id("itKanbanSprints"),
    archived: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    await ctx.db.patch(args.id, {
      status: args.archived ? "completed" : "planned",
    });
  },
});

export const getSprints = query({
  args: {},
  handler: async (ctx) => {
    const sprints = await ctx.db.query("itKanbanSprints").collect();
    return sprints;
  },
});

export const createSprint = mutation({
  args: {
    name: v.string(),
    goal: v.optional(v.string()),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    return await ctx.db.insert("itKanbanSprints", {
      name: args.name,
      goal: args.goal,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "planned",
    });
  },
});

export const updateSprint = mutation({
  args: {
    id: v.id("itKanbanSprints"),
    name: v.optional(v.string()),
    goal: v.optional(v.union(v.string(), v.null())),
    startDate: v.optional(v.union(v.number(), v.null())),
    endDate: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const { id, goal, startDate, endDate, name } = args;
    const patch: Record<string, unknown> = {};
    if (name !== undefined) patch.name = name;
    if (goal !== undefined) patch.goal = goal === null ? undefined : goal;
    if (startDate !== undefined) patch.startDate = startDate === null ? undefined : startDate;
    if (endDate !== undefined) patch.endDate = endDate === null ? undefined : endDate;
    await ctx.db.patch(id, patch);
  },
});

export const updateSprintStatus = mutation({
  args: {
    id: v.id("itKanbanSprints"),
    status: v.union(v.literal("planned"), v.literal("active"), v.literal("completed")),
    name: v.optional(v.string()),
    goal: v.optional(v.union(v.string(), v.null())),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    moveIncompleteToSprintId: v.optional(v.union(v.id("itKanbanSprints"), v.null())),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);

    if (args.status === "active") {
      const activeSprints = await ctx.db
        .query("itKanbanSprints")
        .withIndex("by_status", (q) => q.eq("status", "active"))
        .collect();
      for (const sprint of activeSprints) {
        if (sprint._id !== args.id) {
          await ctx.db.patch(sprint._id, { status: "completed", endDate: Date.now() });
        }
      }
      const patch: Record<string, unknown> = {
        status: args.status,
        startDate: args.startDate ?? Date.now(),
        endDate: args.endDate,
      };
      if (args.name !== undefined) patch.name = args.name;
      if (args.goal !== undefined) patch.goal = args.goal === null ? undefined : args.goal;
      await ctx.db.patch(args.id, patch);
    } else if (args.status === "completed") {
      // Roll-over uncompleted tasks to the backlog or a chosen planned sprint
      const targetSprintId =
        args.moveIncompleteToSprintId === null || args.moveIncompleteToSprintId === undefined
          ? undefined
          : args.moveIncompleteToSprintId;
      const sprintTasks = await ctx.db
        .query("itKanbanTasks")
        .withIndex("by_sprint", (q) => q.eq("sprintId", args.id))
        .collect();
      for (const task of sprintTasks) {
        if (!task.isCompleted) {
          await ctx.db.patch(task._id, { sprintId: targetSprintId });
        }
      }
      await ctx.db.patch(args.id, { status: args.status, endDate: Date.now() });
    } else {
      await ctx.db.patch(args.id, { status: args.status });
    }
  },
});

export const deleteSprint = mutation({
  args: {
    id: v.id("itKanbanSprints"),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    // Usuwamy przypisanie do tego sprintu ze wszystkich zadań
    const tasks = await ctx.db.query("itKanbanTasks").withIndex("by_sprint", (q) => q.eq("sprintId", args.id)).collect();
    for (const task of tasks) {
      await ctx.db.patch(task._id, { sprintId: undefined });
    }
    await ctx.db.delete(args.id);
  },
});
