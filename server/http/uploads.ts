/** Reads and validates uploaded files from a multipart/form-data request. */
import "server-only";
import { MAX_UPLOAD_BYTES, SUPPORTED_MEDIA_TYPES, type UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import { ValidationError } from "@/server/core/errors";
import { meterUploadOptions, type MeterUploadOptions } from "@/server/services/inputs";
import type { NextRequest } from "next/server";
import type { z } from "zod";
import { ensureAnnouncedSize, parseBody, parseJson, parseWith } from "./apiRoute";

/** Most files accepted in one upload (e.g. the pages of a photographed bill). */
const MAX_FILES = 10;
/** All files of one upload together; more would not fit into the memory of a small server. */
const MAX_FORM_BYTES = 60 * 1024 * 1024;

/** Reads an upload form after checking its total size. */
export async function readForm(request: NextRequest): Promise<FormData> {
  ensureAnnouncedSize(request, MAX_FORM_BYTES);
  return request.formData().catch(() => {
    throw new ValidationError("Ungültige Anfrage.");
  });
}

/** Returns the uploaded file of form field `field`, or null when none was sent. */
export async function readOptionalUpload(form: FormData, field = "file"): Promise<UploadedDocument | null> {
  const value = form.get(field);
  return value instanceof File && value.size > 0 ? toDocument(value) : null;
}

/** Returns every file of form field `field`; at least one is required. */
export async function readUploads(form: FormData, field = "file"): Promise<UploadedDocument[]> {
  const files = form.getAll(field).filter((value): value is File => value instanceof File && value.size > 0);
  if (files.length === 0) throw new ValidationError("Bitte eine Datei auswählen.");
  if (files.length > MAX_FILES) throw new ValidationError(`Bitte höchstens ${MAX_FILES} Dateien auf einmal hochladen.`);
  return Promise.all(files.map(toDocument));
}

/**
 * Body of a form that may carry one document: plain JSON, or multipart with
 * the JSON in field `data` and the document in field `file`.
 */
export async function parseBodyWithFile<T extends z.ZodType>(
  request: NextRequest,
  schema: T,
): Promise<{ data: z.infer<T>; file: UploadedDocument | null }> {
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    return { data: await parseBody(request, schema), file: null };
  }
  const form = await readForm(request);
  return { data: parseJson(schema, String(form.get("data"))), file: await readOptionalUpload(form) };
}

/** Checks type and size and reads the file into memory. */
async function toDocument(file: File): Promise<UploadedDocument> {
  if (!(SUPPORTED_MEDIA_TYPES as readonly string[]).includes(file.type)) {
    throw new ValidationError("Bitte eine PDF-, JPG-, PNG- oder WebP-Datei hochladen.");
  }
  if (file.size > MAX_UPLOAD_BYTES) throw new ValidationError("Die Datei ist zu groß (maximal 20 MB).");
  return { name: file.name, mediaType: file.type, bytes: new Uint8Array(await file.arrayBuffer()) };
}

/**
 * The optional fields sent with a meter photo or a bill: the meter the user
 * picked, the reading date, or the details of a meter confirmed as NEW.
 * Empty form fields count as "not sent".
 */
export function readMeterUploadOptions(form: FormData): MeterUploadOptions {
  /** Value of a form field; an empty one counts as not sent. */
  const field = (name: string) => form.get(name) || undefined;
  return parseWith(meterUploadOptions, {
    contractId: field("contractId"),
    confirmed: field("confirmed"),
    readOn: field("readOn"),
    newMeterAddress: field("newMeterAddress"),
    newMeterType: field("newMeterType"),
    newMeterProvider: field("newMeterProvider"),
  });
}
