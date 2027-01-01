/**
 * Used in real operation when the AI cannot read anything (no API key, or no
 * file chosen). It refuses with a clear message, so sample values can never
 * end up in a real customer's data.
 */
import { ValidationError } from "@/server/core/errors";
import type { DocumentAnalyzer } from "./DocumentAnalyzer";

export class UnavailableDocumentAnalyzer implements DocumentAnalyzer {
  constructor(private readonly reason: string) {}

  /** Refuses to read a bill. */
  analyzeInvoice = () => this.refuse();
  /** Refuses to read a letter. */
  analyzeLetter = () => this.refuse();
  /** Refuses to read a meter photo. */
  analyzeMeterPhoto = () => this.refuse();
  /** Refuses to read the readings of a bill. */
  analyzeBillReadings = () => this.refuse();

  /** Common answer of all methods: the reason as a message for the user. */
  private async refuse(): Promise<never> {
    throw new ValidationError(this.reason);
  }
}
