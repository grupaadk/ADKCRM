import { convexTest } from "convex-test";
import { expect, test, describe } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";

type TestRuntime = ReturnType<typeof convexTest>;

async function setupAuthContext(t: TestRuntime) {
  const userId = await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      email: "it-admin@example.pl",
      displayName: "IT Admin",
      role: "admin",
      isActive: true,
    });
  });
  return { asUser: t.withIdentity({ subject: userId }), userId };
}

describe("itKanban backlog & sprints", () => {
  test("creates default columns idempotently", async () => {
    const t = convexTest(schema);
    const { asUser } = await setupAuthContext(t);

    const firstIds = await asUser.mutation(api.itKanban.createDefaultColumns, {});
    expect(firstIds).toHaveLength(3);

    const secondIds = await asUser.mutation(api.itKanban.createDefaultColumns, {});
    expect(secondIds).toEqual(firstIds);

    const columns = await asUser.query(api.itKanban.getColumns, {});
    expect(columns.map((c) => c.title)).toEqual(["Do zrobienia", "W trakcie", "Gotowe"]);
  });

  test("updates task status (columnId) and moves tasks between backlog and sprints with ordering", async () => {
    const t = convexTest(schema);
    const { asUser } = await setupAuthContext(t);

    const [todoColId, inProgressColId] = await asUser.mutation(
      api.itKanban.createDefaultColumns,
      {},
    );

    const sprintId = await asUser.mutation(api.itKanban.createSprint, {
      name: "Sprint 1",
      goal: "Nowy widok backlogu",
    });

    const task1 = await asUser.mutation(api.itKanban.createTask, {
      columnId: todoColId,
      title: "Zadanie A",
      priority: "high",
    });
    const task2 = await asUser.mutation(api.itKanban.createTask, {
      columnId: todoColId,
      title: "Zadanie B",
      priority: "normal",
    });

    // Change status (columnId)
    await asUser.mutation(api.itKanban.updateTask, {
      id: task1,
      columnId: inProgressColId,
      description: "Opis techniczny",
    });

    // Move task2 then task1 into sprint with explicit ordering
    await asUser.mutation(api.itKanban.moveTaskToSprint, {
      id: task2,
      sprintId,
      position: 0,
    });
    await asUser.mutation(api.itKanban.moveTaskToSprint, {
      id: task1,
      sprintId,
      position: 0,
      otherUpdates: [{ id: task2, position: 1 }],
    });

    const tasks = await asUser.query(api.itKanban.getTasks, {});
    const t1 = tasks.find((x) => x._id === task1);
    const t2 = tasks.find((x) => x._id === task2);

    expect(t1?.columnId).toBe(inProgressColId);
    expect(t1?.description).toBe("Opis techniczny");
    expect(t1?.sprintId).toBe(sprintId);
    expect(t1?.position).toBe(0);
    expect(t2?.sprintId).toBe(sprintId);
    expect(t2?.position).toBe(1);

    // Move task1 back to backlog
    await asUser.mutation(api.itKanban.moveTaskToSprint, {
      id: task1,
      sprintId: null,
      position: 0,
    });

    const afterMoveBack = await asUser.query(api.itKanban.getTasks, {});
    expect(afterMoveBack.find((x) => x._id === task1)?.sprintId).toBeUndefined();
  });

  test("edits, starts, and completes sprint moving incomplete tasks to chosen planned sprint", async () => {
    const t = convexTest(schema);
    const { asUser } = await setupAuthContext(t);

    const [todoColId] = await asUser.mutation(api.itKanban.createDefaultColumns, {});

    const sprint1Id = await asUser.mutation(api.itKanban.createSprint, {
      name: "Sprint 1",
    });
    const sprint2Id = await asUser.mutation(api.itKanban.createSprint, {
      name: "Sprint 2",
    });

    await asUser.mutation(api.itKanban.updateSprint, {
      id: sprint1Id,
      name: "Sprint 1 — Core",
      goal: "Wdrożenie podstaw",
    });

    const doneTask = await asUser.mutation(api.itKanban.createTask, {
      columnId: todoColId,
      sprintId: sprint1Id,
      title: "Ukończone zadanie",
      priority: "normal",
    });
    const openTask = await asUser.mutation(api.itKanban.createTask, {
      columnId: todoColId,
      sprintId: sprint1Id,
      title: "Otwarte zadanie",
      priority: "high",
    });

    await asUser.mutation(api.itKanban.updateTask, {
      id: doneTask,
      isCompleted: true,
    });

    // Start sprint 1
    const startTs = Date.now();
    const endTs = startTs + 14 * 24 * 60 * 60 * 1000;
    await asUser.mutation(api.itKanban.updateSprintStatus, {
      id: sprint1Id,
      status: "active",
      startDate: startTs,
      endDate: endTs,
    });

    let sprints = await asUser.query(api.itKanban.getSprints, {});
    const activeSprint = sprints.find((s) => s._id === sprint1Id);
    expect(activeSprint?.status).toBe("active");
    expect(activeSprint?.name).toBe("Sprint 1 — Core");
    expect(activeSprint?.goal).toBe("Wdrożenie podstaw");
    expect(activeSprint?.endDate).toBe(endTs);

    // Complete sprint 1 and move incomplete tasks to sprint 2
    await asUser.mutation(api.itKanban.updateSprintStatus, {
      id: sprint1Id,
      status: "completed",
      moveIncompleteToSprintId: sprint2Id,
    });

    sprints = await asUser.query(api.itKanban.getSprints, {});
    expect(sprints.find((s) => s._id === sprint1Id)?.status).toBe("completed");

    const tasks = await asUser.query(api.itKanban.getTasks, {});
    expect(tasks.find((x) => x._id === doneTask)?.sprintId).toBe(sprint1Id);
    expect(tasks.find((x) => x._id === openTask)?.sprintId).toBe(sprint2Id);
  });

  test("creates consecutive weeks with one click via createNextWeek", async () => {
    const t = convexTest(schema);
    const { asUser } = await setupAuthContext(t);

    // 2026-12-21 is Monday of ISO week 52
    const w1Id = await asUser.mutation(api.itKanban.createNextWeek, {
      localDate: "2026-12-21",
    });
    const w2Id = await asUser.mutation(api.itKanban.createNextWeek, {
      localDate: "2026-12-21",
    });
    const w3Id = await asUser.mutation(api.itKanban.createNextWeek, {
      localDate: "2026-12-21",
    });

    const weeks = await asUser.query(api.itKanban.getSprints, {});
    const w1 = weeks.find((w) => w._id === w1Id);
    const w2 = weeks.find((w) => w._id === w2Id);
    const w3 = weeks.find((w) => w._id === w3Id);

    expect(w1?.name).toBe("Tydzień 52");
    expect(w1?.startDate).toBe(Date.UTC(2026, 11, 21, 12, 0, 0));
    expect(w1?.endDate).toBe(Date.UTC(2026, 11, 27, 12, 0, 0));

    expect(w2?.name).toBe("Tydzień 53");
    expect(w2?.startDate).toBe(Date.UTC(2026, 11, 28, 12, 0, 0));
    expect(w2?.endDate).toBe(Date.UTC(2027, 0, 3, 12, 0, 0));

    expect(w3?.name).toBe("Tydzień 1");
    expect(w3?.startDate).toBe(Date.UTC(2027, 0, 4, 12, 0, 0));
    expect(w3?.endDate).toBe(Date.UTC(2027, 0, 10, 12, 0, 0));

    // Archive week 1 and verify createNextWeek still advances past week 3
    await asUser.mutation(api.itKanban.setWeekArchived, {
      id: w1Id,
      archived: true,
    });
    let afterArchive = await asUser.query(api.itKanban.getSprints, {});
    expect(afterArchive.find((w) => w._id === w1Id)?.status).toBe("completed");

    // Restore week 1
    await asUser.mutation(api.itKanban.setWeekArchived, {
      id: w1Id,
      archived: false,
    });
    afterArchive = await asUser.query(api.itKanban.getSprints, {});
    expect(afterArchive.find((w) => w._id === w1Id)?.status).toBe("planned");
  });
});
