/**
 * New meters and the meter quota of the package:
 *   unknown meter → "Ist das ein neuer Zähler?" → created at the chosen address,
 *   package full → paid extra meters → request → LORE approves → customer
 *   is notified and can add the meter.
 * The demo company is on the 5-user plan (100 meters); the tests shrink the
 * plan to the meters in use to reach "full" without inserting 100 meters.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { count, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DemoDocumentAnalyzer, SAMPLE_BILL, SAMPLE_METER_PHOTOS } from "@/server/ai/DemoDocumentAnalyzer";
import type { UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import type { Principal } from "@/server/core/principal";
import { contracts, meterReadings, plans } from "@/server/db/schema";
import { DENIED } from "@/shared/permissions";
import { createTestApp, expectError, type TestApp } from "./helpers";

const SAMPLES = path.join(__dirname, "fixtures", "samples");
const photo = (name: string): UploadedDocument => ({
  name,
  mediaType: "image/jpeg",
  bytes: new Uint8Array(readFileSync(path.join(SAMPLES, name))),
});
/** The analog sample meter (Nr. 5.912.345) is NOT among the demo meters – a new meter. */
const NEW_METER_PHOTO = photo("zaehler-analog-ferraris.jpg");
const ADDRESS = "Hannoversche Straße 87, Niestetal"; // an existing supply address of the demo company

