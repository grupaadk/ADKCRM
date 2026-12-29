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

  test("konfigurowalny filtr statusów (showInSchedule) steruje widocznością zleceń w listForSchedule i getSharedClientSchedule", async () => {
    const t = convexTest(schema);
    const { asStaff } = await setupStaffUser(t);

    // 1. Zapisujemy rejestr z dwoma własnymi statusami bez jawnego showInSchedule (fallback domyślny)
    const baseStatuses = await asStaff.query(api.crmConfig.listStatuses, {});
    const statusesWithCustom = [
      ...baseStatuses.map((s) => ({
        key: s.key,
        label: s.label,
        color: s.color,
        sortOrder: s.sortOrder,
        hidden: s.hidden,
        isCore: s.isCore,
        kind: s.kind,
      })),
      {
        key: "custom_do_potwierdzenia",
        label: "Do potwierdzenia terminu",
        color: "#10b981",
        sortOrder: baseStatuses.length,
        hidden: false,
        isCore: false,
        kind: "order" as const,
      },
      {
        key: "custom_oczekuje_montaz",
        label: "Oczekuje na montaż",
        color: "#4d7c0f",
        sortOrder: baseStatuses.length + 1,
        hidden: false,
        isCore: false,
        kind: "order" as const,
      },
    ];
    await asStaff.mutation(api.crmConfig.saveStatuses, {
      statuses: statusesWithCustom,
    });

    const { clientId, orderIds } = await t.run(async (ctx) => {
      const cId = await ctx.db.insert("clients", {
        firstName: "Jan",
        lastName: "Nowak",
        city: "Warszawa",
        source: "manual",
        status: "active",
        createdBy: "opiekun@adkokna.pl",
      });
      const mkOrder = (status: string, name: string) =>
        ctx.db.insert("orders", {
          clientId: cId,
          name,
          services: ["Okna"],
          status,
          documents: DEFAULT_DOCUMENTS,
          source: "manual",
          createdBy: "opiekun@adkokna.pl",
          completionStartDate: Date.UTC(2026, 6, 1),
          completionEndDate: Date.UTC(2026, 6, 3),
        });
      const oLead = await mkOrder("lead", "Zlecenie Lead");
      const oContract = await mkOrder("contract", "Zlecenie Umowa");
      const oConfirm = await mkOrder("custom_do_potwierdzenia", "Zlecenie Do potwierdzenia");
      const oKitting = await mkOrder("kitting", "Zlecenie Kompletacja");
      const oWaiting = await mkOrder("custom_oczekuje_montaz", "Zlecenie Oczekuje");
      const oInstall = await mkOrder("installation", "Zlecenie Montaż");
      return {
        clientId: cId,
        orderIds: { oLead, oContract, oConfirm, oKitting, oWaiting, oInstall },
      };
    });

    const share = await asStaff.mutation(api.clients.upsertScheduleShare, {
      clientId,
      login: "nowak",
      pin: "1234",
    });

    // Domyślnie: Do potwierdzenia, Kompletacja, Oczekuje na montaż, Montaż
    const initialSchedule = await asStaff.query(api.orders.listForSchedule, {});
    const initialIds = initialSchedule.map((o) => o._id);
    expect(initialIds).toContain(orderIds.oConfirm);
    expect(initialIds).toContain(orderIds.oKitting);
    expect(initialIds).toContain(orderIds.oWaiting);
    expect(initialIds).toContain(orderIds.oInstall);
    expect(initialIds).not.toContain(orderIds.oLead);
    expect(initialIds).not.toContain(orderIds.oContract);

    const confirmEntry = initialSchedule.find((o) => o._id === orderIds.oConfirm);
    expect(confirmEntry?.statusLabel).toBe("Do potwierdzenia terminu");
    expect(confirmEntry?.statusColor).toBe("#10b981");
    expect(confirmEntry?.stageKey).toBeNull();

    const initialClientSchedule = await t.query(
      api.clients.getSharedClientSchedule,
      { token: share.token, login: "nowak", pin: "1234" },
    );
    const initialClientOrderIds = initialClientSchedule!.orders.map((o) => o._id);
    expect(initialClientOrderIds).toContain(orderIds.oConfirm);
    expect(initialClientOrderIds).toContain(orderIds.oWaiting);
    expect(initialClientOrderIds).toContain(orderIds.oKitting);
    expect(initialClientOrderIds).toContain(orderIds.oInstall);
    expect(initialClientOrderIds).not.toContain(orderIds.oContract);

    // 2. Jawne przełączenie showInSchedule: włączamy contract, wyłączamy kitting, próbujemy włączyć opportunity (lead)
    const currentStatuses = await asStaff.query(api.crmConfig.listStatuses, {});
    await asStaff.mutation(api.crmConfig.saveStatuses, {
      statuses: currentStatuses.map((s) => {
        if (s.key === "contract") return { ...s, showInSchedule: true };
        if (s.key === "kitting") return { ...s, showInSchedule: false };
        if (s.key === "lead") return { ...s, showInSchedule: true };
        return s;
      }),
    });

    const updatedSchedule = await asStaff.query(api.orders.listForSchedule, {});
    const updatedIds = updatedSchedule.map((o) => o._id);
    expect(updatedIds).toContain(orderIds.oContract);
    expect(updatedIds).toContain(orderIds.oConfirm);
    expect(updatedIds).toContain(orderIds.oWaiting);
    expect(updatedIds).toContain(orderIds.oInstall);
    expect(updatedIds).not.toContain(orderIds.oKitting);
    expect(updatedIds).not.toContain(orderIds.oLead);

    const updatedClientSchedule = await t.query(
      api.clients.getSharedClientSchedule,
      { token: share.token, login: "nowak", pin: "1234" },
    );
    const updatedClientOrderIds = updatedClientSchedule!.orders.map((o) => o._id);
    expect(updatedClientOrderIds).toContain(orderIds.oContract);
    expect(updatedClientOrderIds).not.toContain(orderIds.oKitting);
    expect(updatedClientOrderIds).not.toContain(orderIds.oLead);
  });

  test("przypisanie osoby do etapu zwraca pełne dane (imię, nazwisko, telefon) w listForSchedule oraz getSharedClientSchedule", async () => {
    const t = convexTest(schema);
    const { asStaff } = await setupStaffUser(t);

    const { assigneeId, clientId, orderId } = await t.run(async (ctx) => {
      const uId = await ctx.db.insert("users", {
        email: "jan.kowalski@adkokna.pl",
        firstName: "Jan",
        lastName: "Kowalski",
        displayName: "Janek",
        phone: "+48 600 123 456",
        color: "#0284c7",
        role: "sales",
        isActive: true,
      });
      const cId = await ctx.db.insert("clients", {
        firstName: "Marek",
        lastName: "Zieliński",
        city: "Kraków",
        source: "manual",
        status: "active",
        createdBy: "opiekun@adkokna.pl",
      });
      const oId = await ctx.db.insert("orders", {
        clientId: cId,
        name: "Zlecenie Testowe",
        services: ["Okna"],
        status: "installation",
        documents: DEFAULT_DOCUMENTS,
        source: "manual",
        createdBy: "opiekun@adkokna.pl",
        installationPhaseStartDate: Date.UTC(2026, 7, 10),
        installationPhaseEndDate: Date.UTC(2026, 7, 12),
      });
      return { assigneeId: uId, clientId: cId, orderId: oId };
    });

    const share = await asStaff.mutation(api.clients.upsertScheduleShare, {
      clientId,
      login: "zielinski",
      pin: "4321",
    });

    await asStaff.mutation(
      api.stageChecklists.updateOrderScheduleStageDetails,
      {
        orderId,
        stageKey: "installation",
        assignedUserId: assigneeId,
      },
    );

    const adminOrders = await asStaff.query(api.orders.listForSchedule, {});
    const adminStage = adminOrders
      .find((o) => o._id === orderId)
      ?.scheduleStages.find((s) => s.stageKey === "installation");
    expect(adminStage?.assignedUserId).toBe(assigneeId);
    expect(adminStage?.assignedUser?.fullName).toBe("Jan Kowalski");
    expect(adminStage?.assignedUser?.phone).toBe("+48 600 123 456");

    const clientSchedule = await t.query(api.clients.getSharedClientSchedule, {
      token: share.token,
      login: "zielinski",
      pin: "4321",
    });
    const clientStage = clientSchedule!.orders[0].stages.find(
      (s) => s.key === "installation",
    );
    expect(clientStage?.assignedUser?.fullName).toBe("Jan Kowalski");
    expect(clientStage?.assignedUser?.phone).toBe("+48 600 123 456");
    expect(clientStage?.assignedUser?.email).toBe("jan.kowalski@adkokna.pl");
  });
});
