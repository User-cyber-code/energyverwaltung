import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { plans, tenants } from "@/server/db/schema";
import type { SupplyPointInput } from "@/server/services/inputs";
import { DEFAULT_EMPLOYEE_RIGHTS, type ContractDTO } from "@/shared/domain";
import { DENIED } from "@/shared/permissions";
import { TEAM_SUPPORT } from "@/shared/support";
import { USERS_PER_CUSTOMER } from "@/shared/plans";
import { allowUsers, createTestApp, expectError, type TestApp } from "./helpers";

let app: TestApp;
beforeEach(async () => {
  app = await createTestApp();
});

const year = new Date().getFullYear();
const snapshot = async () => app.services.portal.snapshot(await app.as("service"));
const contractByNumber = async (number: string): Promise<ContractDTO> =>
  (await snapshot()).contracts.find((c) => c.number === number)!;

const supplyPoint = (overrides: Partial<SupplyPointInput> = {}): SupplyPointInput => ({
  address: "Elbchaussee 12, Hamburg",
  site: "",
  type: "Strom",
  meter: "DE000111222333",
  provider: "LichtBlick",
  malo: "",
  contractNumber: "",
  price: "",
  base: "",
  consumption: "",
  cost: "",
  start: "",
  end: "",
  cancellation: "",
  note: "",
  ...overrides,
});

describe("PortalQueryService", () => {
  it("returns the seeded demo portfolio without secrets", async () => {
    const data = await app.services.portal.snapshot(await app.as("customer"));
    expect(data.company.name).toBe("Muster Immobilien GmbH");
    expect(data.contracts).toHaveLength(13);
    expect(data.locations).toHaveLength(8);
    expect(data.invoices).toHaveLength(3);
    expect(data.changeRequests.map((r) => r.number)).toEqual(["AN-2026-014", "AN-2026-013"]);
    expect(data.changeRequests[0].createdAt).toBe("31.08.2026, 16:42");
    expect(data.audit[0].title).toBe("Änderungsantrag in Prüfung");
    expect(data.platformInvoices[0]).toMatchObject({ id: "LR-2026-1208", amount: "99,00 €" });
    expect(data.plan).toMatchObject({ maxMeters: 100, maxUsers: USERS_PER_CUSTOMER });
    expect(JSON.stringify(data)).not.toMatch(/passwordHash|tenantId/);
  });
});

describe("ChangeRequestService", () => {
  it("applies the new value to the contract when the service team reaches 'Übernommen'", async () => {
    const service = await app.as("service");
    const request = (await snapshot()).changeRequests.find((r) => r.number === "AN-2026-014")!;
    for (let i = 0; i < 3; i++) await app.services.changeRequests.advance(service, request.id);

    const after = await snapshot();
    expect(after.changeRequests.find((r) => r.id === request.id)?.status).toBe("Übernommen");
    expect((await contractByNumber("LF-2026-1048")).price).toBe("22,91 ct/kWh");
    expect(after.audit[0]).toMatchObject({ title: "Änderungsantrag: Übernommen", actor: "Sarah Klein · LORE Service-Team" });
  });

  it("lets only the service team advance requests", async () => {
    const request = (await snapshot()).changeRequests[0];
    const error = await expectError(app.services.changeRequests.advance(await app.as("customer"), request.id));
    expect(error.status).toBe(403);
  });
});

/** Shrinks the demo plan, by default to the 13 meters already in use. */
const fillPackage = (maxMeters = 13) => app.db.update(plans).set({ maxMeters }).where(eq(plans.id, "meters-100"));

