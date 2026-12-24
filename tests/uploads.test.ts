/** Uploaded bills and photos: stored with the right contract, and removable without leftovers. */
import { eq } from "drizzle-orm";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { invoices, storedFiles } from "@/server/db/schema";
import { contractOfBill, entityOfBill } from "@/shared/billMatch";
import { createTestApp, type TestApp } from "./helpers";

const PHOTO = { name: "rechnung.jpg", mediaType: "image/jpeg", bytes: new Uint8Array(readFileSync(path.join(__dirname, "fixtures", "samples", "schlussrechnung-seite-2.jpg"))) };

let app: TestApp;
beforeEach(async () => { app = await createTestApp(); });
const snapshot = async () => app.services.portal.snapshot(await app.as("customer"));

/** Imports a bill of the first demo contract (fields may differ) with its file. */
async function importBill(change: Record<string, string> = {}) {
  const customer = await app.as("customer");
  const { fileName, data } = await app.services.ai.analyzeInvoice(customer, null, "new");
  const [contract] = (await snapshot()).contracts;
  const fields = { ...data, meter: contract.meter, reading: "50.000 kWh", readingDate: "01.12.2025", ...change };
  await app.services.ai.importInvoice(customer, { fileName, data: fields }, PHOTO);
  return { customer, contract, bill: (await snapshot()).invoices.at(-1)! };
}

describe("bill upload", () => {
  it("stores the compressed file with the contract of the meter, whatever building the bill names", async () => {
    const { customer, contract, bill } = await importBill({ site: "Haus irgendwo" });
    expect(bill).toMatchObject({ contractId: contract.id, site: contract.site });
    expect(bill.files).toHaveLength(1);
    expect(bill.files[0].storedBytes).toBeLessThan(PHOTO.bytes.length);
    expect((await app.services.readings.file(customer, bill.files[0].id)).mediaType).toBe("image/webp");
  });

  it("deletes the bill with file and reading; the contract stays", async () => {
    const { customer, contract, bill } = await importBill();
    const own = async () => (await snapshot()).readings.filter((r) => r.contractId === contract.id && r.source === "rechnung" && r.value === 50000);
    expect(await own()).toHaveLength(1);

    const reader = await app.as("customer", "Leser");
    await expect(app.services.invoices.remove(reader, bill.id)).rejects.toMatchObject({ status: 403 });
    await expect(app.services.invoices.remove({ ...customer, tenantId: 9999 }, bill.id)).rejects.toMatchObject({ status: 404 });

    await app.services.invoices.remove(customer, bill.id);
    expect(await own()).toHaveLength(0);
    expect(await app.db.select().from(storedFiles).where(eq(storedFiles.id, bill.files[0].id))).toHaveLength(0);
    const after = await snapshot();
    expect(after.invoices.some((invoice) => invoice.id === bill.id)).toBe(false);
    expect(after.contracts.some((c) => c.id === contract.id)).toBe(true);
  });

  it("keeps the bill when only its contract is deleted", async () => {
    const { customer, contract, bill } = await importBill();
    await app.services.contracts.remove(customer, contract.id);
    expect((await snapshot()).invoices.find((invoice) => invoice.id === bill.id)).toMatchObject({ contractId: null, files: [{ id: bill.files[0].id }] });
    expect(await app.db.select().from(invoices).where(eq(invoices.id, bill.id))).toHaveLength(1);
  });

  it("refuses a bill without meter number that fits no contract", async () => {
    await expect(importBill({ meter: "", malo: "", address: "Nirgendwo 1, Kassel" })).rejects.toThrow("Kein passender Vertrag");
  });
});

describe("company of a bill", () => {
  it("comes from the contract when the document names nobody; nothing new is created", async () => {
    const before = (await snapshot()).entities;
    const { contract } = await importBill({ companyName: "" });
    const after = (await snapshot()).entities;
    expect(after.map((e) => e.name)).toEqual(before.map((e) => e.name));
    expect(entityOfBill("", contract, after)?.sites).toContain(contract.site);
  });

  it("is asked for only when a new contract could belong to several companies", async () => {
    await expect(importBill({ companyName: "", meter: "1NEU0001" })).rejects.toThrow("wem die Rechnung gehört");
    expect(entityOfBill("", undefined, [{ name: "Einzige GmbH", sites: [] }])?.name).toBe("Einzige GmbH");
  });

  it("accepts the contract chosen by hand, but never one of another customer", async () => {
    const customer = await app.as("customer");
    const { fileName, data } = await app.services.ai.analyzeInvoice(customer, null, "new");
    const chosen = (await snapshot()).contracts[3];
    await app.services.ai.importInvoice(customer, { fileName, data, contractId: chosen.id });
    expect((await snapshot()).invoices.at(-1)?.contractId).toBe(chosen.id);
    await expect(app.services.ai.importInvoice(customer, { fileName, data, contractId: 99999 })).rejects.toMatchObject({ status: 404 });
  });
});

