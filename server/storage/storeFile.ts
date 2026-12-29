/** Saves uploads (meter photo, bill, contract document) compressed in `stored_files` and unpacks them again. */
import type { Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { storedFiles } from "@/server/db/schema";
import { FileCompressor, type CompressedFile, type StoredEncoding } from "./FileCompressor";

/**
 * "evidence" = document attached to a contract or change request, "letter" = supplier letter taken into a contract,
 * "inbox" = arrived by WhatsApp and waits for an answer, "mandate" = signed power of attorney.
 */
export type StoredFileKind = "meter_photo" | "bill" | "evidence" | "letter" | "inbox" | "mandate";

/** The kinds listed as documents of a contract. */
export const CONTRACT_DOCUMENT_KINDS: StoredFileKind[] = ["evidence", "letter"];

/** A stored file, unpacked again. */
export type FileDownload = { fileName: string; mediaType: string; bytes: Uint8Array };

/** Turns a database row back into the file the user can open. */
export function unpackFile(row: typeof storedFiles.$inferSelect): FileDownload {
  return { fileName: row.fileName, mediaType: row.mediaType, bytes: FileCompressor.restore(row.encoding as StoredEncoding, row.data) };
}

/** Stores the file inside the caller's transaction and returns its id. */
export async function storeFile(
  db: Database,
  principal: Principal,
  contractId: number | null,
  kind: StoredFileKind,
  file: CompressedFile,
  /** The bill the file belongs to, or a note shown next to the file. */
  details: { invoiceId?: number; note?: string } = {},
): Promise<number> {
  const [row] = await db
    .insert(storedFiles)
    .values({
      tenantId: principal.tenantId,
      contractId,
      ...details,
      kind,
      fileName: file.fileName,
      mediaType: file.mediaType,
      encoding: file.encoding,
      originalBytes: file.originalBytes,
      storedBytes: file.bytes.length,
      data: file.bytes,
      createdBy: principal.userId,
    })
    .returning({ id: storedFiles.id });
  return row.id;
}
