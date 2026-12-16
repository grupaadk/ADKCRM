import { convexTest } from "convex-test";
import { expect, test, describe } from "vitest";
import { api } from "../_generated/api";
import { DEFAULT_DOCUMENTS } from "../orders";
import schema from "../schema";

type TestRuntime = ReturnType<typeof convexTest>;

async function setupStaffUser(t: TestRuntime) {
  const userId = await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      email: "opiekun@adkokna.pl",
      displayName: "Opiekun CRM",
      role: "admin",
      isActive: true,
    });
  });
  return { asStaff: t.withIdentity({ subject: userId }), userId };
}

describe("Udostępnianie harmonogramu klienta (login + PIN)", () => {
  test("tworzy link z loginem i PIN-em, weryfikuje dostęp i zwraca wyłącznie bezpieczne zlecenia tego klienta", async () => {
    const t = convexTest(schema);
    const { asStaff } = await setupStaffUser(t);

    const { client1Id, client2Id } = await t.run(async (ctx) => {
      const c1 = await ctx.db.insert("clients", {
        firstName: "Jan",
        lastName: "Kowalski",
        clientType: "business",
        companyName: "UNOSTAL Sp. z o.o.",
        city: "Warszawa",
        source: "manual",
        status: "active",
        createdBy: "opiekun@adkokna.pl",
      });
      const c2 = await ctx.db.insert("clients", {
        firstName: "Anna",
        lastName: "Nowak",
        city: "Kraków",
        source: "manual",
        status: "active",
        createdBy: "opiekun@adkokna.pl",
      });

      const now = Date.now();
      await ctx.db.insert("orders", {
        clientId: c1,
        name: "Drzwi ALUx2 - Śpiewak",
        status: "kitting",
        statusChangedAt: now,
        documents: DEFAULT_DOCUMENTS,
        source: "manual",
        completionStartDate: now,
        completionEndDate: now + 5 * 86_400_000,
        profit: 45000,
        workDays: 3,
        createdBy: "opiekun@adkokna.pl",
      });
      await ctx.db.insert("orders", {
        clientId: c1,
        name: "Zlecenie zakończone (poza harmonogramem)",
        status: "completed",
        statusChangedAt: now,
        documents: DEFAULT_DOCUMENTS,
        source: "manual",
        createdBy: "opiekun@adkokna.pl",
      });
      await ctx.db.insert("orders", {
        clientId: c2,
        name: "Zlecenie innego klienta",
        status: "installation",
        statusChangedAt: now,
        documents: DEFAULT_DOCUMENTS,
        source: "manual",
        installationPhaseStartDate: now,
        installationPhaseEndDate: now + 2 * 86_400_000,
        createdBy: "opiekun@adkokna.pl",
      });

      return { client1Id: c1, client2Id: c2 };
    });

    // Utworzenie udostępnienia
    const created = await asStaff.mutation(api.clients.upsertScheduleShare, {
      clientId: client1Id,
      login: "Unostal",
      pin: "4821",
    });

    expect(created.token).toHaveLength(32);
    expect(created.login).toBe("Unostal");
    expect(created.isActive).toBe(true);

    // Lista aktywnych klientów powinna zawierać client1Id, ale nie client2Id
    const activeClientIds = await asStaff.query(
      api.clients.listActiveScheduleShareClientIds,
      {},
    );
    expect(activeClientIds).toContain(client1Id);
    expect(activeClientIds).not.toContain(client2Id);

    // Publiczne sprawdzenie tokena (nie ujawnia danych klienta)
    const publicInfo = await t.query(api.clients.getPublicScheduleShareInfo, {
      token: created.token,
    });
    expect(publicInfo).toEqual({ exists: true, isActive: true });

    // Błędny PIN / login zostają odrzucone
    await expect(
      t.mutation(api.clients.verifyClientScheduleAccess, {
        token: created.token,
        login: "unostal",
        pin: "0000",
      }),
    ).rejects.toThrow("Nieprawidłowy login lub PIN");

    const deniedSchedule = await t.query(api.clients.getSharedClientSchedule, {
      token: created.token,
      login: "unostal",
      pin: "0000",
    });
    expect(deniedSchedule).toBeNull();

    // Poprawny login (case-insensitive) i PIN
    const verified = await t.mutation(api.clients.verifyClientScheduleAccess, {
      token: created.token,
      login: "  unostal ",
      pin: "4821",
    });
    expect(verified).toEqual({ ok: true });

    const schedule = await t.query(api.clients.getSharedClientSchedule, {
      token: created.token,
      login: "unostal",
      pin: "4821",
    });

    expect(schedule).not.toBeNull();
    expect(schedule?.clientName).toBe("UNOSTAL Sp. z o.o.");
    expect(schedule?.orders).toHaveLength(1);
    expect(schedule?.orders[0].name).toBe("Drzwi ALUx2 - Śpiewak");
    // Brak danych wrażliwych
    expect("profit" in (schedule!.orders[0] as Record<string, unknown>)).toBe(false);
    expect("assignees" in (schedule!.orders[0] as Record<string, unknown>)).toBe(false);
  });

  test("obsługuje wyłączanie dostępu, regenerację tokena oraz usunięcie udostępnienia", async () => {
    const t = convexTest(schema);
    const { asStaff } = await setupStaffUser(t);

    const clientId = await t.run(async (ctx) => {
      return await ctx.db.insert("clients", {
        firstName: "Damian",
        lastName: "Wróbel",
        source: "manual",
        status: "active",
        createdBy: "opiekun@adkokna.pl",
      });
    });

    const first = await asStaff.mutation(api.clients.upsertScheduleShare, {
      clientId,
      login: "damian",
      pin: "1234",
    });

    // Wyłączenie dostępu
    await asStaff.mutation(api.clients.setScheduleShareActive, {
      clientId,
      isActive: false,
    });

    expect(
      await t.query(api.clients.getPublicScheduleShareInfo, { token: first.token }),
    ).toEqual({ exists: true, isActive: false });

    await expect(
      t.mutation(api.clients.verifyClientScheduleAccess, {
        token: first.token,
        login: "damian",
        pin: "1234",
      }),
    ).rejects.toThrow("nieaktywny");

    // Regeneracja tokena + nowy PIN (ponownie aktywuje dostęp)
    const rotated = await asStaff.mutation(api.clients.upsertScheduleShare, {
      clientId,
      login: "damian",
      pin: "9876",
      regenerateToken: true,
    });
    expect(rotated.token).not.toBe(first.token);

    // Stary token już nie działa
    expect(
      await t.query(api.clients.getPublicScheduleShareInfo, { token: first.token }),
    ).toEqual({ exists: false, isActive: false });

    // Nowy token + nowy PIN działa
    expect(
      await t.mutation(api.clients.verifyClientScheduleAccess, {
        token: rotated.token,
        login: "damian",
        pin: "9876",
      }),
    ).toEqual({ ok: true });

    // Usunięcie udostępnienia
    await asStaff.mutation(api.clients.deleteScheduleShare, { clientId });
    expect(
      await t.query(api.clients.getPublicScheduleShareInfo, { token: rotated.token }),
    ).toEqual({ exists: false, isActive: false });
  });
});
