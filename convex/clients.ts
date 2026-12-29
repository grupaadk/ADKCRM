import { v, ConvexError } from "convex/values";
import { query, mutation, action, internalMutation } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { requireUser, userIdentifier } from "./lib/auth";
import { normalizePhoneForDb } from "./lib/phone";
import { formatClientFolderName } from "./lib/clientIdentity";
import { isStatusIncludedInSchedule, resolveStatuses, type StatusDef } from "../lib/statuses";
import {
  isStageVisibleToClient,
  resolveScheduleStages,
} from "../lib/scheduleStages";

// Lista wszystkich klientów
export const list = query({
  args: {},
  handler: async (ctx) => {
    const clients = await ctx.db.query("clients").order("desc").collect();
    return { page: clients, isDone: true };
  },
});

// Wyszukiwanie klientów po nazwisku, imieniu, nazwie firmy, NIP lub telefonie
export const search = query({
  args: {
    searchTerm: v.string(),
  },
  handler: async (ctx, args) => {
    const rawTerm = args.searchTerm.trim();
    const term = rawTerm.toLowerCase();
    const cleanTerm = rawTerm.replace(/[\s-]/g, "");
    const clients = await ctx.db.query("clients").collect();
    return clients
      .filter(
        (c) =>
          (c.lastName ?? "").toLowerCase().includes(term) ||
          (c.firstName ?? "").toLowerCase().includes(term) ||
          (c.companyName ?? "").toLowerCase().includes(term) ||
          (cleanTerm.length >= 3 && (c.nip ? c.nip.replace(/[\s-]/g, "").includes(cleanTerm) : false)) ||
          (cleanTerm.length >= 3 && (c.phone ? c.phone.replace(/[\s-]/g, "").includes(cleanTerm) : false)),
      )
      .slice(0, 20);
  },
});

// Najczęściej wybierani / aktywni klienci w systemie (do szybkiego wyboru)
export const getPopularClients = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 5;

    // Pobierz ostatnie zlecenia i szanse aby zliczyć popularność
    const orders = await ctx.db.query("orders").order("desc").take(300);
    const opps = await ctx.db.query("pendingJotformSubmissions").order("desc").take(300);

    const clientCounts = new Map<string, number>();

    for (const o of orders) {
      if (o.clientId) {
        clientCounts.set(o.clientId, (clientCounts.get(o.clientId) ?? 0) + 1);
      }
    }

    for (const op of opps) {
      if (op.clientId) {
        clientCounts.set(op.clientId, (clientCounts.get(op.clientId) ?? 0) + 1);
      }
    }

    // Posortuj ID klientów malejąco wg liczby powiązań
    const sortedClientIds = Array.from(clientCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id as Id<"clients">);

    const results = [];
    for (const cId of sortedClientIds) {
      if (results.length >= limit) break;
      const client = await ctx.db.get(cId);
      if (client) {
        results.push({
          ...client,
          usageCount: clientCounts.get(cId) ?? 0,
        });
      }
    }

    // Jeśli w historii powiązań jest mniej niż limit, dopełnij najnowszymi klientami z bazy
    if (results.length < limit) {
      const recentClients = await ctx.db.query("clients").order("desc").take(limit * 2);
      for (const rc of recentClients) {
        if (results.length >= limit) break;
        if (!results.some((r) => r._id === rc._id)) {
          results.push({
            ...rc,
            usageCount: clientCounts.get(rc._id) ?? 0,
          });
        }
      }
    }

    return results;
  },
});

// Pobranie pojedynczego klienta
export const getById = query({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args) => {
    return ctx.db.get(args.clientId);
  },
});

