import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import {
  formatClientFolderName,
  resolveBillingIdentity,
} from "../lib/clientIdentity";

type TestRuntime = ReturnType<typeof convexTest>;

async function setupAuthContext(t: TestRuntime) {
  const userId = await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      email: "admin@example.pl",
      displayName: "Admin User",
      role: "admin",
      isActive: true,
    });
  });
  return { asUser: t.withIdentity({ subject: userId }) };
}

describe("clientIdentity helpers", () => {
  test("formatClientFolderName uses Nazwisko_Imię for individual clients", () => {
    expect(
      formatClientFolderName({
        clientType: "individual",
        firstName: "Jan",
        lastName: "Kowalski",
      }),
    ).toBe("Kowalski_Jan");
  });

  test("formatClientFolderName uses sanitized companyName for business clients", () => {
    expect(
      formatClientFolderName({
        clientType: "business",
        firstName: "Jan",
        lastName: "Kowalski",
        companyName: "ACME / Sp. z o.o.",
      }),
    ).toBe("ACME Sp. z o.o.");
  });

  test("formatClientFolderName falls back to Nazwisko_Imię when business has no companyName", () => {
    expect(
      formatClientFolderName({
        clientType: "business",
        firstName: "Jan",
        lastName: "Kowalski",
        companyName: "   ",
      }),
    ).toBe("Kowalski_Jan");
  });

  test("resolveBillingIdentity prefers order billingOverride over client", () => {
    const client = {
      clientType: "individual" as const,
      firstName: "Jan",
      lastName: "Kowalski",
      email: "jan@example.pl",
      street: "Domowa",
      buildingNumber: "1",
      postalCode: "00-001",
      city: "Warszawa",
    };

    const resolved = resolveBillingIdentity(client, {
      billingOverride: {
        clientType: "business",
        companyName: "Kowalski Budownictwo Sp. z o.o.",
        nip: "5210082546",
        street: "Firmowa",
        buildingNumber: "10",
        postalCode: "02-002",
        city: "Kraków",
      },
    });

    expect(resolved.isBusiness).toBe(true);
    expect(resolved.isOverridden).toBe(true);
    expect(resolved.displayName).toBe("Kowalski Budownictwo Sp. z o.o.");
    expect(resolved.nip).toBe("5210082546");
    expect(resolved.street).toBe("Firmowa");
    expect(resolved.city).toBe("Kraków");
    expect(resolved.email).toBe("jan@example.pl");
  });

  test("resolveBillingIdentity ignores leftover companyName/nip when clientType is individual", () => {
    const resolved = resolveBillingIdentity({
      clientType: "individual",
      firstName: "Anna",
      lastName: "Nowak",
      companyName: "Stara Firma Sp. z o.o.",
      nip: "5210082546",
    });

    expect(resolved.isBusiness).toBe(false);
    expect(resolved.companyName).toBeUndefined();
    expect(resolved.displayName).toBe("Anna Nowak");
  });
});

describe("client type change & order billingOverride mutations", () => {
  test("clients.update logs client_type_changed when switching individual -> business -> individual", async () => {
    const t = convexTest(schema);
    const { asUser } = await setupAuthContext(t);

    const clientId = await asUser.mutation(api.clients.create, {
      clientType: "individual",
      firstName: "Jan",
      lastName: "Kowalski",
    });

    await asUser.mutation(api.clients.update, {
      clientId,
      clientType: "business",
      companyName: "Janex Sp. z o.o.",
      nip: "5210082546",
    });

    await asUser.mutation(api.clients.update, {
      clientId,
      clientType: "individual",
    });

    const events = await t.run(async (ctx) => {
      return await ctx.db
        .query("clientEvents")
        .withIndex("by_client_and_type", (q) =>
          q.eq("clientId", clientId).eq("type", "client_type_changed"),
        )
        .collect();
    });

    expect(events).toHaveLength(2);
    expect(events[0].details).toMatchObject({
      from: "individual",
      to: "business",
      oldFolderName: "Kowalski_Jan",
      newFolderName: "Janex Sp. z o.o.",
    });
    expect(events[1].details).toMatchObject({
      from: "business",
      to: "individual",
      oldFolderName: "Janex Sp. z o.o.",
      newFolderName: "Kowalski_Jan",
    });
  });

  test("orders.updateBillingOverride sets and clears override without modifying client", async () => {
    const t = convexTest(schema);
    const { asUser } = await setupAuthContext(t);

    const clientId = await asUser.mutation(api.clients.create, {
      clientType: "individual",
      firstName: "Piotr",
      lastName: "Zieliński",
    });

    const orderId = await asUser.mutation(api.orders.create, {
      clientId,
    });

    await expect(
      asUser.mutation(api.orders.updateBillingOverride, {
        orderId,
        billingOverride: { clientType: "business", companyName: "   " },
      }),
    ).rejects.toThrow("Nazwa firmy jest wymagana");

    await asUser.mutation(api.orders.updateBillingOverride, {
      orderId,
      billingOverride: {
        clientType: "business",
        companyName: "Zieliński Tech",
        nip: "5210082546",
      },
    });

    const orderAfterSet = await asUser.query(api.orders.getById, { orderId });
    const clientAfterSet = await asUser.query(api.clients.getById, { clientId });
    expect(orderAfterSet?.billingOverride).toMatchObject({
      clientType: "business",
      companyName: "Zieliński Tech",
      nip: "5210082546",
    });
    expect(clientAfterSet?.clientType).toBe("individual");

    await asUser.mutation(api.orders.updateBillingOverride, {
      orderId,
      billingOverride: null,
    });

    const orderAfterClear = await asUser.query(api.orders.getById, { orderId });
    expect(orderAfterClear?.billingOverride).toBeUndefined();
  });
});
