/**
 * Meter readings from photos and bills – the rules and the full flow, with the
 * values of the invented samples (tests/fixtures/samples):
 *   - digital Landis+Gyr meter 1LGZ0012345678 showing 10.092 kWh,
 *   - analog DZG meter Nr. 5.912.345 showing 67.030,7 kWh,
 *   - EVD final bill for 1LGZ0012345678 with readings coded A, B and D.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DemoDocumentAnalyzer, SAMPLE_BILL, SAMPLE_METER_PHOTOS } from "@/server/ai/DemoDocumentAnalyzer";
import type { UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import type { Principal } from "@/server/core/principal";
import { changeRequests, contracts, invoices, meterReadings, storedFiles } from "@/server/db/schema";
import {
  actualValueOn,
  consumptionBetween,
  findMeter,
  isEstimate,
  isoFromGerman,
  kindFromBillCode,
  normalizeMeterNumber,
  previousReading,
} from "@/server/portfolio/MeterReadings";
import type { ExtractedBillReadings, ExtractedMeterPhoto } from "@/shared/domain";
import { formatReading, parseReading } from "@/shared/numbers";
import { readingCorrectionInput } from "@/server/services/inputs";
import { createTestApp, expectError, type TestApp } from "./helpers";

const SAMPLES = path.join(__dirname, "fixtures", "samples");

/** A sample file as the browser would upload it. */
function upload(name: string): UploadedDocument {
  return { name, mediaType: "image/jpeg", bytes: new Uint8Array(readFileSync(path.join(SAMPLES, name))) };
}

const BILL_PAGES = [1, 2, 3, 4, 5].map((page) => upload(`schlussrechnung-seite-${page}.jpg`));

/** Demo AI whose next photo/bill result can be set by the test. */
class ScriptedAnalyzer extends DemoDocumentAnalyzer {
  photo: ExtractedMeterPhoto | null = null;
  bill: ExtractedBillReadings | null = null;
  override async analyzeMeterPhoto(file: UploadedDocument) {
    return this.photo ?? super.analyzeMeterPhoto(file);
  }
  override async analyzeBillReadings() {
    return this.bill ?? super.analyzeBillReadings();
  }
}

// ── Rules ─────────────────────────────────────────────────────────────────

describe("meter number matching", () => {
  const meters = [
    { id: 1, meter: "1LGZ0012345678", malo: "50012345678" },
    { id: 2, meter: "5912345", malo: "" },
    { id: 3, meter: "DE000778245119", malo: "" },
  ];

  it("normalises the ways numbers are printed", () => {
    expect(normalizeMeterNumber("1 LGZ00 1234 5678")).toBe("1LGZ0012345678");
    expect(normalizeMeterNumber("Nr. 5.912.345")).toBe("5912345");
    expect(normalizeMeterNumber("de 0007-7824 5119")).toBe("DE000778245119");
  });

  it("finds the meter by number, by MaLo-ID or by a printed suffix – but never guesses", () => {
    expect(findMeter(["1 LGZ00 1234 5678"], meters)?.id).toBe(1);
    expect(findMeter(["Nr. 5.912.345", "1016 8000 0591 2345"], meters)?.id).toBe(2);
    expect(findMeter(["", "50012345678"], meters)?.id).toBe(1);
    expect(findMeter(["778245119"], meters)?.id).toBe(3); // printed without the "DE000" prefix
    expect(findMeter(["4711"], meters)).toBeNull();
    expect(findMeter(["999999999"], meters)).toBeNull();
  });
});