// Ręczne dodanie klienta
export const create = mutation({
  args: {
    clientType: v.optional(v.union(v.literal("individual"), v.literal("business"))),
    firstName: v.string(),
    lastName: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    nip: v.optional(v.string()),
    companyName: v.optional(v.string()),
    postalCode: v.optional(v.string()),
    city: v.optional(v.string()),
    street: v.optional(v.string()),
    buildingNumber: v.optional(v.string()),
    apartmentNumber: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const userId = userIdentifier(user);

    const phone = normalizePhoneForDb(args.phone);

    const clientId = await ctx.db.insert("clients", {
      ...args,
      phone,
      source: "manual",
      createdBy: userId,
    });

    await ctx.db.insert("clientEvents", {
      clientId,
      type: "created",
      details: { source: "manual" },
      performedBy: userId,
    });

    console.info("[clients.create] scheduling createClientFolder", { clientId, userId });
    await ctx.scheduler.runAfter(0, api.googleDrive.createClientFolder, { clientId });
    console.info("[clients.create] createClientFolder scheduled OK", { clientId });

    return clientId;
  },
});

// Aktualizacja danych kontaktowych klienta
export const update = mutation({
  args: {
    clientId: v.id("clients"),
    clientType: v.optional(v.union(v.literal("individual"), v.literal("business"))),
    firstName: v.optional(v.union(v.string(), v.null())),
    lastName: v.optional(v.union(v.string(), v.null())),
    email: v.optional(v.union(v.string(), v.null())),
    phone: v.optional(v.union(v.string(), v.null())),
    nip: v.optional(v.union(v.string(), v.null())),
    companyName: v.optional(v.union(v.string(), v.null())),
    postalCode: v.optional(v.union(v.string(), v.null())),
    city: v.optional(v.union(v.string(), v.null())),
    street: v.optional(v.union(v.string(), v.null())),
    buildingNumber: v.optional(v.union(v.string(), v.null())),
    apartmentNumber: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const userId = userIdentifier(user);

    const { clientId, ...updates } = args;
    
    if (updates.phone !== undefined && updates.phone !== null) {
      updates.phone = normalizePhoneForDb(updates.phone);
    }

    const filtered: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) {
        filtered[key] = undefined;
      } else if (value !== undefined) {
        filtered[key] = value;
      }
    }
    if (Object.keys(filtered).length === 0) return;

    // Pobierz stare dane przed zapisem (potrzebne do rename w Drive i audytu)
    const oldClient = await ctx.db.get(clientId);

    await ctx.db.patch(clientId, filtered);

    await ctx.db.insert("clientEvents", {
      clientId,
      type: "data_updated",
      details: { fields: Object.keys(filtered) },
      performedBy: userId,
    });

    if (oldClient) {
      const nextClientType =
        args.clientType !== undefined ? args.clientType : oldClient.clientType;
      const nextFirstName =
        args.firstName === null
          ? ""
          : args.firstName ?? oldClient.firstName;
      const nextLastName =
        args.lastName === null
          ? ""
          : args.lastName ?? oldClient.lastName;
      const nextCompanyName =
        args.companyName === null
          ? undefined
          : args.companyName ?? oldClient.companyName;

      const oldFolderName = formatClientFolderName(oldClient);
      const newFolderName = formatClientFolderName({
        clientType: nextClientType,
        firstName: nextFirstName,
        lastName: nextLastName,
        companyName: nextCompanyName,
      });

      const oldType = oldClient.clientType === "business" ? "business" : "individual";
      const newType = nextClientType === "business" ? "business" : "individual";
      if (args.clientType !== undefined && oldType !== newType) {
        await ctx.db.insert("clientEvents", {
          clientId,
          type: "client_type_changed",
          details: {
            from: oldType,
            to: newType,
            oldFolderName,
            newFolderName,
            companyName: nextCompanyName,
          },
          performedBy: userId,
        });
      }

      // Jeśli zmieniła się wyliczona nazwa folderu lub imię/nazwisko i klient ma folder w Drive — zaplanuj rename
      if (oldClient.clientFolderId) {
        const folderNameChanged = oldFolderName !== newFolderName;
        const nameChanged =
          nextFirstName !== oldClient.firstName || nextLastName !== oldClient.lastName;

        if (folderNameChanged || (newType !== "business" && nameChanged)) {
          await ctx.scheduler.runAfter(0, internal.googleDrive.renameClientAssets, {
            clientId,
            oldFirstName: oldClient.firstName,
            oldLastName: oldClient.lastName,
            newFirstName: nextFirstName,
            newLastName: nextLastName,
            clientFolderId: oldClient.clientFolderId,
            newFolderName,
          });
        }
      }
    }
  },
});