describe("ContractService: edit and delete by the customer", () => {
  it("applies a customer's change at once and writes it to the history", async () => {
    const { id, ...contract } = (await snapshot()).contracts[0];
    const before = (await snapshot()).changeRequests.length;
    await app.services.contracts.update(await app.as("customer", "Bearbeiter"), id, { ...contract, provider: "E.ON", price: "20 ct" });
    const data = await snapshot();
    expect(data.contracts[0]).toMatchObject({ id, provider: "E.ON", price: "20 ct", meter: contract.meter });
    expect(data.changeRequests).toHaveLength(before);
    expect(data.audit[0]).toMatchObject({ title: "Vertrag geändert", actor: "Max Mustermann · Kunde" });
  });

  it("refuses a meter number that another contract uses", async () => {
    const [{ id, ...contract }, other] = (await snapshot()).contracts;
    const error = await expectError(app.services.contracts.update(await app.as("customer"), id, { ...contract, meter: other.meter }));
    expect(error.message).toBe("Diese Zählernummer ist bereits vorhanden.");
  });

  it("deletes a contract with its document and frees its place in the package", async () => {
    await fillPackage(14);
    const customer = await app.as("customer");
    const file = { name: "Vertrag.pdf", mediaType: "application/pdf", bytes: new Uint8Array(Buffer.from("%PDF-1.4")) };
    await app.services.contracts.addSupplyPoint(customer, supplyPoint(), file);
    const [{ id: fileId, contractId }] = (await snapshot()).contractFiles;
    await app.services.contracts.remove(customer, contractId);
    expect((await snapshot()).meterQuota.used).toBe(13);
    await expectError(app.services.readings.file(customer, fileId));
    expect(await app.services.contracts.addSupplyPoint(customer, supplyPoint())).toBe("created");
  });

  it("refuses readers and contracts of other customers", async () => {
    const { id, ...contract } = (await snapshot()).contracts[0];
    const reader = await app.as("customer", "Leser");
    expect(await expectError(app.services.contracts.update(reader, id, contract))).toMatchObject({ status: 403, message: DENIED.readOnly });
    expect(await expectError(app.services.contracts.remove(reader, id))).toMatchObject({ status: 403 });
    const [other] = await app.db.insert(tenants).values({ name: "Andere GmbH", planId: "meters-100" }).returning();
    const stranger = { ...(await app.as("admin")), tenantId: other.id };
    expect((await expectError(app.services.contracts.update(stranger, id, contract))).status).toBe(404);
    expect((await expectError(app.services.contracts.remove(stranger, id))).status).toBe(404);
  });
});

