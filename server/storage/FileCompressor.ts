/**
 * Shrinks every uploaded file before it is stored, so meter photos and bills
 * cost as little storage as possible.
 *
 * Images (JPEG/PNG/WebP from the phone camera)
 *   → turned upright (EXIF), scaled down to at most 1600 px on the long side
 *     and saved as WebP. Meter digits stay clearly readable; a typical phone
 *     photo shrinks to roughly a quarter of its size.
 *
 * PDFs (bills)
 *   0. Pictures inside the PDF are made smaller and the rest is prepared for
 *      step 2 (see shrinkPdf.ts); needs no extra program.
 *   1. If Ghostscript is installed (GHOSTSCRIPT_PATH), the PDF is rewritten
 *      with the "/ebook" preset: embedded scans and pictures are downsampled
 *      to 150 dpi, which usually saves 50–90 % on scanned bills.
 *   2. Then the bytes are packed with Brotli (built into Node.js). The file is
 *      unpacked again when it is downloaded (`restore`).
 *   The smallest result wins, so a file never grows.
 *
 * Everything runs on the server, so customers can upload straight from the
 * phone without any extra app.
 */
import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { brotliCompressSync, brotliDecompressSync, constants as zlibConstants } from "node:zlib";
import sharp from "sharp";
import type { UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import { shrinkPdf } from "./shrinkPdf";

/** How the stored bytes must be unpacked: "identity" = as is, "br" = Brotli. */
export type StoredEncoding = "identity" | "br";

/** The file as it goes into the database. */
export type CompressedFile = {
  /** Original name with the extension of the stored format (photo.jpg → photo.webp). */
  fileName: string;
  /** Media type of the file after unpacking, e.g. "image/webp". */
  mediaType: string;
  encoding: StoredEncoding;
  bytes: Uint8Array;
  /** Size of the upload before compression, for the "gespart" note. */
  originalBytes: number;
};

/** Long side of stored photos in pixels – enough to read every meter digit. */
const MAX_IMAGE_SIDE = 1600;
/** WebP quality 0–100; 62 keeps digits and barcodes sharp at a small size. */
const WEBP_QUALITY = 62;
/** Brotli is kept only if it saves at least this share (unpacking costs a little CPU). */
const MIN_BROTLI_SAVING = 0.05;

const run = promisify(execFile);

export class FileCompressor {
  /**
   * @param ghostscriptPath Path to gswin64c.exe / gs; undefined = skip step 1 for PDFs.
   * @param workDir Folder for Ghostscript's temporary files (kept inside the project, not on C:).
   */
  constructor(
    private readonly ghostscriptPath: string | undefined,
    private readonly workDir = path.join(process.cwd(), ".data", "tmp"),
  ) {}

  /** Compresses one upload with the method that fits its type. */
  async compress(file: UploadedDocument): Promise<CompressedFile> {
    if (file.mediaType.startsWith("image/")) return this.compressImage(file);
    if (file.mediaType === "application/pdf") return this.compressPdf(file);
    return FileCompressor.packed(file.name, file.mediaType, file.bytes, file.bytes.length);
  }

  /** Returns the original bytes of a stored file (undoes the Brotli step). */
  static restore(encoding: StoredEncoding, bytes: Uint8Array): Uint8Array {
    return encoding === "br" ? new Uint8Array(brotliDecompressSync(bytes)) : bytes;
  }

  /** Photo → upright, at most 1600 px, WebP. Keeps the original if WebP is not smaller. */
  private async compressImage(file: UploadedDocument): Promise<CompressedFile> {
    const webp = await sharp(file.bytes)
      .rotate() // applies the EXIF orientation of phone photos
      .resize({ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY, effort: 6 })
      .toBuffer();
    if (webp.length >= file.bytes.length) {
      return { fileName: file.name, mediaType: file.mediaType, encoding: "identity", bytes: file.bytes, originalBytes: file.bytes.length };
    }
    return {
      fileName: file.name.replace(/\.[^.]+$/, "") + ".webp",
      mediaType: "image/webp",
      encoding: "identity", // WebP is already compressed; Brotli would not help
      bytes: new Uint8Array(webp),
      originalBytes: file.bytes.length,
    };
  }

  /** PDF → every available method, each packed with Brotli; the smallest is stored. */
  private async compressPdf(file: UploadedDocument): Promise<CompressedFile> {
    const versions = [file.bytes, await shrinkPdf(file.bytes), await this.ghostscript(file.bytes)].filter((version) => version !== null);
    return versions
      .map((version) => FileCompressor.packed(file.name, file.mediaType, version, file.bytes.length))
      .reduce((best, next) => (next.bytes.length < best.bytes.length ? next : best));
  }

  /**
   * Rewrites the PDF with Ghostscript's "/ebook" preset. Returns null when
   * Ghostscript is not configured or fails (the upload must never fail
   * just because compression was not possible).
   */
  private async ghostscript(pdf: Uint8Array): Promise<Uint8Array | null> {
    if (!this.ghostscriptPath) return null;
    await mkdir(this.workDir, { recursive: true });
    const id = randomUUID();
    const input = path.join(this.workDir, `${id}-in.pdf`);
    const output = path.join(this.workDir, `${id}-out.pdf`);
    try {
      await writeFile(input, pdf);
      await run(this.ghostscriptPath, [
        "-sDEVICE=pdfwrite",
        "-dPDFSETTINGS=/ebook",
        "-dCompatibilityLevel=1.5",
        "-dNOPAUSE",
        "-dBATCH",
        "-dQUIET",
        `-sOutputFile=${output}`,
        input,
      ]);
      return new Uint8Array(await readFile(output));
    } catch (error) {
      console.warn("[storage] Ghostscript compression skipped:", error instanceof Error ? error.message : error);
      return null;
    } finally {
      await Promise.all([rm(input, { force: true }), rm(output, { force: true })]);
    }
  }

  /** Packs bytes with Brotli when that saves at least 5 %, otherwise stores them as they are. */
  private static packed(fileName: string, mediaType: string, bytes: Uint8Array, originalBytes: number): CompressedFile {
    const brotli = brotliCompressSync(bytes, {
      params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11, [zlibConstants.BROTLI_PARAM_SIZE_HINT]: bytes.length },
    });
    const worthIt = brotli.length <= bytes.length * (1 - MIN_BROTLI_SAVING);
    return {
      fileName,
      mediaType,
      encoding: worthIt ? "br" : "identity",
      bytes: worthIt ? new Uint8Array(brotli) : bytes,
      originalBytes,
    };
  }
}
