/** Saves one compressed upload (meter photo, bill, proof of a request) in `stored_files`. */
import type { Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { storedFiles } from "@/server/db/schema";
import type { CompressedFile } from "./FileCompressor";

/** "evidence" = document attached to a change request. */
export type StoredFileKind = "meter_photo" | "bill" | "evidence";

/** Stores the file inside the caller's transaction and returns its id. */
export async function storeFile(
  db: Database,
  principal: Principal,
  contractId: number | null,
  kind: StoredFileKind,
  file: CompressedFile,
  invoiceId: number | null = null,
): Promise<number> {
  const [row] = await db
    .insert(storedFiles)
    .values({
      tenantId: principal.tenantId,
      contractId,
      invoiceId,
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