describe("ContractService.addSupplyPoint", () => {
  it("creates the contract directly for the service team and updates the location", async () => {
    /** Meters and running contracts of the site; how many run depends on today's date. */
    const figures = async () => (await snapshot()).locations.find((l) => l.name === "Wohnpark Elbufer")!;
    const before = await figures();
    const outcome = await app.services.contracts.addSupplyPoint(await app.as("service"), supplyPoint());
    expect(outcome).toBe("created");

    const data = await snapshot();
    expect(data.contracts.find((c) => c.meter === "DE000111222333")).toMatchObject({
      site: "Wohnpark Elbufer",
      price: "Offen",
      status: "Aktiv",
      number: `LF-${year}-1513`,
    });
    expect(await figures()).toMatchObject({ meters: before.meters + 1, contracts: before.contracts + 1 });
  });

  it("creates it directly for customers while the package has room, with the document", async () => {
    const file = { name: "Vertrag.pdf", mediaType: "application/pdf", bytes: new Uint8Array(Buffer.from("%PDF-1.4 Beispiel")) };
    const before = (await snapshot()).changeRequests.length;
    expect(await app.services.contracts.addSupplyPoint(await app.as("customer"), supplyPoint(), file)).toBe("created");

    const data = await snapshot();
    expect(data.contracts).toHaveLength(14);
    expect(data.changeRequests).toHaveLength(before);
    expect(data.contractFiles).toMatchObject([{ contractId: data.contracts.at(-1)!.id, fileName: "Vertrag.pdf" }]);
  });

  it("uses the last free place directly and files a request for the next meter", async () => {
    await fillPackage(14);
    const customer = await app.as("customer");
    expect(await app.services.contracts.addSupplyPoint(customer, supplyPoint())).toBe("created");
    expect(await app.services.contracts.addSupplyPoint(customer, supplyPoint({ meter: "DE-ELF" }))).toBe("requested");
    expect((await snapshot()).meterQuota).toMatchObject({ used: 14, max: 14 });
  });

  it("files a request when the package is full", async () => {
    await fillPackage();
    const outcome = await app.services.contracts.addSupplyPoint(await app.as("customer"), supplyPoint({ note: "Einzug 01.10." }));
    expect(outcome).toBe("requested");

    const data = await snapshot();
    expect(data.contracts).toHaveLength(13);
    expect(data.changeRequests[0]).toMatchObject({ field: "Neuer Zählpunkt / Vertrag", reason: "Einzug 01.10.", contractNumber: "Neuanlage" });
  });

  it("creates the requested meter with all entered data once LORE approves it, as one extra paid meter", async () => {
    await fillPackage();
    await app.services.contracts.addSupplyPoint(
      await app.as("customer"),
      supplyPoint({ address: "Musterweg 1, 34117 Kassel", site: "Bürohaus Nord", provider: "EVD", price: "30", base: "15", cost: "250 €" }),
    );
    const service = await app.as("service");
    const [request] = (await snapshot()).changeRequests;
    expect(request).toMatchObject({ site: "Bürohaus Nord", status: "Eingereicht" });
    while ((await snapshot()).changeRequests[0].status !== "Übernommen") await app.services.changeRequests.advance(service, request.id);
    await app.services.changeRequests.advance(service, request.id); // a further click changes nothing

    const data = await snapshot();
    expect(data.contracts.filter((c) => c.meter === "DE000111222333")).toMatchObject([
      { site: "Bürohaus Nord", address: "Musterweg 1, 34117 Kassel", provider: "EVD", price: "30", base: "15", cost: "250 €" },
    ]);
    expect(data.locations.find((l) => l.name === "Bürohaus Nord")).toMatchObject({ address: "Musterweg 1, 34117 Kassel", meters: 1 });
    expect(data.meterQuota).toMatchObject({ used: 14, included: 13, extra: 1, max: 14 });
    expect(data.audit.map((entry) => entry.title)).toContain("Zusätzlicher Zählpunkt freigegeben");
  });

  it("uses the address as name for a new building without one", async () => {
    await app.services.contracts.addSupplyPoint(await app.as("service"), supplyPoint({ address: "Neue Straße 5, Kassel" }));
    expect((await snapshot()).contracts.at(-1)).toMatchObject({ site: "Neue Straße 5, Kassel" });
  });

  it("rejects a meter number that already exists", async () => {
    const error = await expectError(
      app.services.contracts.addSupplyPoint(await app.as("service"), supplyPoint({ meter: "de000145782933" })),
    );
    expect(error).toMatchObject({ status: 409, message: "Diese Zählernummer ist bereits vorhanden." });
  });

  it("enforces the meter limit of the price plan", async () => {
    await app.db.update(plans).set({ maxMeters: 13 }).where(eq(plans.id, "meters-100"));
    const error = await expectError(app.services.contracts.addSupplyPoint(await app.as("service"), supplyPoint()));
    expect(error.status).toBe(409);
    expect(error.message).toContain("Ihr Paket umfasst 13 Zählpunkte");
  });
});