describe("new meter from a photo or bill", () => {
  let app: TestApp;
  let admin: Principal;

  beforeEach(async () => {
    app = await createTestApp({}, new DemoDocumentAnalyzer());
    admin = await app.as("admin");
  });

  const meterCount = async () =>
    (await app.db.select({ value: count() }).from(contracts).where(eq(contracts.tenantId, admin.tenantId)))[0].value;

  /** Shrinks the demo plan so that every meter is in use. */
  const fillPackage = async () => {
    await app.db.update(plans).set({ maxMeters: await meterCount() }).where(eq(plans.id, "meters-100"));
  };

  it("asks first: an unknown meter stores nothing and offers the supply addresses", async () => {
    const outcome = await app.services.readings.recordPhoto(admin, NEW_METER_PHOTO, {});
    expect(outcome.status).toBe("unmatched");
    if (outcome.status !== "unmatched") return;
    expect(outcome.extracted.meterNumbers[0]).toBe(SAMPLE_METER_PHOTOS.analog.meterNumbers[0]);
    expect(outcome.addresses).toContain(ADDRESS);
    expect(await app.db.select().from(meterReadings)).toHaveLength(0);
  });

  it("after „Ja, neuer Zähler“ creates the meter at that address and saves the start value", async () => {
    const before = await meterCount();
    const outcome = await app.services.readings.recordPhoto(admin, NEW_METER_PHOTO, { newMeterAddress: ADDRESS });
    expect(outcome.status).toBe("saved");
    if (outcome.status !== "saved") return;
    expect(outcome).toMatchObject({ createdMeter: true, previous: null, meter: { address: ADDRESS, type: "Strom" } });
    expect(outcome.reading.value).toBe(67030.7);
    expect(await meterCount()).toBe(before + 1);

    // The next photo of the same meter is matched automatically.
    const again = await app.services.readings.recordPhoto(admin, NEW_METER_PHOTO, {});
    expect(again).toMatchObject({ status: "saved", createdMeter: false });
  });

  it("creates a new meter from a bill with supplier and MaLo-ID of the bill", async () => {
    const outcome = await app.services.readings.importBill(admin, [photo("schlussrechnung-seite-1.jpg")], {
      newMeterAddress: ADDRESS,
      newMeterType: "Strom",
    });
    expect(outcome).toMatchObject({ status: "saved", createdMeter: true });
    const [created] = await app.db.select().from(contracts).where(eq(contracts.meter, SAMPLE_BILL.meterNumber));
    expect(created).toMatchObject({ provider: SAMPLE_BILL.provider, malo: SAMPLE_BILL.malo, address: ADDRESS });
  });

  it("rejects an address the company does not have", async () => {
    const error = await expectError(app.services.readings.recordPhoto(admin, NEW_METER_PHOTO, { newMeterAddress: "Fremde Straße 1" }));
    expect(error.status).toBe(400);
  });

  it("with a full package stores nothing and reports the quota", async () => {
    await fillPackage();
    const before = await meterCount();
    const outcome = await app.services.readings.recordPhoto(admin, NEW_METER_PHOTO, { newMeterAddress: ADDRESS });
    expect(outcome.status).toBe("quota_full");
    if (outcome.status !== "quota_full") return;
    expect(outcome.quota).toEqual({ used: before, included: before, extra: 0, max: before });
    expect(await meterCount()).toBe(before);
    expect(await app.db.select().from(meterReadings)).toHaveLength(0);
  });

  it("full package → request → LORE approves → the customer is told and can add the meter", async () => {
    await fillPackage();
    const lore = await app.as("service");

    // 1. Customer asks for 3 extra meters with a message.
    await app.services.quota.request(admin, { extraMeters: 3, message: "Neue Wohnanlage ab Januar" });
    const customerView = await app.services.portal.snapshot(admin);
    expect(customerView.quotaRequests).toMatchObject([{ status: "offen", extraMeters: 3, message: "Neue Wohnanlage ab Januar" }]);
    expect(customerView.audit[0].title).toBe("Zusätzliche Zählpunkte angefragt");

    // Only one open request at a time.
    expect((await expectError(app.services.quota.request(admin, { extraMeters: 1, message: "" }))).status).toBe(409);

    // 2. LORE sees it in its overview (with company and requester).
    const [open] = (await app.services.portal.snapshot(lore)).quotaRequests;
    expect(open).toMatchObject({ company: "Muster Immobilien GmbH", extraMeters: 3, requestedBy: "Kunden Admin" });

    // 3. LORE approves: the package grows by 3.
    await app.services.quota.decide(lore, open.id, true);
    expect((await expectError(app.services.quota.decide(lore, open.id, true))).status).toBe(409);
    const after = await app.services.portal.snapshot(admin);
    expect(after.meterQuota).toMatchObject({ extra: 3, max: after.meterQuota.included + 3 });
    expect(after.quotaRequests).toMatchObject([{ status: "genehmigt", seen: false }]);
    expect(after.audit[0].title).toBe("Zusätzliche Zählpunkte freigegeben");
    const loreView = await app.services.portal.snapshot(lore);
    expect(loreView.quotaRequests).toEqual([]);
    expect(loreView.customers.find((c) => c.name === "Muster Immobilien GmbH")?.maxMeters).toBe(after.meterQuota.max);

    // 4. Now the new meter fits.
    const outcome = await app.services.readings.recordPhoto(admin, NEW_METER_PHOTO, { newMeterAddress: ADDRESS });
    expect(outcome).toMatchObject({ status: "saved", createdMeter: true });

    // 5. The customer dismisses the notice.
    await app.services.quota.dismiss(admin, open.id);
    expect((await app.services.portal.snapshot(admin)).quotaRequests).toEqual([]);
  });

  it("a declined request changes nothing", async () => {
    const lore = await app.as("service");
    await app.services.quota.request(admin, { extraMeters: 2, message: "" });
    const [open] = (await app.services.portal.snapshot(lore)).quotaRequests;
    await app.services.quota.decide(lore, open.id, false);
    const after = await app.services.portal.snapshot(admin);
    expect(after.meterQuota.extra).toBe(0);
    expect(after.quotaRequests).toMatchObject([{ status: "abgelehnt" }]);
  });

  it("only LORE decides, only customers ask, read-only users cannot ask", async () => {
    const lore = await app.as("service");
    await app.services.quota.request(admin, { extraMeters: 1, message: "" });
    const [open] = (await app.services.portal.snapshot(lore)).quotaRequests;
    expect(await expectError(app.services.quota.decide(admin, open.id, true))).toMatchObject({ status: 403, message: DENIED.serviceOnly });
    expect((await expectError(app.services.quota.request(lore, { extraMeters: 1, message: "" }))).status).toBe(403);
    const reader = await app.as("customer", "Leser");
    expect((await expectError(app.services.quota.request(reader, { extraMeters: 1, message: "" }))).status).toBe(403);
  });
});
