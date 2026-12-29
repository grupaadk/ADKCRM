import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireUser, userIdentifier } from "./lib/auth";
import {
  CORE_SCHEDULE_STAGES,
  isCoreStageKey,
  resolveScheduleStages,
  type ScheduleStageDef,
} from "../lib/scheduleStages";

const stageKeyValidator = v.union(
  v.literal("kitting"),
  v.literal("production"),
  v.literal("installation"),
);

export const listByOrderStage = query({
  args: {
    orderId: v.id("orders"),
    stageKey: stageKeyValidator,
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const items = await ctx.db
      .query("stageChecklists")
      .withIndex("by_order_stage", (q) =>
        q.eq("orderId", args.orderId).eq("stageKey", args.stageKey),
      )
      .take(200);
    return items.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
  },
});

export const create = mutation({
  args: {
    orderId: v.id("orders"),
    stageKey: stageKeyValidator,
    title: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const title = args.title.trim();
    if (!title) {
      throw new Error("Treść punktu checklisty nie może być pusta.");
    }

    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new Error("Nie znaleziono zlecenia.");
    }

    const existing = await ctx.db
      .query("stageChecklists")
      .withIndex("by_order_stage", (q) =>
        q.eq("orderId", args.orderId).eq("stageKey", args.stageKey),
      )
      .take(200);

    const maxSort = existing.reduce((acc, item) => Math.max(acc, item.sortOrder), -1);

    return await ctx.db.insert("stageChecklists", {
      orderId: args.orderId,
      stageKey: args.stageKey,
      title,
      done: false,
      sortOrder: maxSort + 1,
      createdAt: Date.now(),
      createdBy: userIdentifier(user),
    });
  },
});

export const toggle = mutation({
  args: {
    itemId: v.id("stageChecklists"),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const item = await ctx.db.get(args.itemId);
    if (!item) {
      throw new Error("Nie znaleziono punktu checklisty.");
    }
    const nextDone = !item.done;
    await ctx.db.patch(args.itemId, {
      done: nextDone,
      completedAt: nextDone ? Date.now() : undefined,
    });
    return nextDone;
  },
});

export const remove = mutation({
  args: {
    itemId: v.id("stageChecklists"),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const item = await ctx.db.get(args.itemId);
    if (!item) {
      return;
    }
    await ctx.db.delete(args.itemId);
  },
});

// ── Słownik etapów harmonogramu i widoczność dla klienta ──

const STAGE_HEX_RE = /^#[0-9a-fA-F]{6}$/;