describe("correcting and withdrawing a request", () => {
  const PDF = { name: "Vertrag.pdf", mediaType: "application/pdf", bytes: new Uint8Array(Buffer.from("%PDF-1.4 Beispiel")) };
  const NEW_PDF = { ...PDF, name: "Vertrag-neu.pdf" };

  /** Files a new meter with a document and returns the customer and the request. */
  async function filed() {
    await fillPackage();
    const customer = await app.as("customer");
    await app.services.contracts.addSupplyPoint(customer, supplyPoint({ address: "Musterweg 1, Kassel", price: "3 ct" }), PDF);
    return { customer, request: (await snapshot()).changeRequests[0] };
  }

  it("stores the attached document so LORE can open it, and moves it to the new contract", async () => {
    const { request } = await filed();
    const service = await app.as("service");
    const file = await app.services.readings.file(service, request.evidenceFileId!);
    expect(file).toMatchObject({ fileName: "Vertrag.pdf", mediaType: "application/pdf" });
    expect(Buffer.from(file.bytes).toString()).toBe("%PDF-1.4 Beispiel");
    for (const status of ["In Prüfung", "Freigegeben", "Übernommen"]) {
      await app.services.changeRequests.advance(service, request.id);
      expect((await snapshot()).changeRequests[0].status).toBe(status);
    }
    await expect(app.services.readings.file(service, request.evidenceFileId!)).resolves.toBeTruthy();
  });

  it("lets the customer correct every field; the contract gets the corrected data", async () => {
    const { customer, request } = await filed();
    const service = await app.as("service");
    await app.services.changeRequests.advance(service, request.id);
    await app.services.changeRequests.reviseSupplyPoint(customer, request.id, supplyPoint({ address: "Musterweg 2, Kassel", meter: "DE9", price: "30 ct" }), NEW_PDF);

    const [revised] = (await snapshot()).changeRequests;
    expect(revised).toMatchObject({ number: request.number, status: "Eingereicht", evidence: "Vertrag-neu.pdf", supplyPoint: { meter: "DE9", price: "30 ct" } });
    expect((await expectError(app.services.readings.file(service, request.evidenceFileId!))).message).toContain("nicht gefunden");

    for (let i = 0; i < 3; i++) await app.services.changeRequests.advance(service, request.id);
    expect((await snapshot()).contracts.at(-1)).toMatchObject({ address: "Musterweg 2, Kassel", meter: "DE9", price: "30 ct" });
  });

  it("keeps the document when a correction brings no new one", async () => {
    const { customer, request } = await filed();
    await app.services.changeRequests.reviseSupplyPoint(customer, request.id, supplyPoint({ meter: "DE9" }));
    expect((await snapshot()).changeRequests[0]).toMatchObject({ evidence: "Vertrag.pdf", evidenceFileId: request.evidenceFileId });
  });

  it("shows LORE's question until the customer has answered by correcting the request", async () => {
    const { customer, request } = await filed();
    expect((await expectError(app.services.changeRequests.ask(customer, request.id, "?"))).message).toBe(DENIED.serviceOnly);
    await app.services.changeRequests.ask(await app.as("service"), request.id, "Welcher Lieferbeginn?");
    expect((await snapshot()).changeRequests[0]).toMatchObject({ status: "Rückfrage", question: "Welcher Lieferbeginn?" });
    await app.services.changeRequests.reviseSupplyPoint(customer, request.id, supplyPoint({ start: "01.01.2027" }));
    expect((await snapshot()).changeRequests[0]).toMatchObject({ status: "Eingereicht", question: "" });
  });

  it("withdraws a request with its document; nothing can be changed after the approval", async () => {
    const { customer, request } = await filed();
    const before = (await snapshot()).changeRequests.length;
    await app.services.changeRequests.withdraw(customer, request.id);
    expect((await snapshot()).changeRequests).toHaveLength(before - 1);
    await expectError(app.services.readings.file(customer, request.evidenceFileId!));

    const second = (await filed()).request;
    const service = await app.as("service");
    await app.services.changeRequests.advance(service, second.id);
    await app.services.changeRequests.advance(service, second.id);
    for (const attempt of [
      app.services.changeRequests.withdraw(customer, second.id),
      app.services.changeRequests.reviseSupplyPoint(customer, second.id, supplyPoint()),
      app.services.changeRequests.ask(service, second.id, "?"),
    ]) expect((await expectError(attempt)).message).toContain("bereits freigegeben");
  });

  it("refuses read-only users", async () => {
    const { request } = await filed();
    const reader = await app.as("customer", "Leser");
    await expectError(app.services.changeRequests.withdraw(reader, request.id));
    await expectError(app.services.changeRequests.reviseSupplyPoint(reader, request.id, supplyPoint()));
  });
});

describe("LocationService", () => {
  it("applies only contact/internal fields for customers", async () => {
    const location = (await snapshot()).locations[0];
    await app.services.locations.update(await app.as("customer"), location.id, {
      ...location,
      contact: "Neue Ansprechpartnerin",
      address: "Manipulierte Adresse",
    });
    const after = (await snapshot()).locations[0];
    expect(after.contact).toBe("Neue Ansprechpartnerin");
    expect(after.address).toBe(location.address);
    expect(after.meters).toBe(location.meters);
  });

  it("reserves creating locations for the service team", async () => {
    const error = await expectError(
      app.services.locations.create(await app.as("customer"), { name: "Neu", address: "", costCenter: "", notes: "", contact: "", phone: "", email: "", areaM2: null, usage: "" }),
    );
    expect(error.message).toBe(DENIED.newLocationByService);
  });
});