describe("reading rules", () => {
  it("reads typed values in German format", () => {
    expect(["10.074", "67.030,7", "67030,7", "67030.7", " 5 ", "1.234.567"].map(parseReading)).toEqual([10074, 67030.7, 67030.7, 67030.7, 5, 1234567]);
    expect(["", "abc", "-5", "1,2,3", "12 kWh"].map(parseReading)).toEqual([null, null, null, null, null]);
    expect(formatReading(1234.567, 3)).toBe("1.234,567");
  });

  it("maps the Ableseart letters and marks only C and E as estimates", () => {
    expect(["A", "B", "C", "D", "E", ""].map(kindFromBillCode)).toEqual([
      "kunde",
      "netzbetreiber",
      "berechnet",
      "vorjahr",
      "geschaetzt",
      "unbekannt",
    ]);
    expect(["kunde", "netzbetreiber", "vorjahr", "foto"].some((k) => isEstimate(k as never))).toBe(false);
    expect(isEstimate("berechnet") && isEstimate("geschaetzt")).toBe(true);
  });

  it("computes consumption, days and daily average, and flags a falling value", () => {
    expect(isoFromGerman("1.10.2026")).toBe("2026-10-01");
    expect(consumptionBetween({ readOn: "2026-10-01", value: 10092 }, { readOn: "2026-10-21", value: 10116 })).toEqual({
      consumption: 24,
      days: 20,
      perDay: 1.2,
      warning: null,
    });
    expect(consumptionBetween({ readOn: "2026-10-21", value: 10116 }, { readOn: "2026-12-21", value: 10092 }).warning).toMatch(/kleiner/);
  });

  it("finds the previous reading and the real value of a billed day", () => {
    const photos = [
      { readOn: "2026-10-01", value: 10000 },
      { readOn: "2026-10-31", value: 10300 },
    ];
    expect(previousReading(photos, "2026-10-31")?.value).toBe(10000);
    expect(previousReading(photos, "2026-10-01")).toBeNull();
    expect(actualValueOn("2026-10-21", photos)).toEqual({
      value: 10200,
      basis: "Hochgerechnet aus den Zählerfotos vom 01.10.2026 und 31.10.2026",
    });
    expect(actualValueOn("2026-10-02", photos)?.basis).toBe("Zählerfoto vom 01.10.2026");
    expect(actualValueOn("2026-12-01", photos)).toBeNull(); // nothing after that day
  });
});

// ── Full flow on the database ─────────────────────────────────────────────