function slugifyStageKey(label: string): string {
  const base = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "l")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base || "etap"}-${rand}`;
}

export const listScheduleStages = query({
  args: {
    includeArchived: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<ScheduleStageDef[]> => {
    await requireUser(ctx);
    const docs = await ctx.db
      .query("scheduleStages")
      .withIndex("by_sort_order")
      .take(200);
    return resolveScheduleStages(docs, {
      includeArchived: args.includeArchived ?? false,
    });
  },
});

export const createScheduleStage = mutation({
  args: {
    label: v.string(),
    color: v.string(),
    defaultDays: v.number(),
    clientAllowed: v.boolean(),
    defaultClientVisible: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);

    const label = args.label.trim();
    if (!label) {
      throw new ConvexError("Nazwa etapu nie może być pusta.");
    }
    if (label.length > 60) {
      throw new ConvexError("Nazwa etapu może mieć maksymalnie 60 znaków.");
    }
    if (!STAGE_HEX_RE.test(args.color)) {
      throw new ConvexError(`Nieprawidłowy kolor: ${args.color}`);
    }
    const defaultDays = Math.round(args.defaultDays);
    if (!Number.isFinite(defaultDays) || defaultDays < 1 || defaultDays > 60) {
      throw new ConvexError("Domyślna liczba dni musi być w przedziale 1–60.");
    }

    const existing = await ctx.db
      .query("scheduleStages")
      .withIndex("by_sort_order")
      .take(200);
    const resolved = resolveScheduleStages(existing, { includeArchived: true });
    const maxSortOrder = resolved.reduce(
      (max, s) => (s.sortOrder > max ? s.sortOrder : max),
      1,
    );

    let key = slugifyStageKey(label);
    const usedKeys = new Set(resolved.map((s) => s.key));
    while (usedKeys.has(key)) {
      key = slugifyStageKey(label);
    }

    const now = Date.now();
    const defaultClientVisible = args.clientAllowed
      ? Boolean(args.defaultClientVisible)
      : false;

    const id = await ctx.db.insert("scheduleStages", {
      key,
      label,
      color: args.color,
      defaultDays,
      clientAllowed: args.clientAllowed,
      defaultClientVisible,
      isCore: false,
      sortOrder: maxSortOrder + 1,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });

    return { id, key };
  },
});

export const updateScheduleStage = mutation({
  args: {
    key: v.string(),
    label: v.optional(v.string()),
    color: v.optional(v.string()),
    defaultDays: v.optional(v.number()),
    clientAllowed: v.optional(v.boolean()),
    defaultClientVisible: v.optional(v.boolean()),
    sortOrder: v.optional(v.number()),
    isArchived: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);

    const existing = await ctx.db
      .query("scheduleStages")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();

    const coreDefault = CORE_SCHEDULE_STAGES.find((s) => s.key === args.key);
    if (!existing && !coreDefault) {
      throw new ConvexError("Nie znaleziono etapu harmonogramu.");
    }

    const base = existing ?? coreDefault!;
    const nextLabel =
      args.label !== undefined ? args.label.trim() : base.label;
    if (!nextLabel) {
      throw new ConvexError("Nazwa etapu nie może być pusta.");
    }
    if (nextLabel.length > 60) {
      throw new ConvexError("Nazwa etapu może mieć maksymalnie 60 znaków.");
    }

    const nextColor = args.color !== undefined ? args.color : base.color;
    if (!STAGE_HEX_RE.test(nextColor)) {
      throw new ConvexError(`Nieprawidłowy kolor: ${nextColor}`);
    }

    const nextDays =
      args.defaultDays !== undefined
        ? Math.round(args.defaultDays)
        : base.defaultDays;
    if (!Number.isFinite(nextDays) || nextDays < 1 || nextDays > 60) {
      throw new ConvexError("Domyślna liczba dni musi być w przedziale 1–60.");
    }

    const nextClientAllowed =
      args.clientAllowed !== undefined
        ? args.clientAllowed
        : base.clientAllowed;
    const rawDefaultVisible =
      args.defaultClientVisible !== undefined
        ? args.defaultClientVisible
        : base.defaultClientVisible;
    const nextDefaultVisible = nextClientAllowed ? rawDefaultVisible : false;

    const isCore = isCoreStageKey(args.key);
    const nextSortOrder =
      args.sortOrder !== undefined ? args.sortOrder : base.sortOrder;
    const nextArchived = isCore
      ? false
      : args.isArchived !== undefined
        ? args.isArchived
        : Boolean(existing?.isArchived);

    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        label: nextLabel,
        color: nextColor,
        defaultDays: nextDays,
        clientAllowed: nextClientAllowed,
        defaultClientVisible: nextDefaultVisible,
        isCore,
        sortOrder: nextSortOrder,
        isArchived: nextArchived,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("scheduleStages", {
        key: args.key,
        label: nextLabel,
        color: nextColor,
        defaultDays: nextDays,
        clientAllowed: nextClientAllowed,
        defaultClientVisible: nextDefaultVisible,
        isCore,
        sortOrder: nextSortOrder,
        isArchived: nextArchived,
        createdAt: now,
        updatedAt: now,
      });
    }

    return { ok: true };
  },
});

export const removeScheduleStage = mutation({
  args: {
    key: v.string(),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);

    if (isCoreStageKey(args.key)) {
      throw new ConvexError("Nie można usunąć etapu bazowego.");
    }

    const existing = await ctx.db
      .query("scheduleStages")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();

    if (!existing) {
      throw new ConvexError("Nie znaleziono etapu harmonogramu.");
    }

    const inUse = await ctx.db
      .query("orderScheduleStages")
      .withIndex("by_stage_key", (q) => q.eq("stageKey", args.key))
      .first();

    if (inUse) {
      await ctx.db.patch(existing._id, {
        isArchived: true,
        updatedAt: Date.now(),
      });
      return { archived: true, deleted: false };
    }

    await ctx.db.delete(existing._id);
    return { archived: false, deleted: true };
  },
});

export const upsertOrderScheduleStage = mutation({
  args: {
    orderId: v.id("orders"),
    stageKey: v.string(),
    startDate: v.number(),
    endDate: v.number(),
    visibleToClient: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);

    if (isCoreStageKey(args.stageKey)) {
      throw new ConvexError(
        "Daty etapów bazowych zapisuj przez mutację orders.update.",
      );
    }

    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new ConvexError("Nie znaleziono zlecenia.");
    }

    const stageDoc = await ctx.db
      .query("scheduleStages")
      .withIndex("by_key", (q) => q.eq("key", args.stageKey))
      .first();

    if (!stageDoc) {
      throw new ConvexError("Nie znaleziono definicji etapu harmonogramu.");
    }

    const startDate = Math.min(args.startDate, args.endDate);
    const endDate = Math.max(args.startDate, args.endDate);

    if (args.visibleToClient === true && !stageDoc.clientAllowed) {
      throw new ConvexError(
        "Ten etap jest oznaczony jako wewnętrzny (niedostępny dla klienta).",
      );
    }

    const existing = await ctx.db
      .query("orderScheduleStages")
      .withIndex("by_order_and_stage_key", (q) =>
        q.eq("orderId", args.orderId).eq("stageKey", args.stageKey),
      )
      .first();

    const now = Date.now();
    if (existing) {
      const patch: {
        startDate: number;
        endDate: number;
        updatedAt: number;
        visibleToClient?: boolean;
      } = {
        startDate,
        endDate,
        updatedAt: now,
      };
      if (args.visibleToClient !== undefined) {
        patch.visibleToClient = stageDoc.clientAllowed
          ? args.visibleToClient
          : false;
      }
      await ctx.db.patch(existing._id, patch);
      return { id: existing._id };
    }

    const id = await ctx.db.insert("orderScheduleStages", {
      orderId: args.orderId,
      stageKey: args.stageKey,
      startDate,
      endDate,
      visibleToClient:
        args.visibleToClient !== undefined
          ? stageDoc.clientAllowed
            ? args.visibleToClient
            : false
          : undefined,
      createdAt: now,
      updatedAt: now,
    });
    return { id };
  },
});

export const setOrderScheduleStageVisibility = mutation({
  args: {
    orderId: v.id("orders"),
    stageKey: v.string(),
    visibleToClient: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);

    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new ConvexError("Nie znaleziono zlecenia.");
    }

    const dbStages = await ctx.db
      .query("scheduleStages")
      .withIndex("by_key", (q) => q.eq("key", args.stageKey))
      .take(1);
    const resolved = resolveScheduleStages(dbStages, { includeArchived: true });
    const stageDef = resolved.find((s) => s.key === args.stageKey);

    if (!stageDef) {
      throw new ConvexError("Nie znaleziono definicji etapu harmonogramu.");
    }

    if (!stageDef.clientAllowed) {
      throw new ConvexError(
        "Ten etap jest oznaczony jako wewnętrzny (niedostępny dla klienta).",
      );
    }

    const existing = await ctx.db
      .query("orderScheduleStages")
      .withIndex("by_order_and_stage_key", (q) =>
        q.eq("orderId", args.orderId).eq("stageKey", args.stageKey),
      )
      .first();

    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        visibleToClient: args.visibleToClient,
        updatedAt: now,
      });
      return { ok: true };
    }

    await ctx.db.insert("orderScheduleStages", {
      orderId: args.orderId,
      stageKey: args.stageKey,
      visibleToClient: args.visibleToClient,
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true };
  },
});

export const removeOrderScheduleStage = mutation({
  args: {
    orderId: v.id("orders"),
    stageKey: v.string(),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);

    if (isCoreStageKey(args.stageKey)) {
      throw new ConvexError(
        "Etapy bazowe usuwaj z osi czasu przez mutację orders.update.",
      );
    }

    const existing = await ctx.db
      .query("orderScheduleStages")
      .withIndex("by_order_and_stage_key", (q) =>
        q.eq("orderId", args.orderId).eq("stageKey", args.stageKey),
      )
      .first();

    if (existing) {
      await ctx.db.delete(existing._id);
    }
    return { ok: true };
  },
});

function slugifyStageStatusKey(label: string): string {
  const base = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "l")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base.slice(0, 32) || "status";
}

/**
 * Zwraca globalną listę statusów etapów (pusta na start — użytkownik dodaje własne).
 */
export const listScheduleStageStatuses = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return await ctx.db
      .query("scheduleStageStatuses")
      .withIndex("by_sort_order")
      .take(100);
  },
});

/**
 * Dodaje nowy globalny status etapu harmonogramu (widoczny dla wszystkich zleceń i klientów).
 */
export const createScheduleStageStatus = mutation({
  args: {
    label: v.string(),
    color: v.string(),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);

    const label = args.label.trim();
    if (label.length < 1 || label.length > 48) {
      throw new ConvexError("Nazwa statusu musi mieć od 1 do 48 znaków.");
    }
    const color = /^#[0-9a-fA-F]{6}$/.test(args.color.trim())
      ? args.color.trim()
      : "#0284c7";

    const existing = await ctx.db
      .query("scheduleStageStatuses")
      .withIndex("by_sort_order")
      .take(100);

    const existingKeys = new Set(existing.map((s) => s.key));
    existingKeys.add("completed");

    const baseKey = slugifyStageStatusKey(label);
    let key = baseKey;
    let suffix = 2;
    while (existingKeys.has(key)) {
      key = `${baseKey}_${suffix}`;
      suffix += 1;
    }

    const sortOrder =
      existing.length > 0
        ? Math.max(...existing.map((s) => s.sortOrder)) + 1
        : 0;
    const now = Date.now();

    const id = await ctx.db.insert("scheduleStageStatuses", {
      key,
      label,
      color,
      sortOrder,
      createdAt: now,
      updatedAt: now,
    });

    return { _id: id, key, label, color, sortOrder };
  },
});

/**
 * Usuwa globalny status etapu harmonogramu.
 */
export const deleteScheduleStageStatus = mutation({
  args: {
    id: v.id("scheduleStageStatuses"),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const existing = await ctx.db.get(args.id);
    if (!existing) {
      throw new ConvexError("Nie znaleziono statusu etapu.");
    }
    await ctx.db.delete(args.id);
    return { deleted: true, key: existing.key };
  },
});

export const updateOrderScheduleStageDetails = mutation({
  args: {
    orderId: v.id("orders"),
    stageKey: v.string(),
    stageStatus: v.optional(v.union(v.string(), v.null())),
    internalNote: v.optional(v.union(v.string(), v.null())),
    assignedUserId: v.optional(v.union(v.id("users"), v.null())),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new ConvexError("Nie znaleziono zlecenia.");
    }

    const dbStages = await ctx.db
      .query("scheduleStages")
      .withIndex("by_key", (q) => q.eq("key", args.stageKey))
      .take(1);
    const resolved = resolveScheduleStages(dbStages, { includeArchived: true });
    const stageDef = resolved.find((s) => s.key === args.stageKey);
    if (!stageDef) {
      throw new ConvexError("Nie znaleziono definicji etapu harmonogramu.");
    }

    const existing = await ctx.db
      .query("orderScheduleStages")
      .withIndex("by_order_and_stage_key", (q) =>
        q.eq("orderId", args.orderId).eq("stageKey", args.stageKey),
      )
      .first();

    const now = Date.now();
    const nextNote =
      args.internalNote === undefined
        ? existing?.internalNote
        : args.internalNote === null || !args.internalNote.trim()
          ? undefined
          : args.internalNote.trim();

    if (nextNote && nextNote.length > 4000) {
      throw new ConvexError("Notatka może mieć maksymalnie 4000 znaków.");
    }

    const nextStatus =
      args.stageStatus === undefined
        ? existing?.stageStatus
        : args.stageStatus === null
          ? undefined
          : args.stageStatus;

    if (args.assignedUserId) {
      const targetUser = await ctx.db.get(args.assignedUserId);
      if (!targetUser) {
        throw new ConvexError("Nie znaleziono przypisywanego użytkownika.");
      }
    }

    const nextAssignedUserId =
      args.assignedUserId === undefined
        ? existing?.assignedUserId
        : args.assignedUserId === null
          ? undefined
          : args.assignedUserId;

    let nextCompletedAt = existing?.completedAt;
    let nextCompletedBy = existing?.completedBy;
    if (args.stageStatus !== undefined) {
      if (nextStatus === "completed") {
        nextCompletedAt = existing?.completedAt ?? now;
        nextCompletedBy = existing?.completedBy ?? userIdentifier(user);
      } else {
        nextCompletedAt = undefined;
        nextCompletedBy = undefined;
      }
    }

    if (existing) {
      await ctx.db.patch(existing._id, {
        stageStatus: nextStatus,
        internalNote: nextNote,
        assignedUserId: nextAssignedUserId,
        completedAt: nextCompletedAt,
        completedBy: nextCompletedBy,
        updatedAt: now,
      });
      return { ok: true, completedAt: nextCompletedAt };
    }

    await ctx.db.insert("orderScheduleStages", {
      orderId: args.orderId,
      stageKey: args.stageKey,
      stageStatus: nextStatus,
      internalNote: nextNote,
      assignedUserId: nextAssignedUserId,
      completedAt: nextCompletedAt,
      completedBy: nextCompletedBy,
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true, completedAt: nextCompletedAt };
  },
});