describe("InvoiceService", () => {
  it("lets customers upload but not set amount or review status", async () => {
    await app.services.invoices.create(await app.as("customer", "Buchhaltung / Prüfer"), {
      file: "Abschlag 2027",
      site: "Wohnpark Elbufer",
      date: "01.01.2027",
      amount: "1.000.000 €",
      state: "Geprüft",
    });
    expect((await snapshot()).invoices.at(-1)).toMatchObject({ file: "Abschlag 2027", amount: "0,00 €", state: "Neu" });
  });

  it("tells the team support about a document and audits it", async () => {
    const invoice = (await snapshot()).invoices[0];
    const recipient = await app.services.invoices.send(await app.as("customer"), invoice.id);
    expect(recipient).toBe(TEAM_SUPPORT.email);
    expect(app.mailer.sent).toHaveLength(1);
    expect((await snapshot()).audit[0]).toMatchObject({ title: "Dokument an Team-Support gemeldet" });
  });

  it("does not claim a dispatch in real operation while no mail service is set up", async () => {
    const real = await createTestApp({ demoMode: false });
    const principal = await app.as("customer");
    const invoice = (await real.services.portal.snapshot(principal)).invoices[0];
    expect((await expectError(real.services.invoices.send(principal, invoice.id))).message).toContain("Platzhalter");
    expect(real.mailer.sent).toHaveLength(0);
  });

  it("keeps existing documents read-only for customers", async () => {
    const invoice = (await snapshot()).invoices[0];
    const error = await expectError(app.services.invoices.update(await app.as("customer"), invoice.id, { ...invoice }));
    expect(error.message).toBe(DENIED.invoiceReadOnly);
  });
});

describe("AiDocumentService", () => {
  it("creates a new legal entity, a 'Klärfall' contract and a location from a customer upload", async () => {
    const customer = await app.as("customer");
    const analysis = await app.services.ai.analyzeInvoice(customer, null, "new");
    expect(analysis.fileName).toBe("Jahresabrechnung_Hotel_Nordstern_2025.pdf");

    await app.services.ai.importInvoice(customer, analysis);
    const data = await snapshot();
    expect(data.entities.at(-1)).toMatchObject({ code: "GE-004", name: "Nordstern Hotelbetrieb GmbH", sites: ["Hotel Nordstern Bremen"] });
    // The date printed on the bill counts, not the day of the upload.
    expect(data.invoices.some((i) => i.date === analysis.data.invoiceDate)).toBe(true);
    expect(data.contracts.find((c) => c.meter === "DE000994410287")).toMatchObject({ status: "Klärfall", number: `KI-${year}-1513` });
    expect(data.locations.find((l) => l.name === "Hotel Nordstern Bremen")).toMatchObject({ costCenter: "KI-NEU", meters: 1 });
    expect(data.invoices.at(-1)).toMatchObject({ state: "In Prüfung", amount: "42.118,35 €" });
    expect(data.audit[0]).toMatchObject({ title: "Gesellschaft durch KI angelegt", actor: "Max Mustermann · Kunde · KI-Assistent" });
  });

  it("assigns an invoice of a known company to the existing entity", async () => {
    const service = await app.as("service");
    await app.services.ai.importInvoice(service, await app.services.ai.analyzeInvoice(service, null, "existing"));
    const data = await snapshot();
    expect(data.entities).toHaveLength(3);
    expect(data.entities[0].meters).toBe(5); // 4 meters in the demo data + the new one
    expect(data.contracts.find((c) => c.meter === "DE000778245119")?.status).toBe("Aktiv");
    expect(data.audit[0].title).toBe("Rechnung durch KI zugeordnet");
  });

  it("keeps meter reading and yearly consumption apart and stores the reading with its day", async () => {
    const customer = await app.as("customer");
    const { fileName, data } = await app.services.ai.analyzeInvoice(customer, null, "new");
    const load = (change: Partial<typeof data>) => app.services.ai.importInvoice(customer, { fileName, data: { ...data, ...change } });

    await load({ meter: "27 196 567", consumption: "", reading: "63438,1 kWh", readingDate: "20.12.2025" });
    const first = await snapshot();
    const contract = first.contracts.find((c) => c.meter === "27 196 567")!;
    expect(contract.consumption).toBe("Offen");
    const readings = () => snapshot().then((s) => s.readings.filter((r) => r.contractId === contract.id));
    expect(await readings()).toMatchObject([{ value: 63438.1, unit: "kWh", readOn: "20.12.2025", source: "rechnung" }]);

    // The same meter again: no second contract, the next reading joins its history.
    await load({ meter: "27196567", reading: "64.000", readingDate: "22.12.2025" });
    expect(await readings()).toHaveLength(2);
    expect((await snapshot()).contracts).toHaveLength(first.contracts.length);

    for (const wrong of [{ reading: "abc" }, { readingDate: "" }, { readingDate: "01.01.2099" }]) {
      expect((await expectError(load(wrong))).status).toBe(400);
    }
    await load({ reading: "", readingDate: "" }); // a bill without a reading is fine
  });

  it("finds the building itself when the bill does not name it", async () => {
    const customer = await app.as("customer");
    const { fileName, data } = await app.services.ai.analyzeInvoice(customer, null, "new");
    const load = (change: Partial<typeof data>) => app.services.ai.importInvoice(customer, { fileName, data: { ...data, site: "", ...change } });
    const before = await snapshot();
    const [known] = before.contracts;

    await load({ meter: known.meter });
    expect((await snapshot()).invoices.at(-1)?.site).toBe(known.site);
    await load({ meter: "1NEU0001", address: before.locations[0].address });
    expect((await snapshot()).contracts.find((c) => c.meter === "1NEU0001")?.site).toBe(before.locations[0].name);
    expect((await snapshot()).locations).toHaveLength(before.locations.length);
    await load({ meter: "1NEU0002", address: "Neuer Weg 3, 34117 Kassel" });
    expect((await snapshot()).locations.at(-1)?.name).toBe("Neuer Weg 3, 34117 Kassel");
    expect((await expectError(load({ meter: "1NEU0003", address: "" }))).status).toBe(400);
  });

  it("refuses AI uploads for readers", async () => {
    const error = await expectError(app.services.ai.analyzeInvoice(await app.as("customer", "Leser"), null, "new"));
    expect(error.message).toBe(DENIED.noUpload);
  });
});