describe("MeterReadingService", () => {
  let app: TestApp;
  let ai: ScriptedAnalyzer;
  let admin: Principal;
  let digitalId: number;
  let analogId: number;

  beforeEach(async () => {
    ai = new ScriptedAnalyzer();
    app = await createTestApp({}, ai);
    admin = await app.as("admin");
    // The two sample meters belong to two different buildings of the customer.
    const t = { tenantId: admin.tenantId, type: "Strom", provider: "EVD", status: "Aktiv" };
    const [digital, analog] = await app.db
      .insert(contracts)
      .values([
        { ...t, number: "LF-2026-7001", site: "Wohnpark Wesertor", address: "Mönchebergstraße 16, Kassel", meter: "1LGZ0012345678", malo: "50012345678" },
        { ...t, number: "LF-2026-7002", site: "WEG Hannoversche Straße 87", address: "34266 Niestetal", meter: "5912345" },
      ])
      .returning({ id: contracts.id });
    digitalId = digital.id;
    analogId = analog.id;
  });

  it("stores the first photo as start value with the right meter and building", async () => {
    const outcome = await app.services.readings.recordPhoto(admin, upload("zaehler-digital-landisgyr.jpg"), { readOn: "2026-10-01" });

    expect(outcome.status).toBe("saved");
    if (outcome.status !== "saved") return;
    expect(outcome.meter).toMatchObject({ contractId: digitalId, site: "Wohnpark Wesertor" });
    expect(outcome.reading).toMatchObject({ readOn: "01.10.2026", value: 10092, register: "1.8.0", kind: "foto", isEstimate: false });
    expect(outcome.previous).toBeNull();
    expect(outcome.consumption).toBeNull();
    expect(outcome.storage.storedBytes).toBeLessThan(outcome.storage.originalBytes);

    const snapshot = await app.services.portal.snapshot(admin);
    expect(snapshot.readings).toHaveLength(1);
    expect(snapshot.audit[0]).toMatchObject({ title: "Startwert per Foto erfasst" });
  });

  it("assigns the analog photo to the other building and computes the consumption of the next photo", async () => {
    await app.services.readings.recordPhoto(admin, upload("zaehler-analog-ferraris.jpg"), { readOn: "2026-11-01" });
    ai.photo = { ...SAMPLE_METER_PHOTOS.analog, meterNumbers: ["Nr. 5.912.345"], reading: 67250.2 };
    const second = await app.services.readings.recordPhoto(admin, upload("zaehler-analog-ferraris.jpg"), { readOn: "2026-12-01" });

    if (second.status !== "saved") throw new Error("expected saved");
    expect(second.meter.contractId).toBe(analogId);
    expect(second.previous).toMatchObject({ readOn: "01.11.2026", value: 67030.7 });
    expect([second.consumption, second.days, second.perDay, second.warning]).toEqual([219.5, 30, 7.3, null]);
  });

  it("stores the photo compressed and serves it again as a WebP image", async () => {
    const outcome = await app.services.readings.recordPhoto(admin, upload("zaehler-digital-landisgyr.jpg"), { readOn: "2026-10-01" });
    if (outcome.status !== "saved") throw new Error("expected saved");

    const fileId = Number(outcome.reading.fileUrl!.split("/").pop());
    const file = await app.services.readings.file(admin, fileId);
    expect(file.mediaType).toBe("image/webp");
    expect(file.bytes.length).toBe(outcome.storage.storedBytes);
    const [row] = await app.db.select().from(storedFiles).where(eq(storedFiles.id, fileId));
    expect(row).toMatchObject({ kind: "meter_photo", contractId: digitalId, originalBytes: upload("zaehler-digital-landisgyr.jpg").bytes.length });
  });

  it("stores nothing when the photo shows a meter the customer does not have", async () => {
    ai.photo = { ...SAMPLE_METER_PHOTOS.digital, meterNumbers: ["9ABC000111222"] };
    const outcome = await app.services.readings.recordPhoto(admin, upload("zaehler-digital-landisgyr.jpg"), {});

    expect(outcome.status).toBe("unmatched");
    expect(await app.db.select().from(meterReadings)).toHaveLength(0);
    expect(await app.db.select().from(storedFiles)).toHaveLength(0);

    // The user then picks the meter by hand → saved with that meter.
    const chosen = await app.services.readings.recordPhoto(admin, upload("zaehler-digital-landisgyr.jpg"), { contractId: digitalId, confirmed: "true" });
    expect(chosen.status).toBe("saved");
  });

  it("reads the sample final bill: every reading is real, no correction, bill listed under Rechnungen", async () => {
    await app.services.readings.recordPhoto(admin, upload("zaehler-digital-landisgyr.jpg"), { readOn: "2026-10-01" });
    const outcome = await app.services.readings.importBill(admin, BILL_PAGES, {});

    if (outcome.status !== "saved") throw new Error("expected saved");
    expect(outcome.meter.contractId).toBe(digitalId);
    expect(outcome.checks.map((c) => [c.reading.readOn, c.reading.value, c.reading.kind, c.verdict])).toEqual([
      ["05.12.2025", 2434, "vorjahr", "echt"],
      ["20.12.2025", 2877, "kunde", "echt"],
      ["31.12.2025", 3154, "netzbetreiber", "echt"],
      ["21.10.2026", 10116, "netzbetreiber", "echt"],
    ]);
    expect(outcome.checks[1].reading.usedForBilling).toBe(false);
    expect(outcome.corrections).toEqual([]);
    expect(outcome.storage.storedBytes).toBeLessThan(outcome.storage.originalBytes * 0.75);
    expect(await app.db.select().from(storedFiles).where(eq(storedFiles.kind, "bill"))).toHaveLength(5);

    const [bill] = await app.db.select().from(invoices).where(eq(invoices.file, "schlussrechnung-seite-1.jpg"));
    expect(bill).toMatchObject({ site: "Wohnpark Wesertor", amount: "845,20 €" });

    // The photo of 01.10. and the bill of 21.10. now give the consumption in between.
    const readings = (await app.services.portal.snapshot(admin)).readings.filter((r) => r.contractId === digitalId);
    expect(readings.map((r) => r.readOn)).toEqual(["05.12.2025", "20.12.2025", "31.12.2025", "01.10.2026", "21.10.2026"]);
  });

  it("importing the same bill twice updates the readings instead of duplicating them", async () => {
    await app.services.readings.importBill(admin, BILL_PAGES, {});
    await app.services.readings.importBill(admin, BILL_PAGES, {});
    expect(await app.db.select().from(meterReadings)).toHaveLength(4);
  });

  it("files a correction for LORE when the supplier billed an estimate that the photos disprove", async () => {
    await app.services.readings.recordPhoto(admin, upload("zaehler-digital-landisgyr.jpg"), { readOn: "2026-10-01" }); // 10.092
    ai.photo = { ...SAMPLE_METER_PHOTOS.digital, reading: 10152 };
    await app.services.readings.recordPhoto(admin, upload("zaehler-digital-landisgyr.jpg"), { readOn: "2026-10-31" }); // 10.152

    ai.bill = {
      ...SAMPLE_BILL,
      readings: [
        { date: "31.12.2025", value: 3154, register: "1.8.0", code: "B", usedForBilling: true },
        { date: "21.10.2026", value: 10480, register: "1.8.0", code: "E", usedForBilling: true }, // estimated, far too high
      ],
    };
    const outcome = await app.services.readings.importBill(admin, BILL_PAGES.slice(0, 2), {});

    if (outcome.status !== "saved") throw new Error("expected saved");
    expect(outcome.checks.map((c) => c.verdict)).toEqual(["echt", "korrektur"]);
    expect(outcome.corrections).toHaveLength(1);
    expect(outcome.corrections[0]).toMatchObject({
      readOn: "21.10.2026",
      billedValue: 10480,
      actualValue: 10132, // 10.092 + 20/30 × 60
      difference: 348,
      basis: "Hochgerechnet aus den Zählerfotos vom 01.10.2026 und 31.10.2026",
    });

    const [request] = await app.db.select().from(changeRequests).where(eq(changeRequests.number, outcome.corrections[0].requestNumber));
    expect(request).toMatchObject({
      contractNumber: "LF-2026-7001",
      field: "Zählerstand (Schätzung in Abrechnung)",
      newValue: "10.132 kWh",
      urgency: "Dringend",
      status: "Eingereicht",
    });
  });

  it("asks for a photo when an estimate was billed and no own reading exists yet", async () => {
    ai.bill = { ...SAMPLE_BILL, readings: [{ date: "21.10.2026", value: 10480, register: "1.8.0", code: "C", usedForBilling: true }] };
    const outcome = await app.services.readings.importBill(admin, BILL_PAGES.slice(0, 1), {});
    if (outcome.status !== "saved") throw new Error("expected saved");
    expect(outcome.checks[0]).toMatchObject({ verdict: "schaetzung" });
    expect(outcome.checks[0].note).toMatch(/Zählerfoto hochladen/);
    expect(outcome.corrections).toEqual([]);
  });

  it("keeps each company's photos private and respects the upload permission", async () => {
    const outcome = await app.services.readings.recordPhoto(admin, upload("zaehler-digital-landisgyr.jpg"), {});
    if (outcome.status !== "saved") throw new Error("expected saved");
    const fileId = Number(outcome.reading.fileUrl!.split("/").pop());

    const otherCompany = { ...admin, tenantId: admin.tenantId + 999 };
    expect((await expectError(app.services.readings.file(otherCompany, fileId))).status).toBe(404);

    const readOnly = await app.as("customer", "Leser");
    expect((await expectError(app.services.readings.recordPhoto(readOnly, upload("zaehler-digital-landisgyr.jpg"), {}))).status).toBe(403);
  });

  it("does not store a photo of another meter under the chosen one until the user confirms", async () => {
    const photo = upload("zaehler-digital-landisgyr.jpg");
    const outcome = await app.services.readings.recordPhoto(admin, photo, { contractId: analogId });
    expect(outcome).toMatchObject({ status: "mismatch", meter: { contractId: analogId }, other: { contractId: digitalId } });
    expect(await app.db.select().from(meterReadings)).toHaveLength(0);
    expect(await app.db.select().from(storedFiles)).toHaveLength(0);
    expect((await app.services.readings.importBill(admin, BILL_PAGES.slice(0, 1), { contractId: analogId })).status).toBe("mismatch");

    const same = await app.services.readings.recordPhoto(admin, photo, { contractId: digitalId });
    expect(same).toMatchObject({ status: "saved", numberMatches: true, meter: { contractId: digitalId } });
    const forced = await app.services.readings.recordPhoto(admin, photo, { contractId: analogId, confirmed: "true" });
    expect(forced).toMatchObject({ status: "saved", numberMatches: false, meter: { contractId: analogId } });
  });

  it("corrects day and value of a photo and calculates the consumption anew", async () => {
    const photo = upload("zaehler-digital-landisgyr.jpg");
    await app.services.readings.recordPhoto(admin, photo, { readOn: "2026-10-01" }); // 10.092
    ai.photo = { ...SAMPLE_METER_PHOTOS.digital, reading: 10152 };
    const second = await app.services.readings.recordPhoto(admin, photo, { readOn: "2026-10-31" });
    if (second.status !== "saved") throw new Error("expected saved");
    const { id } = second.reading;

    const figures = await app.services.readings.correct(admin, id, { readOn: "2026-10-21" });
    expect(figures).toMatchObject({ reading: { id, readOn: "21.10.2026", value: 10152 }, consumption: 60, days: 20, perDay: 3 });
    expect((await app.services.portal.snapshot(admin)).audit[0]).toMatchObject({ title: "Zählerstand korrigiert" });
    const corrected = await app.services.readings.correct(admin, id, { value: 10192.5 });
    expect(corrected).toMatchObject({ reading: { readOn: "21.10.2026", value: 10192.5 }, consumption: 100.5, days: 20 });
    expect((await app.services.portal.snapshot(admin)).audit[0].detail).toContain("21.10.2026: 10.152 kWh → 21.10.2026: 10.192,5 kWh");

    const change = (who: Principal, day: string) => expectError(app.services.readings.correct(who, id, { readOn: day }));
    expect((await change(admin, "2026-10-01")).message).toMatch(/bereits ein Zählerfoto/);
    expect((await change(admin, "2099-01-01")).status).toBe(400);
    expect((await change({ ...admin, tenantId: admin.tenantId + 999 }, "2026-10-20")).status).toBe(404);
    expect((await change(await app.as("customer", "Leser"), "2026-10-20")).status).toBe(403);
    for (const input of [{}, { value: -1 }, { value: Number.NaN }, { readOn: "2026-13-45" }]) expect(readingCorrectionInput.safeParse(input).success).toBe(false);
  });

  it("does not let a reading from a bill be changed", async () => {
    await app.services.readings.importBill(admin, BILL_PAGES.slice(0, 1), {});
    const [billed] = await app.db.select().from(meterReadings);
    expect((await expectError(app.services.readings.correct(admin, billed.id, { value: 1 }))).message).toMatch(/Nur Zählerstände aus Zählerfotos/);
  });

  it("rejects a reading date in the future and a PDF as meter photo", async () => {
    const future = await expectError(app.services.readings.recordPhoto(admin, upload("zaehler-digital-landisgyr.jpg"), { readOn: "2099-01-01" }));
    expect(future.status).toBe(400);
    const pdf = await expectError(
      app.services.readings.recordPhoto(admin, { name: "a.pdf", mediaType: "application/pdf", bytes: new Uint8Array(10) }, {}),
    );
    expect(pdf.status).toBe(400);
  });
});
