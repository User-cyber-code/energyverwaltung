/** Supplier letters: the reviewed values go into the contract, the original stays with it. */
import { beforeEach, describe, expect, it } from "vitest";
import { DemoDocumentAnalyzer } from "@/server/ai/DemoDocumentAnalyzer";
import type { Principal } from "@/server/core/principal";
import { letterImportInput } from "@/server/services/inputs";
import { contractOfBill } from "@/shared/billMatch";
import type { ExtractedLetter, LetterType } from "@/shared/domain";
import { ALREADY_CANCELLED, LETTER_FIELDS, suggestLetterChanges, toMonthlyAmount, type LetterChanges } from "@/shared/letterChanges";
import { DENIED } from "@/shared/permissions";
import { createTestApp, expectError, type TestApp } from "./helpers";

const FILE = { name: "Schreiben.pdf", mediaType: "application/pdf", bytes: new Uint8Array(Buffer.from("%PDF-1.4 Testschreiben")) };
const UNCHANGED = Object.fromEntries(LETTER_FIELDS.map(({ key }) => [key, ""])) as LetterChanges;

/** The demo letter as if it had the given type and values. */
async function letterOf(type: LetterType, values: Partial<ExtractedLetter> = {}): Promise<ExtractedLetter> {
  return { ...(await new DemoDocumentAnalyzer().analyzeLetter({ file: null, declaredType: type })), ...values };
}

describe("suggestLetterChanges", () => {
  it("takes prices per month and without the unit the portal adds itself", async () => {
    expect(suggestLetterChanges(await letterOf("Preisanpassung"))).toEqual({ ...UNCHANGED, price: "29,84 ct", base: "17,90 €" });
    expect(toMonthlyAmount("214,80 € / Jahr")).toBe("17,90 €");
    expect(toMonthlyAmount("1.200,00 € jährlich")).toBe("100,00 €");
    expect(toMonthlyAmount("142,00 € monatlich")).toBe("142,00 €");
    expect(toMonthlyAmount("")).toBe("");
  });

  it("ends the contract after a cancellation and changes the meter only for a meter swap", async () => {
    const noPrices = { newWorkPrice: "", newBasePrice: "" };
    expect(suggestLetterChanges(await letterOf("Kündigungsbestätigung", { ...noPrices, contractEnd: "31.03.2027" }))).toEqual({ ...UNCHANGED, end: "31.03.2027", cancellation: ALREADY_CANCELLED });
    expect(suggestLetterChanges(await letterOf("Zählerwechsel", noPrices))).toEqual({ ...UNCHANGED, meter: "DE000145782999" });
  });
});

describe("importLetter", () => {
  let app: TestApp;
  let customer: Principal;
  let contractId: number;
  const portal = () => app.services.portal.snapshot(customer);
  const letter = (changes: Partial<LetterChanges>, type: LetterType = "Preisanpassung") => ({ type, effectiveFrom: "01.01.2027", contractId, changes: { ...UNCHANGED, ...changes } });

  beforeEach(async () => {
    app = await createTestApp();
    customer = await app.as("customer");
    const { contracts, entities } = await portal();
    const read = await letterOf("Preisanpassung");
    contractId = contractOfBill({ ...read, type: read.energy, companyName: read.company }, contracts, entities)!.id;
  });

  it("updates the contract, stores the original with it and keeps the old values in the note", async () => {
    await app.services.ai.importLetter(customer, letter({ price: "29,84 ct", base: "14,90 €" }), FILE);
    const data = await portal();
    expect(data.contracts.find((c) => c.id === contractId)).toMatchObject({ price: "29,84 ct", base: "14,90 €", cost: "1.712 €" });
    // The base price was the same, so it is not listed as a change.
    expect(data.contractFiles).toMatchObject([{ contractId, fileName: FILE.name, note: "Preisanpassung · gültig ab 01.01.2027 · Arbeitspreis: 24,18 ct → 29,84 ct" }]);
    expect(Buffer.from((await app.services.readings.file(customer, data.contractFiles[0].id)).bytes)).toEqual(Buffer.from(FILE.bytes));
    expect(data.audit[0]).toMatchObject({ title: "Schreiben in Vertrag übernommen" });

    await app.services.contracts.removeDocument(customer, data.contractFiles[0].id);
    expect((await portal()).contractFiles).toHaveLength(0);
  });

  it("refuses a meter number that another contract already has and then stores nothing", async () => {
    const error = await expectError(app.services.ai.importLetter(customer, letter({ meter: "DE000285901447", price: "1 ct" }, "Zählerwechsel"), FILE));
    expect(error.status).toBe(409);
    const data = await portal();
    expect(data.contractFiles).toHaveLength(0);
    expect(data.contracts.find((c) => c.id === contractId)!.price).toBe("24,18 ct");
  });

  it("lets the accounting role store a letter, but not change the contract; readers may do neither", async () => {
    const accounting = await app.as("customer", "Buchhaltung / Prüfer");
    expect((await expectError(app.services.ai.importLetter(accounting, letter({ price: "1 ct" }), FILE))).message).toBe(DENIED.readOnly);
    await app.services.ai.importLetter(accounting, letter({}), FILE);
    expect((await portal()).contractFiles).toHaveLength(1);
    expect((await expectError(app.services.ai.importLetter(await app.as("customer", "Leser"), letter({}), FILE))).message).toBe(DENIED.noUpload);
  });

  it("never touches a contract of another customer", async () => {
    const error = await expectError(app.services.ai.importLetter({ ...customer, tenantId: customer.tenantId + 1 }, letter({ price: "1 ct" }), FILE));
    expect(error.status).toBe(404);
  });

  it("accepts only German dates", () => {
    expect(letterImportInput.safeParse(letter({ end: "31.12.2027" })).success).toBe(true);
    expect(letterImportInput.safeParse(letter({ end: "Ende 2027" })).success).toBe(false);
  });
});
