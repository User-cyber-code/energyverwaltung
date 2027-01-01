/**
 * Makes a PDF smaller without any extra program:
 *  1. Pictures inside it (scans, photos, logos) are scaled to at most 1600 px
 *     and saved as JPEG again – that is where scanned bills are big.
 *  2. Text, fonts and the rest are unpacked from the PDF's old compression, so
 *     the Brotli step that follows (FileCompressor) can pack them much tighter.
 * Text stays text; only pictures lose a little quality. Signed or encrypted
 * files and anything unusual are left untouched (null).
 */
import { inflateSync } from "node:zlib";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, type PDFObject } from "pdf-lib";
import sharp from "sharp";

const MAX_SIDE = 1600;
const JPEG_QUALITY = 60;
/** Below this a picture is a logo or icon; not worth touching. */
const MIN_IMAGE_BYTES = 15_000;
/** Upper limit for all unpacked data, so a manipulated file cannot fill the memory. */
const MAX_UNPACKED = 60 * 1024 * 1024;

/** Short form for a PDF name object. */
const name = (key: string) => PDFName.of(key);

/** Returns the rewritten PDF, or null when it has to stay as it is. */
export async function shrinkPdf(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).includes("/ByteRange")) return null; // signed
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    const pages = pdf.getPageCount();
    let budget = MAX_UNPACKED;

    for (const [ref, object] of pdf.context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream)) continue;
      const { dict } = object;
      const filter = onlyFilter(dict.lookup(name("Filter")));

      if (dict.lookup(name("Subtype")) === name("Image")) {
        const smaller = filter === "/DCTDecode" ? await smallerJpeg(dict, object.contents) : null;
        if (smaller) pdf.context.assign(ref, smaller);
      } else if (filter === "/FlateDecode" && !dict.has(name("DecodeParms"))) {
        const unpacked = new Uint8Array(inflateSync(object.contents, { maxOutputLength: budget }));
        budget -= unpacked.length;
        dict.delete(name("Filter"));
        pdf.context.assign(ref, PDFRawStream.of(dict, unpacked));
      }
    }

    const saved = await pdf.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
    const check = await PDFDocument.load(saved, { updateMetadata: false });
    return pages > 0 && check.getPageCount() === pages ? saved : null;
  } catch (error) {
    console.warn("[storage] PDF kept as it is:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** The stream's filter if there is exactly one, e.g. "/DCTDecode". */
function onlyFilter(filter: PDFObject | undefined): string | null {
  const single = filter instanceof PDFArray && filter.size() === 1 ? filter.lookup(0) : filter;
  return single instanceof PDFName ? single.toString() : null;
}

/** The picture scaled down and saved again, or null if that does not help. */
async function smallerJpeg(dict: PDFDict, jpeg: Uint8Array): Promise<PDFRawStream | null> {
  if (jpeg.length < MIN_IMAGE_BYTES) return null;
  const { channels } = await sharp(jpeg).metadata();
  if (channels !== 1 && channels !== 3) return null; // CMYK print pictures keep their colours
  const { data, info } = await sharp(jpeg)
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .toColourspace(channels === 1 ? "b-w" : "srgb")
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  if (data.length >= jpeg.length || info.channels !== channels) return null;
  dict.set(name("Width"), PDFNumber.of(info.width));
  dict.set(name("Height"), PDFNumber.of(info.height));
  dict.delete(name("DecodeParms"));
  return PDFRawStream.of(dict, new Uint8Array(data));
}
