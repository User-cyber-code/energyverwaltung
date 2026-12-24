/**
 * Port for AI document recognition. The rest of the application only knows
 * this interface; whether the answer comes from Claude, Gemini or demo fixtures
 * is decided once in `createDocumentAnalyzer`.
 */
import type {
  ExtractedBillReadings,
  ExtractedInvoice,
  ExtractedLetter,
  ExtractedMeterPhoto,
  InvoiceScenario,
  LetterType,
} from "@/shared/domain";

/** A file uploaded by the user, already read into memory. */
export type UploadedDocument = {
  name: string;
  mediaType: string;
  bytes: Uint8Array;
};

export type InvoiceAnalysisRequest = {
  file: UploadedDocument | null;
  /** Demo scenario chosen in the dialog; used when no real document/AI is available. */
  scenario: InvoiceScenario;
};

export type LetterAnalysisRequest = {
  file: UploadedDocument | null;
  /** Document type chosen in the dialog ("Demo-Dokumenttyp"). */
  declaredType: LetterType;
};

export interface DocumentAnalyzer {
  /** Extracts company, site, meter and billing data from an annual energy bill. */
  analyzeInvoice(request: InvoiceAnalysisRequest): Promise<ExtractedInvoice>;
  /** Recognises the type and key values of a supplier letter. */
  analyzeLetter(request: LetterAnalysisRequest): Promise<ExtractedLetter>;
  /** Reads meter number(s) and the current reading from a photo of a meter. */
  analyzeMeterPhoto(photo: UploadedDocument): Promise<ExtractedMeterPhoto>;
  /** Reads meter, period and the listed readings (with Ableseart A–E) from a bill – PDF or photos of its pages. */
  analyzeBillReadings(pages: UploadedDocument[]): Promise<ExtractedBillReadings>;
}

/** MIME types the AI endpoints accept. */
export const SUPPORTED_MEDIA_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

/** Maximum upload size for AI analysis (well below the API's 32 MB request limit). */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