// Szukanie wielu klientów po liście emaili (dla oznaczania w skrzynce)
export const findByEmails = query({
  args: { emails: v.array(v.string()) },
  handler: async (ctx, args) => {
    const result: Record<string, { _id: string; firstName: string; lastName: string }> = {};
    for (const email of args.emails) {
      const client = await ctx.db
        .query("clients")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();
      if (client) {
        result[email] = { _id: client._id, firstName: client.firstName, lastName: client.lastName };
      }
    }
    return result;
  },
});

// Szukanie klienta po email (dla deduplikacji webhooka)
export const findByEmail = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    return ctx.db
      .query("clients")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
  },
});

// Szukanie klienta po pełnych danych kontaktowych (imię + nazwisko + email + telefon)
export const findByContactInfo = query({
  args: {
    firstName: v.string(),
    lastName: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let candidates;
    if (args.email) {
      candidates = await ctx.db
        .query("clients")
        .withIndex("by_email", (q) => q.eq("email", args.email!))
        .collect();
    } else {
      candidates = await ctx.db.query("clients").collect();
    }
    return (
      candidates.find(
        (c) =>
          c.firstName === args.firstName &&
          c.lastName === args.lastName &&
          (!args.phone || !c.phone || c.phone === args.phone),
      ) ?? null
    );
  },
});

const CLIENT_FOLDER_LOCK_TTL_MS = 60_000;

// Atomowe zajęcie blokady tworzenia folderu klienta w Google Drive (zapobiega duplikatom przy równoległych akcjach)
export const tryAcquireClientFolderLock = internalMutation({
  args: {
    clientId: v.id("clients"),
  },
  handler: async (ctx, args) => {
    const client = await ctx.db.get(args.clientId);
    if (!client) {
      return { status: "not_found" as const };
    }

    if (client.clientFolderId) {
      return {
        status: "already_exists" as const,
        clientFolderId: client.clientFolderId,
        clientFolderUrl:
          client.clientFolderUrl ??
          `https://drive.google.com/drive/folders/${client.clientFolderId}`,
      };
    }

    const now = Date.now();
    if (client.clientFolderLockUntil && client.clientFolderLockUntil > now) {
      return { status: "locked" as const };
    }

    const lockUntil = now + CLIENT_FOLDER_LOCK_TTL_MS;
    await ctx.db.patch(args.clientId, {
      clientFolderLockUntil: lockUntil,
    });

    const clientFolderName = formatClientFolderName(client);

    return {
      status: "acquired" as const,
      clientFolderName,
      lockUntil,
    };
  },
});

export const releaseClientFolderLock = internalMutation({
  args: {
    clientId: v.id("clients"),
    lockUntil: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const client = await ctx.db.get(args.clientId);
    if (!client) return;
    if (
      args.lockUntil !== undefined &&
      client.clientFolderLockUntil !== args.lockUntil
    ) {
      return;
    }
    await ctx.db.patch(args.clientId, {
      clientFolderLockUntil: undefined,
    });
  },
});

// Aktualizacja folderu klienta w Google Drive
export const updateClientFolder = mutation({
  args: {
    clientId: v.id("clients"),
    clientFolderId: v.string(),
    clientFolderUrl: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.clientId, {
      clientFolderId: args.clientFolderId,
      clientFolderUrl: args.clientFolderUrl,
      clientFolderLockUntil: undefined,
    });
  },
});

export const addEvent = internalMutation({
  args: {
    clientId: v.id("clients"),
    type: v.string(),
    details: v.any(),
    performedBy: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("clientEvents", {
      clientId: args.clientId,
      type: args.type,
      details: args.details,
      performedBy: args.performedBy,
    });
  },
});

