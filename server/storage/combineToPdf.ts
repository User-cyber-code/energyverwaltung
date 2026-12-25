/** Turns the stored pages of a bill (photos and/or PDFs) into one PDF for the download. */
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import type { FileDownload } from "./storeFile";

const PDF = "application/pdf";
/** A4 upright, in PDF points. */
const A4 = { short: 595.28, long: 841.89 };
const JPEG_QUALITY = 85;

/** Returns the PDF, or null when a page cannot be converted (e.g. a protected PDF among several files). */
export async function combineToPdf(files: FileDownload[]): Promise<Uint8Array | null> {
  if (files.length === 1 && files[0].mediaType === PDF) return files[0].bytes;
  try {
    const combined = await PDFDocument.create();
    for (const file of files) await (file.mediaType === PDF ? appendPdf(combined, file.bytes) : appendPhoto(combined, file.bytes));
    return await combined.save();
  } catch (error) {
    console.warn("[storage] PDF could not be combined:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Copies all pages of a PDF to the end of `target`. */
async function appendPdf(target: PDFDocument, bytes: Uint8Array): Promise<void> {
  const source = await PDFDocument.load(bytes);
  for (const page of await target.copyPages(source, source.getPageIndices())) target.addPage(page);
}

/** Adds a photo as one A4 page, upright or sideways like the photo itself. */
async function appendPhoto(target: PDFDocument, bytes: Uint8Array): Promise<void> {
  const image = await target.embedJpg(await sharp(bytes).flatten({ background: "#ffffff" }).jpeg({ quality: JPEG_QUALITY }).toBuffer());
  const [width, height] = image.width > image.height ? [A4.long, A4.short] : [A4.short, A4.long];
  const size = image.scaleToFit(width, height);
  target.addPage([width, height]).drawImage(image, { ...size, x: (width - size.width) / 2, y: (height - size.height) / 2 });
}
