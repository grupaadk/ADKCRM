import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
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

describe("Konfigurowalne etapy harmonogramu i widoczność dla klienta", () => {
  test("zwraca domyślne etapy bazowe i pozwala zarządzać słownikiem etapów", async () => {
    const t = convexTest(schema);
    const { asStaff } = await setupStaffUser(t);

    const initial = await asStaff.query(api.stageChecklists.listScheduleStages, {});
    expect(initial.map((s) => s.key)).toEqual(["kitting", "installation"]);
    expect(initial[0].clientAllowed).toBe(true);
    expect(initial[0].defaultClientVisible).toBe(true);

    // Dodanie etapu widocznego dla klienta
    const pomiar = await asStaff.mutation(api.stageChecklists.createScheduleStage, {
      label: "Pomiar",
      color: "#7c3aed",
      defaultDays: 1,
      clientAllowed: true,
      defaultClientVisible: true,
    });

    // Dodanie etapu wewnętrznego (niedostępnego dla klienta)
    const wewn = await asStaff.mutation(api.stageChecklists.createScheduleStage, {
      label: "Zamówienie szkła",
      color: "#ea580c",
      defaultDays: 4,
      clientAllowed: false,
      defaultClientVisible: true, // backend musi wymusić false
    });

    const listed = await asStaff.query(api.stageChecklists.listScheduleStages, {});
    expect(listed).toHaveLength(4);
    const wewnDef = listed.find((s) => s.key === wewn.key);
    expect(wewnDef?.clientAllowed).toBe(false);
    expect(wewnDef?.defaultClientVisible).toBe(false);

    // Próba usunięcia etapu bazowego rzuca błąd
    await expect(
      asStaff.mutation(api.stageChecklists.removeScheduleStage, {
        key: "kitting",
      }),
    ).rejects.toThrow("Nie można usunąć etapu bazowego");

    // Usunięcie nieużywanego etapu niestandardowego usuwa go fizycznie
    const rmRes = await asStaff.mutation(api.stageChecklists.removeScheduleStage, {
      key: pomiar.key,
    });
    expect(rmRes).toEqual({ archived: false, deleted: true });
  });

  test("egzekwuje etapy wewnętrzne oraz przełączanie widoczności per pasek (także dla Kompletacji i Montażu) w linku klienta", async () => {
    const t = convexTest(schema);
    const { asStaff } = await setupStaffUser(t);

    const now = Date.now();
    const DAY = 86_400_000;

    const { clientId, orderId } = await t.run(async (ctx) => {
      const cId = await ctx.db.insert("clients", {
        firstName: "Marek",
        lastName: "Nowak",
        clientType: "business",
        companyName: "WESKAD-BUD Sp. z o.o.",
        city: "Karolina",
        source: "manual",
        status: "active",
        createdBy: "opiekun@adkokna.pl",
      });

      const oId = await ctx.db.insert("orders", {
        clientId: cId,
        name: "Damian Wróbel",
        status: "kitting",
        statusChangedAt: now,
        documents: DEFAULT_DOCUMENTS,
        source: "manual",
        completionStartDate: now,
        completionEndDate: now + 2 * DAY,
        installationPhaseStartDate: now + 5 * DAY,
        installationPhaseEndDate: now + 7 * DAY,
        createdBy: "opiekun@adkokna.pl",
      });

      return { clientId: cId, orderId: oId };
    });

    const share = await asStaff.mutation(api.clients.upsertScheduleShare, {
      clientId,
      login: "weskad",
      pin: "1234",
    });

    // Etap dostępny dla klienta (domyślnie widoczny)
    const pomiar = await asStaff.mutation(api.stageChecklists.createScheduleStage, {
      label: "Pomiar",
      color: "#7c3aed",
      defaultDays: 1,
      clientAllowed: true,
      defaultClientVisible: true,
    });

    // Etap dostępny dla klienta (domyślnie ukryty)
    const odbior = await asStaff.mutation(api.stageChecklists.createScheduleStage, {
      label: "Odbiór techniczny",
      color: "#0891b2",
      defaultDays: 1,
      clientAllowed: true,
      defaultClientVisible: false,
    });

    // Etap wewnętrzny (niedostępny dla klienta)
    const wewn = await asStaff.mutation(api.stageChecklists.createScheduleStage, {
      label: "Rozliczenie podwykonawcy",
      color: "#ea580c",
      defaultDays: 2,
      clientAllowed: false,
      defaultClientVisible: false,
    });

    // Umieszczenie wszystkich trzech etapów na osi zlecenia
    await asStaff.mutation(api.stageChecklists.upsertOrderScheduleStage, {
      orderId,
      stageKey: pomiar.key,
      startDate: now - 3 * DAY,
      endDate: now - 2 * DAY,
    });
    await asStaff.mutation(api.stageChecklists.upsertOrderScheduleStage, {
      orderId,
      stageKey: odbior.key,
      startDate: now + 8 * DAY,
      endDate: now + 8 * DAY,
    });
    await asStaff.mutation(api.stageChecklists.upsertOrderScheduleStage, {
      orderId,
      stageKey: wewn.key,
      startDate: now + 9 * DAY,
      endDate: now + 10 * DAY,
    });

    // Próba włączenia widoczności dla etapu wewnętrznego musi zostać odrzucona
    await expect(
      asStaff.mutation(api.stageChecklists.setOrderScheduleStageVisibility, {
        orderId,
        stageKey: wewn.key,
        visibleToClient: true,
      }),
    ).rejects.toThrow("niedostępny dla klienta");

    // Domyślny stan u klienta: Kompletacja, Montaż, Pomiar (bez Odbioru i bez Wewnętrznego)
    const schedule1 = await t.query(api.clients.getSharedClientSchedule, {
      token: share.token,
      login: "weskad",
      pin: "1234",
    });
    expect(schedule1).not.toBeNull();
    expect(schedule1!.orders[0].stages.map((s) => s.label)).toEqual([
      "Kompletacja",
      "Montaż",
      "Pomiar",
    ]);
    expect(schedule1!.visibleLegend.map((l) => l.label)).toEqual([
      "Kompletacja",
      "Montaż",
      "Pomiar",
    ]);

    // Ukrycie etapu bazowego Kompletacja oraz odkrycie Odbioru technicznego na tym zleceniu
    await asStaff.mutation(api.stageChecklists.setOrderScheduleStageVisibility, {
      orderId,
      stageKey: "kitting",
      visibleToClient: false,
    });
    await asStaff.mutation(api.stageChecklists.setOrderScheduleStageVisibility, {
      orderId,
      stageKey: odbior.key,
      visibleToClient: true,
    });

    const schedule2 = await t.query(api.clients.getSharedClientSchedule, {
      token: share.token,
      login: "weskad",
      pin: "1234",
    });
    expect(schedule2!.orders[0].stages.map((s) => s.label)).toEqual([
      "Montaż",
      "Pomiar",
      "Odbiór techniczny",
    ]);
    expect(schedule2!.orders[0].completionStartDate).toBeUndefined();
    expect(schedule2!.orders[0].installationPhaseStartDate).toBe(now + 5 * DAY);
    expect(schedule2!.visibleLegend.map((l) => l.label)).toEqual([
      "Montaż",
      "Pomiar",
      "Odbiór techniczny",
    ]);

    // Usunięcie używanego etapu ze słownika powinno go zarchiwizować (nie usuwać fizycznie)
    const archiveRes = await asStaff.mutation(
      api.stageChecklists.removeScheduleStage,
      { key: pomiar.key },
    );
    expect(archiveRes).toEqual({ archived: true, deleted: false });
  });

  test("zapisuje status etapu i poufną notatkę wewnętrzną — klient widzi wyłącznie status etapu, nigdy notatkę", async () => {
    const t = convexTest(schema);
    const { asStaff } = await setupStaffUser(t);

    const now = Date.now();
    const DAY = 86_400_000;

    const { clientId, orderId } = await t.run(async (ctx) => {
      const cId = await ctx.db.insert("clients", {
        firstName: "Anna",
        lastName: "Kowalska",
        city: "Warszawa",
        source: "manual",
        status: "active",
        createdBy: "opiekun@adkokna.pl",
      });

      const oId = await ctx.db.insert("orders", {
        clientId: cId,
        name: "Brama i okna - Kowalska",
        status: "kitting",
        statusChangedAt: now,
        documents: DEFAULT_DOCUMENTS,
        source: "manual",
        completionStartDate: now,
        completionEndDate: now + 2 * DAY,
        createdBy: "opiekun@adkokna.pl",
      });

      return { clientId: cId, orderId: oId };
    });

    const share = await asStaff.mutation(api.clients.upsertScheduleShare, {
      clientId,
      login: "kowalska",
      pin: "5678",
    });

    await asStaff.mutation(
      api.stageChecklists.updateOrderScheduleStageDetails,
      {
        orderId,
        stageKey: "kitting",
        stageStatus: "in_progress",
        internalNote: "Brakuje 2 uszczelek — domówić z hurtowni (poufne)",
      },
    );

    // Admin widzi status etapu ORAZ notatkę wewnętrzną
    const adminOrders = await asStaff.query(api.orders.listForSchedule, {});
    const adminOrder = adminOrders.find((o) => o._id === orderId);
    const adminEntry = adminOrder?.scheduleStages.find(
      (s) => s.stageKey === "kitting",
    );
    expect(adminEntry?.stageStatus).toBe("in_progress");
    expect(adminEntry?.internalNote).toBe(
      "Brakuje 2 uszczelek — domówić z hurtowni (poufne)",
    );

    // Klient widzi WYŁĄCZNIE status etapu, bez klucza internalNote
    const clientSchedule = await t.query(api.clients.getSharedClientSchedule, {
      token: share.token,
      login: "kowalska",
      pin: "5678",
    });
    const clientStage = clientSchedule!.orders[0].stages[0];
    expect(clientStage.stageStatus).toBe("in_progress");
    expect("internalNote" in clientStage).toBe(false);

    // Potwierdzenie zakończenia etapu zapisuje completedAt i completedBy
    const confirmRes = await asStaff.mutation(
      api.stageChecklists.updateOrderScheduleStageDetails,
      {
        orderId,
        stageKey: "kitting",
        stageStatus: "completed",
      },
    );
    expect(typeof confirmRes.completedAt).toBe("number");

    const adminCompleted = (await asStaff.query(api.orders.listForSchedule, {}))
      .find((o) => o._id === orderId)
      ?.scheduleStages.find((s) => s.stageKey === "kitting");
    expect(adminCompleted?.stageStatus).toBe("completed");
    expect(typeof adminCompleted?.completedAt).toBe("number");
    expect(adminCompleted?.completedBy).toBe("opiekun@adkokna.pl");

    // Klient widzi stageStatus + completedAt, ale nigdy completedBy ani internalNote
    const clientCompletedSchedule = await t.query(
      api.clients.getSharedClientSchedule,
      {
        token: share.token,
        login: "kowalska",
        pin: "5678",
      },
    );
    const clientCompletedStage = clientCompletedSchedule!.orders[0].stages[0];
    expect(clientCompletedStage.stageStatus).toBe("completed");
    expect(typeof clientCompletedStage.completedAt).toBe("number");
    expect("completedBy" in clientCompletedStage).toBe(false);
    expect("internalNote" in clientCompletedStage).toBe(false);

    // Wyczyszczenie (cofnięcie) statusu i notatki czyści także completedAt i completedBy
    await asStaff.mutation(
      api.stageChecklists.updateOrderScheduleStageDetails,
      {
        orderId,
        stageKey: "kitting",
        stageStatus: null,
        internalNote: null,
      },
    );

    const adminOrdersAfter = await asStaff.query(api.orders.listForSchedule, {});
    const adminEntryAfter = adminOrdersAfter
      .find((o) => o._id === orderId)
      ?.scheduleStages.find((s) => s.stageKey === "kitting");
    expect(adminEntryAfter?.stageStatus).toBeUndefined();
    expect(adminEntryAfter?.internalNote).toBeUndefined();
    expect(adminEntryAfter?.completedAt).toBeUndefined();
    expect(adminEntryAfter?.completedBy).toBeUndefined();
  });

  test("globalna lista statusów etapów jest pusta na start, użytkownik może dodawać i usuwać własne statusy", async () => {
    const t = convexTest(schema);
    const { asStaff } = await setupStaffUser(t);

    // Pusta lista na start
    const initial = await asStaff.query(
      api.stageChecklists.listScheduleStageStatuses,
      {},
    );
    expect(initial).toEqual([]);

    // Dodanie dwóch globalnych statusów
    const s1 = await asStaff.mutation(
      api.stageChecklists.createScheduleStageStatus,
      { label: "Czeka na szybę", color: "#d97706" },
    );
    const s2 = await asStaff.mutation(
      api.stageChecklists.createScheduleStageStatus,
      { label: "W lakierni", color: "#7c3aed" },
    );

    expect(s1.key).toBe("czeka_na_szybe");
    expect(s2.key).toBe("w_lakierni");

    const afterCreate = await asStaff.query(
      api.stageChecklists.listScheduleStageStatuses,
      {},
    );
    expect(afterCreate).toHaveLength(2);
    expect(afterCreate.map((s) => s.label)).toEqual([
      "Czeka na szybę",
      "W lakierni",
    ]);

    // Usunięcie pierwszego statusu
    await asStaff.mutation(api.stageChecklists.deleteScheduleStageStatus, {
      id: s1._id,
    });
    const afterDelete = await asStaff.query(
      api.stageChecklists.listScheduleStageStatuses,
      {},
    );
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].key).toBe("w_lakierni");
  });
});