describe("EmployeeService", () => {
  const employee = {
    firstName: "Lena",
    lastName: "Schulz",
    email: "lena@muster-immobilien.de",
    password: "passwort-123",
    active: true,
    rights: DEFAULT_EMPLOYEE_RIGHTS,
  };

  it("requires the admin login", async () => {
    const error = await expectError(app.services.employees.save(await app.as("customer"), employee));
    expect(error.message).toBe(DENIED.adminOnly);
  });

  it("creates an account and updates it by id, keeping the password when left empty", async () => {
    await allowUsers(app, 5);
    const admin = await app.as("admin");
    await app.services.employees.save(admin, employee);
    const [created] = (await snapshot()).employees;
    await app.services.employees.save(admin, {
      ...employee,
      id: created.id,
      password: "",
      rights: { ...employee.rights, contractsEdit: true },
    });

    const { employees } = await snapshot();
    expect(employees).toHaveLength(1);
    expect(employees[0].rights.contractsEdit).toBe(true);
    await expect(app.services.auth.loginWithPassword(employee.email, "passwort-123")).resolves.toBeTypeOf("string");
  });

  it("requires a password of at least 8 characters for a new account", async () => {
    const error = await expectError(app.services.employees.save(await app.as("admin"), { ...employee, password: "kurz" }));
    expect(error.status).toBe(400);
  });
});

describe("tenant isolation", () => {
  it("never lets a principal touch another tenant's records", async () => {
    const victimContract = (await snapshot()).contracts[0];
    const [other] = await app.db.insert(tenants).values({ name: "Andere GmbH", planId: "meters-100" }).returning();
    const intruder = { ...(await app.as("service")), tenantId: other.id };

    const error = await expectError(app.services.contracts.remove(intruder, victimContract.id));
    expect(error.status).toBe(404);
    expect((await app.services.portal.snapshot(intruder)).contracts).toHaveLength(0);
  });
});

describe("DemoService", () => {
  it("restores the seed state", async () => {
    const service = await app.as("service");
    await app.services.contracts.remove(service, (await snapshot()).contracts[0].id);
    await app.services.company.updateProfile(service, { name: "Umbenannt GmbH", logo: "", billEmail: "" });
    await app.services.demo.reset(service);

    const data = await snapshot();
    expect(data.contracts).toHaveLength(13);
    expect(data.company.name).toBe("Muster Immobilien GmbH");
    expect(data.audit).toHaveLength(3);
  });
});