export const deleteClientData = internalMutation({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args) => {
    // Delete orders
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
      .collect();
    for (const order of orders) {
      const orderEvents = await ctx.db
        .query("clientEvents")
        .withIndex("by_order", (q) => q.eq("orderId", order._id))
        .collect();
      await Promise.all(orderEvents.map((e) => ctx.db.delete(e._id)));
      await ctx.db.delete(order._id);
    }

    // Delete client-level events
    const events = await ctx.db
      .query("clientEvents")
      .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
      .collect();
    await Promise.all(events.map((e) => ctx.db.delete(e._id)));

    // Delete notes
    const notes = await ctx.db
      .query("clientNotes")
      .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
      .collect();
    await Promise.all(notes.map((n) => ctx.db.delete(n._id)));

    await ctx.db.delete(args.clientId);
  },
});

export const deleteClient = action({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args) => {
    const client = await ctx.runQuery(api.clients.getById, {
      clientId: args.clientId,
    });
    if (!client) throw new Error("Klient nie znaleziony");

    // Delete Drive folders for all orders
    const orders = await ctx.runQuery(api.orders.listByClient, {
      clientId: args.clientId,
    });
    for (const order of orders) {
      if (order.folderId) {
        try {
          await ctx.runAction(api.googleDrive.deleteFile, {
            fileId: order.folderId,
          });
        } catch (error) {
          console.error("Nie udało się usunąć folderu Drive zlecenia:", error);
        }
      }
    }

    // Delete client-level folder on shared drive
    const clientFolderId = client.clientFolderId ?? client.folderId;
    if (clientFolderId) {
      try {
        await ctx.runAction(api.googleDrive.deleteFile, {
          fileId: clientFolderId,
        });
      } catch (error) {
        console.error("Nie udało się usunąć folderu Drive klienta:", error);
      }
    }

    await ctx.runMutation(internal.clients.deleteClientData, {
      clientId: args.clientId,
    });
  },
});

// Migracja do ujednolicenia formatu numerów telefonów w bazie
export const normalizeAllPhonesMigration = mutation({
  args: {},
  handler: async (ctx) => {
    // 1. Klienci
    const clients = await ctx.db.query("clients").collect();
    let updatedClients = 0;
    for (const client of clients) {
      if (client.phone) {
        const normalized = normalizePhoneForDb(client.phone);
        if (normalized !== client.phone) {
          await ctx.db.patch(client._id, { phone: normalized });
          updatedClients++;
        }
      }
    }

    // 2. Szanse sprzedaży
    const submissions = await ctx.db.query("pendingJotformSubmissions").collect();
    let updatedSubmissions = 0;
    for (const sub of submissions) {
      if (sub.phone) {
        const normalized = normalizePhoneForDb(sub.phone);
        if (normalized !== sub.phone) {
          await ctx.db.patch(sub._id, { phone: normalized });
          updatedSubmissions++;
        }
      }
    }

    return { updatedClients, updatedSubmissions };
  },
});

// ═══════════════════════════════════════════════════════════════════════════
// UDOSTĘPNIANIE HARMONOGRAMU KLIENTA NA ZEWNĄTRZ (LINK + LOGIN + PIN)
// ═══════════════════════════════════════════════════════════════════════════

const CLIENT_SCHEDULE_STAGES = [
  {
    key: "kitting" as const,
    keys: ["kitting", "kompletacja"],
    labels: ["kompletacja"],
  },
  {
    key: "installation" as const,
    keys: ["installation"],
    labels: ["montaż", "montaz"],
  },
];

function resolveClientScheduleStageKey(
  statusKey: string,
  registry: StatusDef[],
): "kitting" | "installation" | null {
  const keyLower = statusKey.trim().toLowerCase();
  const def = registry.find((s) => s.key === statusKey);
  const labelLower = def?.label?.trim().toLowerCase();

  for (const stage of CLIENT_SCHEDULE_STAGES) {
    if (stage.keys.some((k) => k === keyLower)) return stage.key;
    if (labelLower && stage.labels.some((l) => l === labelLower)) return stage.key;
  }
  return null;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomHex(byteLength: number): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

async function hashSchedulePin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return bytesToHex(new Uint8Array(digest));
}

function normalizeShareLogin(login: string): string {
  return login.trim().toLowerCase();
}

function validateShareLogin(login: string) {
  const trimmed = login.trim();
  if (trimmed.length < 2) {
    throw new ConvexError("Login musi mieć co najmniej 2 znaki.");
  }
  if (trimmed.length > 64) {
    throw new ConvexError("Login może mieć maksymalnie 64 znaki.");
  }
}

