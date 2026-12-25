/** Bills as PDF and as ZIP. */
import { inflateRawSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import type { Principal } from "@/server/core/principal";
import { invoices } from "@/server/db/schema";
import { FileCompressor } from "@/server/storage/FileCompressor";
import { storeFile } from "@/server/storage/storeFile";
import { ALL_YEARS, filterInvoicesByYear, listInvoiceYears } from "@/shared/invoiceYears";
import { createTestApp, expectError, type TestApp } from "./helpers";

/** Reads a whole download into memory. */
async function readStream(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  return Buffer.from(await new Response(stream).arrayBuffer());
}

/** Unpacks a ZIP by its directory at the end of the file, as every ZIP program does. */
function unzip(zip: Buffer): Map<string, Buffer> {
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  const files = new Map<string, Buffer>();
  let entry = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    expect(zip.readUInt32LE(entry)).toBe(0x02014b50);
    const [packedSize, size, nameLength, start] = [zip.readUInt32LE(entry + 20), zip.readUInt32LE(entry + 24), zip.readUInt16LE(entry + 28), zip.readUInt32LE(entry + 42)];
    const data = start + 30 + zip.readUInt16LE(start + 26);
    const bytes = inflateRawSync(zip.subarray(data, data + packedSize));
    expect(bytes.length).toBe(size);
    files.set(zip.toString("utf8", entry + 46, entry + 46 + nameLength), bytes);
    entry += 46 + nameLength;
  }
  return files;
}

describe("bill downloads", () => {
  let app: TestApp;
  let customer: Principal;
  let photographed: number;
  const compressor = new FileCompressor(undefined);

  /** Saves a bill with its pages. */
  const saveBill = async (file: string, date: string, pages: { name: string; mediaType: string; bytes: Uint8Array }[]) => {
    const [{ id }] = await app.db.insert(invoices).values({ tenantId: customer.tenantId, file, date, site: "Büro / Süd" }).returning({ id: invoices.id });
    for (const page of pages) await storeFile(app.db, customer, null, "bill", await compressor.compress(page), { invoiceId: id });
    return id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    customer = await app.as("customer");
    const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#dde" } }).png().toBuffer();
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const pdfPage = { name: "rechnung.pdf", mediaType: "application/pdf", bytes: await pdf.save() };
    photographed = await saveBill("Gas.jpg", "03.02.2026", [
      { name: "1.png", mediaType: "image/png", bytes: await photo(300, 400) },
      { name: "2.png", mediaType: "image/png", bytes: await photo(400, 300) },
    ]);
    await saveBill("Strom.pdf", "03.02.2026", [pdfPage]);
    await saveBill("Strom.pdf", "03.02.2026", [pdfPage]);
    await saveBill("Alt.pdf", "05.03.2025", [pdfPage]);
  });

  it("puts photographed pages together into one PDF, upright and sideways", async () => {
    const file = await app.services.invoices.downloadPdf(customer, photographed);
    expect(file.fileName).toBe("2026-02-03 Büro - Süd Gas.pdf");
    const pages = (await PDFDocument.load(file.bytes)).getPages();
    expect(pages.map((page) => page.getWidth() > page.getHeight())).toEqual([false, true]);
  });

  it("packs the bills of one year; equal names get a number", async () => {
    const archive = await app.services.invoices.downloadArchive(customer, "2026");
    expect(archive.fileName).toBe("Rechnungen_2026.zip");
    const files = unzip(await readStream(archive.bytes));
    expect([...files.keys()]).toEqual(["2026-02-03 Büro - Süd Gas.pdf", "2026-02-03 Büro - Süd Strom.pdf", "2026-02-03 Büro - Süd Strom (2).pdf"]);
    for (const bytes of files.values()) expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(unzip(await readStream((await app.services.invoices.downloadArchive(customer, ALL_YEARS)).bytes)).size).toBe(4);
  });

  it("says so when there is no file, and never hands out bills of another customer", async () => {
    const [seeded] = await app.db.select().from(invoices).where(eq(invoices.file, "Abschlagsplan Gas 2026"));
    expect((await expectError(app.services.invoices.downloadPdf(customer, seeded.id))).status).toBe(404);
    expect((await expectError(app.services.invoices.downloadArchive(customer, "2019"))).status).toBe(404);
    const stranger = { ...customer, tenantId: customer.tenantId + 1 };
    expect((await expectError(app.services.invoices.downloadPdf(stranger, photographed))).status).toBe(404);
    expect((await expectError(app.services.invoices.downloadArchive(stranger, ALL_YEARS))).status).toBe(404);
  });

  it("offers the years that have bills", () => {
    const rows = [{ date: "05.03.2024" }, { date: "Offen" }];
    expect(listInvoiceYears(rows)).toEqual([String(new Date().getFullYear()), "2024"]);
    expect(filterInvoicesByYear(rows, "2024")).toHaveLength(1);
    expect(filterInvoicesByYear(rows, ALL_YEARS)).toHaveLength(2);
  });
});
