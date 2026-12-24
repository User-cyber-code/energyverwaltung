import { beforeAll, describe, expect, it } from "vitest";
import { matches, searchPortal } from "@/frontend/search";
import type { PortalSnapshot } from "@/shared/domain";
import { createTestApp, type TestApp } from "./helpers";

describe("search", () => {
  let app: TestApp;
  let customer: PortalSnapshot;
  beforeAll(async () => {
    app = await createTestApp();
    customer = await app.services.portal.snapshot(await app.as("customer"));
  });

  it("finds a meter by its number, with or without separators, by street and by provider", () => {
    const [contract] = customer.contracts;
    const found = (query: string) => searchPortal(customer, query).some((hit) => hit.kind === "contract" && hit.record.id === contract.id);
    expect(found(contract.meter)).toBe(true);
    expect(found(contract.meter.replace(/[\s.-]/g, "").toLowerCase())).toBe(true);
    expect(found(`${contract.address.split(" ")[0]} ${contract.provider}`)).toBe(true);
    expect(matches("31415926", "31 415 926")).toBe(true);
  });

  it("finds locations and bills, and nothing for an empty or unknown query", () => {
    expect(searchPortal(customer, customer.locations[0].name).some((hit) => hit.kind === "location")).toBe(true);
    expect(searchPortal(customer, customer.invoices[0].file).some((hit) => hit.kind === "invoice")).toBe(true);
    expect(searchPortal(customer, "  ")).toEqual([]);
    expect(searchPortal(customer, "gibt-es-nicht")).toEqual([]);
  });

  it("finds customers for LORE only", async () => {
    const lore = await app.services.portal.snapshot(await app.as("service"));
    const { name } = lore.customers[0];
    expect(searchPortal(lore, name).some((hit) => hit.kind === "customer")).toBe(true);
    expect(searchPortal(customer, name).some((hit) => hit.kind === "customer")).toBe(false);
  });
});