function validateSharePin(pin: string) {
  const trimmed = pin.trim();
  if (!/^\d{4,8}$/.test(trimmed)) {
    throw new ConvexError("PIN musi składać się z 4 do 8 cyfr.");
  }
}

/** Zwraca listę ID klientów z aktywnym linkiem do harmonogramu. */
export const listActiveScheduleShareClientIds = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    const shares = await ctx.db.query("clientScheduleShares").take(500);
    return shares.filter((s) => s.isActive).map((s) => s.clientId);
  },
});

/** Pobiera metadane udostępnienia harmonogramu dla konkretnego klienta (bez hasha PIN-u). */
export const getScheduleShareByClient = query({
  args: {
    clientId: v.id("clients"),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const share = await ctx.db
      .query("clientScheduleShares")
      .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
      .first();

    if (!share) return null;

    return {
      _id: share._id,
      clientId: share.clientId,
      token: share.token,
      login: share.loginDisplay,
      isActive: share.isActive,
      createdAt: share.createdAt,
      updatedAt: share.updatedAt,
      lastAccessedAt: share.lastAccessedAt,
    };
  },
});

/** Tworzy lub aktualizuje udostępnienie harmonogramu klienta (login + PIN). */
export const upsertScheduleShare = mutation({
  args: {
    clientId: v.id("clients"),
    login: v.string(),
    pin: v.string(),
    regenerateToken: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    const client = await ctx.db.get(args.clientId);
    if (!client) {
      throw new ConvexError("Klient nie istnieje.");
    }

    validateShareLogin(args.login);
    validateSharePin(args.pin);

    const loginDisplay = args.login.trim();
    const loginNormalized = normalizeShareLogin(args.login);
    const pinTrimmed = args.pin.trim();
    const pinSalt = randomHex(16);
    const pinHash = await hashSchedulePin(pinTrimmed, pinSalt);
    const now = Date.now();

    const existing = await ctx.db
      .query("clientScheduleShares")
      .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
      .first();

    if (existing) {
      const nextToken = args.regenerateToken ? randomHex(16) : existing.token;
      await ctx.db.patch(existing._id, {
        token: nextToken,
        login: loginNormalized,
        loginDisplay,
        pinHash,
        pinSalt,
        isActive: true,
        updatedAt: now,
      });
      return {
        shareId: existing._id,
        token: nextToken,
        login: loginDisplay,
        isActive: true,
      };
    }

    const token = randomHex(16);
    const shareId = await ctx.db.insert("clientScheduleShares", {
      clientId: args.clientId,
      token,
      login: loginNormalized,
      loginDisplay,
      pinHash,
      pinSalt,
      isActive: true,
      createdBy: user._id,
      createdAt: now,
      updatedAt: now,
    });

    return {
      shareId,
      token,
      login: loginDisplay,
      isActive: true,
    };
  },
});

/** Włącza lub wyłącza aktywność linku udostępniania. */
export const setScheduleShareActive = mutation({
  args: {
    clientId: v.id("clients"),
    isActive: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const existing = await ctx.db
      .query("clientScheduleShares")
      .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
      .first();

    if (!existing) {
      throw new ConvexError("Udostępnienie dla tego klienta nie istnieje.");
    }

    await ctx.db.patch(existing._id, {
      isActive: args.isActive,
      updatedAt: Date.now(),
    });
    return { isActive: args.isActive };
  },
});

/** Trwale usuwa udostępnienie harmonogramu klienta. */
export const deleteScheduleShare = mutation({
  args: {
    clientId: v.id("clients"),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const existing = await ctx.db
      .query("clientScheduleShares")
      .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
      .first();

    if (existing) {
      await ctx.db.delete(existing._id);
    }
    return { deleted: true };
  },
});

/** Publiczne sprawdzenie czy link istnieje i jest aktywny (nie ujawnia danych klienta). */
export const getPublicScheduleShareInfo = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const share = await ctx.db
      .query("clientScheduleShares")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .first();

    if (!share) {
      return { exists: false, isActive: false };
    }
    return { exists: true, isActive: share.isActive };
  },
});

