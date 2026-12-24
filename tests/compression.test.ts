/**
 * Storage compression with the invented sample photos
 * (tests/fixtures/samples): meter photos and photographed bill pages.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { FileCompressor } from "@/server/storage/FileCompressor";

const SAMPLES = path.join(__dirname, "fixtures", "samples");

/** Loads a sample as if it had been uploaded. */
function sample(name: string, mediaType = "image/jpeg") {
  return { name, mediaType, bytes: new Uint8Array(readFileSync(path.join(SAMPLES, name))) };
}

/** A small text-only PDF, written by hand without stream compression (like many generated bills). */
function uncompressedPdf(): Uint8Array {
  const line = "Zaehlerstand 21.10.2026 10.116 kWh Ableseart B verwendet. ";
  const content = `BT /F1 10 Tf 40 800 Td ${Array.from({ length: 60 }, () => `(${line}) Tj 0 -12 Td`).join(" ")} ET`;
  const pdf = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >> endobj",
    `4 0 obj << /Length ${content.length} >> stream`,
    content,
    "endstream endobj",
    "trailer << /Root 1 0 R >>",
    "%%EOF",
  ].join("\n");
  return new TextEncoder().encode(pdf);
}

const compressor = new FileCompressor(undefined);

describe("FileCompressor", () => {
  it.each(["zaehler-digital-landisgyr.jpg", "zaehler-analog-ferraris.jpg", "schlussrechnung-seite-2.jpg"])(
    "stores the photo %s as a much smaller WebP that is still a full-size readable image",
    async (name) => {
      const upload = sample(name);
      const stored = await compressor.compress(upload);

      expect(stored.mediaType).toBe("image/webp");
      expect(stored.fileName).toMatch(/\.webp$/);
      expect(stored.originalBytes).toBe(upload.bytes.length);
      expect(stored.bytes.length).toBeLessThan(upload.bytes.length * 0.75); // at least 25 % saved

      const original = await sharp(upload.bytes).metadata();
      const result = await sharp(stored.bytes).metadata();
      expect(result.format).toBe("webp");
      // Not shrunk below the original size (samples are ≤ 1600 px) – digits stay readable.
      expect(Math.max(result.width!, result.height!)).toBe(Math.min(1600, Math.max(original.width!, original.height!)));
    },
  );

  it("scales a large camera photo down to 1600 px on the long side", async () => {
    const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#8a8f80" } }).jpeg().toBuffer();
    const stored = await compressor.compress({ name: "IMG_1234.jpg", mediaType: "image/jpeg", bytes: new Uint8Array(big) });
    const result = await sharp(stored.bytes).metadata();
    expect([result.width, result.height]).toEqual([1600, 1200]);
  });

  it("packs a PDF with Brotli and restores it byte for byte", async () => {
    const pdf = uncompressedPdf();
    const stored = await compressor.compress({ name: "Schlussrechnung.pdf", mediaType: "application/pdf", bytes: pdf });

    expect(stored.encoding).toBe("br");
    expect(stored.mediaType).toBe("application/pdf");
    expect(stored.bytes.length).toBeLessThan(pdf.length * 0.2);
    expect(Buffer.from(FileCompressor.restore(stored.encoding, stored.bytes)).equals(Buffer.from(pdf))).toBe(true);
  });

  it("shrinks the scans inside a PDF and keeps its pages and text", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const scan = await sharp(sample("schlussrechnung-seite-2.jpg").bytes).resize({ width: 2480 }).jpeg({ quality: 92 }).toBuffer();
    for (const text of ["Rechnung Seite 1", "Rechnung Seite 2"]) {
      const page = pdf.addPage([595, 842]);
      page.drawImage(await pdf.embedJpg(scan), { x: 0, y: 0, width: 595, height: 842 });
      page.drawText(text, { x: 40, y: 800, size: 12, font });
    }
    const original = await pdf.save();
    const stored = await compressor.compress({ name: "Scan.pdf", mediaType: "application/pdf", bytes: original });
    expect(stored.bytes.length).toBeLessThan(original.length * 0.5);

    const restored = await PDFDocument.load(FileCompressor.restore(stored.encoding, stored.bytes));
    expect(restored.getPageCount()).toBe(2);
    const bytes = Buffer.from(await restored.save({ useObjectStreams: false })).toString("latin1");
    expect(bytes).toContain("/Height 1600");
    expect(bytes).toContain(Buffer.from("Rechnung Seite 2").toString("hex").toUpperCase());
  });

  it("never rewrites a signed PDF", async () => {
    const signed = Buffer.concat([uncompressedPdf(), Buffer.from("\n/ByteRange [0 1 2 3]")]);
    const stored = await compressor.compress({ name: "Signiert.pdf", mediaType: "application/pdf", bytes: signed });
    expect(Buffer.from(FileCompressor.restore(stored.encoding, stored.bytes)).equals(signed)).toBe(true);
  });

  it("does not pack a file that Brotli cannot shrink", async () => {
    const random = new Uint8Array(20_000).map(() => Math.floor(Math.random() * 256));
    const stored = await compressor.compress({ name: "scan.pdf", mediaType: "application/pdf", bytes: random });
    expect(stored.encoding).toBe("identity");
    expect(stored.bytes).toBe(random);
  });

  it("skips Ghostscript gracefully when the configured program does not exist", async () => {
    const withMissingGs = new FileCompressor("G:/does-not-exist/gswin64c.exe", path.join(__dirname, "..", ".data", "tmp-test"));
    const stored = await withMissingGs.compress({ name: "a.pdf", mediaType: "application/pdf", bytes: uncompressedPdf() });
    expect(stored.encoding).toBe("br");
  });
});