describe("estimated reading on a bill", () => {
  it("keeps the kind; the admin or LORE checks it and closes the bill, others cannot", async () => {
    const service = await app.as("service");
    const { fileName, data } = await app.services.ai.analyzeInvoice(service, null, "existing");
    await app.services.ai.importInvoice(service, { fileName, data: { ...data, readingKind: "geschaetzt" } }, PHOTO);
    const state = async () => {
      const s = await snapshot();
      const bill = s.invoices.at(-1)!;
      return { bill, reading: s.readings.find((r) => r.fileUrl === `/api/files/${bill.files[0].id}`)! };
    };
    const { reading, bill } = await state();
    expect(bill.state).toBe("In Prüfung"); // even though LORE uploaded it
    expect(reading).toMatchObject({ kind: "geschaetzt", isEstimate: true, checkedOn: null });

    const input = { kind: "netzbetreiber" as const, value: reading.value + 5, billCorrect: false };
    await expect(app.services.readings.check(await app.as("customer"), reading.id, input)).rejects.toMatchObject({ status: 403 });
    await app.services.readings.check(service, reading.id, input);
    expect((await state()).bill.state).toBe("In Prüfung");
    await app.services.readings.check({ ...(await app.as("customer")), accessMode: "admin" }, reading.id, { ...input, billCorrect: true });
    const done = await state();
    expect(done.bill.state).toBe("Geprüft");
    expect(done.reading).toMatchObject({ kind: "netzbetreiber", isEstimate: false, value: reading.value + 5 });
    expect(done.reading.checkedOn).not.toBeNull();
  });

  it("stores a plain meter photo as photo, not as a bill", async () => {
    const bills = (await snapshot()).invoices.length;
    const { contract } = await importBill({ readingKind: "foto", companyName: "" });
    const after = await snapshot();
    expect(after.invoices).toHaveLength(bills);
    expect(after.readings.find((r) => r.contractId === contract.id && r.source === "foto")).toMatchObject({ value: 50000, kind: "foto" });
  });
});

describe("photo upload", () => {
  it("replaces the photo of the same day and deletes reading and photo together", async () => {
    const customer = await app.as("customer");
    const contractId = (await snapshot()).contracts[0].id;
    const photos = () => app.db.select({ id: storedFiles.id }).from(storedFiles).where(eq(storedFiles.kind, "meter_photo"));
    const before = (await photos()).length;
    const upload = () => app.services.readings.recordPhoto(customer, PHOTO, { contractId, confirmed: "true" });
    await upload();
    const outcome = await upload();
    expect(await photos()).toHaveLength(before + 1);

    if (outcome.status !== "saved") throw new Error(outcome.status);
    await expect(app.services.readings.remove(await app.as("customer", "Leser"), outcome.reading.id)).rejects.toMatchObject({ status: 403 });
    await app.services.readings.remove(customer, outcome.reading.id);
    expect(await photos()).toHaveLength(before);
    expect((await snapshot()).readings.some((r) => r.id === outcome.reading.id)).toBe(false);
  });
});

describe("contractOfBill", () => {
  const contract = (id: number, change: object) => ({ id, meter: `M${id}`, malo: "", address: "Musterstraße 3, Kassel", site: `Haus ${id}`, type: "Strom", ...change });
  const bill = { meter: "", malo: "", address: "Musterstr. 3, 34117 Kassel", type: "Strom", companyName: "Erika Muster" };
  const entities = [{ name: "Erika Muster", sites: ["Haus 2"] }];

  it("uses meter, then MaLo, then address with type and name – and never guesses", () => {
    const rows = [contract(1, { malo: "51234567890" }), contract(2, {}), contract(3, { type: "Gas" })];
    expect(contractOfBill({ ...bill, meter: "m 3" }, rows, [])?.id).toBe(3);
    expect(contractOfBill({ ...bill, meter: "NEU", malo: "51234567890" }, rows, [])?.id).toBe(1);
    expect(contractOfBill({ ...bill, type: "Gas" }, rows, [])?.id).toBe(3);
    expect(contractOfBill(bill, rows, entities)?.id).toBe(2);
    expect(contractOfBill(bill, rows, [])).toBeUndefined();
    expect(contractOfBill({ ...bill, meter: "NEU" }, rows, entities)).toBeUndefined();
  });
});
