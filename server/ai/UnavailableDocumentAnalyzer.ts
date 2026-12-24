/**
 * Used in real operation when the AI cannot read anything (no API key, or no
 * file chosen). It refuses with a clear message, so sample values can never
 * end up in a real customer's data.
 */
import { ValidationError } from "@/server/core/errors";
import type { DocumentAnalyzer } from "./DocumentAnalyzer";

export class UnavailableDocumentAnalyzer implements DocumentAnalyzer {
  constructor(private readonly reason: string) {}

  analyzeInvoice = () => this.refuse();
  analyzeLetter = () => this.refuse();
  analyzeMeterPhoto = () => this.refuse();
  analyzeBillReadings = () => this.refuse();

  private async refuse(): Promise<never> {
    throw new ValidationError(this.reason);
  }
}