/** Publiczna weryfikacja loginu i PIN-u klienta na zewnętrznym linku. */
export const verifyClientScheduleAccess = mutation({
  args: {
    token: v.string(),
    login: v.string(),
    pin: v.string(),
  },
  handler: async (ctx, args) => {
    const share = await ctx.db
      .query("clientScheduleShares")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .first();

    if (!share || !share.isActive) {
      throw new ConvexError("Ten link do harmonogramu jest nieaktywny lub nie istnieje.");
    }

    const inputLogin = normalizeShareLogin(args.login);
    const computedHash = await hashSchedulePin(args.pin.trim(), share.pinSalt);

    if (inputLogin !== share.login || computedHash !== share.pinHash) {
      throw new ConvexError("Nieprawidłowy login lub PIN.");
    }

    await ctx.db.patch(share._id, {
      lastAccessedAt: Date.now(),
    });

    return { ok: true };
  },
});

/**
 * Publiczne pobranie harmonogramu konkretnego klienta po weryfikacji token + login + pin.
 * Zwraca wyłącznie bezpieczne pola (bez marży, ratingu, opiekunów i innych klientów).
 */
export const getSharedClientSchedule = query({
  args: {
    token: v.string(),
    login: v.string(),
    pin: v.string(),
  },
  handler: async (ctx, args) => {
    const share = await ctx.db
      .query("clientScheduleShares")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .first();

    if (!share || !share.isActive) {
      return null;
    }

    const inputLogin = normalizeShareLogin(args.login);
    const computedHash = await hashSchedulePin(args.pin.trim(), share.pinSalt);
    if (inputLogin !== share.login || computedHash !== share.pinHash) {
      return null;
    }

    const client = await ctx.db.get(share.clientId);
    if (!client) {
      return null;
    }

    const clientName =
      client.clientType === "business" && client.companyName
        ? client.companyName
        : `${client.firstName} ${client.lastName}`.trim() || "Klient";

    const config = await ctx.db.query("crmConfig").first();
    const registry = resolveStatuses(
      config?.statuses as StatusDef[] | undefined,
      config?.statusLabels,
    );
    const defMap = new Map(registry.map((d) => [d.key, d]));

    const [clientOrders, dbStageDefs] = await Promise.all([
      ctx.db
        .query("orders")
        .withIndex("by_client", (q) => q.eq("clientId", share.clientId))
        .take(200),
      ctx.db
        .query("scheduleStages")
        .withIndex("by_sort_order")
        .take(200),
    ]);

    const resolvedStages = resolveScheduleStages(dbStageDefs, {
      includeArchived: true,
    });

    const eligibleOrders = clientOrders
      .map((order) => {
        const statusDef = defMap.get(order.status);
        if (!isStatusIncludedInSchedule(statusDef)) return null;
        const stageKey = resolveClientScheduleStageKey(order.status, registry);
        return { order, stageKey };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const orderStagesList = await Promise.all(
      eligibleOrders.map(({ order }) =>
        ctx.db
          .query("orderScheduleStages")
          .withIndex("by_order", (q) => q.eq("orderId", order._id))
          .take(50),
      ),
    );

    const stageAssigneeIds = Array.from(
      new Set(
        orderStagesList
          .flat()
          .map((e) => e.assignedUserId)
          .filter((id): id is Id<"users"> => Boolean(id)),
      ),
    );
    const stageAssigneeDocs = await Promise.all(
      stageAssigneeIds.map((id) => ctx.db.get(id)),
    );
    const stageAssigneeMap = new Map(
      stageAssigneeDocs
        .filter((u): u is NonNullable<typeof u> => u !== null)
        .map((u) => {
          const joined = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
          const fullName = joined || u.displayName?.trim() || u.email || "Opiekun etapu";
          return [
            u._id,
            {
              fullName,
              phone: u.phone,
              email: u.email,
              image: u.image,
              color: u.color,
            },
          ] as const;
        }),
    );

    const legendMap = new Map<
      string,
      { key: string; label: string; color: string; sortOrder: number }
    >();

    const scheduleOrders = eligibleOrders.map(({ order, stageKey }, idx) => {
      const statusDef = defMap.get(order.status);
      const entryByKey = new Map(
        (orderStagesList[idx] ?? []).map((e) => [e.stageKey, e]),
      );

      const visibleStages: Array<{
        key: string;
        label: string;
        color: string;
        startDate: number;
        endDate: number;
        stageStatus?: string;
        completedAt?: number;
        assignedUser?: {
          fullName: string;
          phone?: string;
          email?: string;
          image?: string;
          color?: string;
        };
      }> = [];

      let visibleKittingStart: number | undefined;
      let visibleKittingEnd: number | undefined;
      let visibleInstStart: number | undefined;
      let visibleInstEnd: number | undefined;

      for (const stageDef of resolvedStages) {
        const entry = entryByKey.get(stageDef.key);
        if (!isStageVisibleToClient(stageDef, entry?.visibleToClient)) {
          continue;
        }

        let startDate: number | undefined;
        let endDate: number | undefined;
        if (stageDef.key === "kitting") {
          startDate = order.completionStartDate;
          endDate = order.completionEndDate ?? order.completionStartDate;
          if (startDate !== undefined) {
            visibleKittingStart = startDate;
            visibleKittingEnd = endDate;
          }
        } else if (stageDef.key === "installation") {
          startDate = order.installationPhaseStartDate;
          endDate =
            order.installationPhaseEndDate ?? order.installationPhaseStartDate;
          if (startDate !== undefined) {
            visibleInstStart = startDate;
            visibleInstEnd = endDate;
          }
        } else if (entry?.startDate !== undefined) {
          startDate = entry.startDate;
          endDate = entry.endDate ?? entry.startDate;
        }

        if (startDate === undefined || endDate === undefined) {
          continue;
        }

        visibleStages.push({
          key: stageDef.key,
          label: stageDef.label,
          color: stageDef.color,
          startDate,
          endDate: Math.max(startDate, endDate),
          stageStatus: entry?.stageStatus,
          completedAt: entry?.completedAt,
          assignedUser: entry?.assignedUserId
            ? stageAssigneeMap.get(entry.assignedUserId)
            : undefined,
        });

        if (!legendMap.has(stageDef.key)) {
          legendMap.set(stageDef.key, {
            key: stageDef.key,
            label: stageDef.label,
            color: stageDef.color,
            sortOrder: stageDef.sortOrder,
          });
        }
      }

      return {
        _id: order._id,
        name: order.name ?? "Zlecenie",
        customText: order.customText,
        investmentCity: order.investmentCity ?? client.city ?? "",
        status: order.status,
        statusLabel: statusDef?.label ?? order.status,
        statusColor: statusDef?.color ?? "#64748b",
        statusSortOrder: statusDef?.sortOrder ?? 999,
        stageKey,
        completionStartDate: visibleKittingStart,
        completionEndDate: visibleKittingEnd,
        installationPhaseStartDate: visibleInstStart,
        installationPhaseEndDate: visibleInstEnd,
        stages: visibleStages,
      };
    });

    scheduleOrders.sort((a, b) => {
      const aMin = a.stages.reduce(
        (min, st) => (st.startDate < min ? st.startDate : min),
        Number.POSITIVE_INFINITY,
      );
      const bMin = b.stages.reduce(
        (min, st) => (st.startDate < min ? st.startDate : min),
        Number.POSITIVE_INFINITY,
      );
      if (aMin !== bMin) return aMin - bMin;
      return (a.customText || a.name).localeCompare(b.customText || b.name, "pl");
    });

    const visibleLegend = Array.from(legendMap.values())
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(({ key, label, color }) => ({ key, label, color }));

    const stageStatusesDocs = await ctx.db
      .query("scheduleStageStatuses")
      .withIndex("by_sort_order")
      .take(100);
    const stageStatuses = stageStatusesDocs.map((s) => ({
      key: s.key,
      label: s.label,
      color: s.color,
      sortOrder: s.sortOrder,
    }));

    return {
      clientName,
      orders: scheduleOrders,
      visibleLegend,
      stageStatuses,
    };
  },
});
