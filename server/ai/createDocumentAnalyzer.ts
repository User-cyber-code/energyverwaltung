/** Chooses the document analyzer based on the configuration. */
import type { AppConfig } from "@/server/config/env";
import { ClaudeDocumentAnalyzer } from "./ClaudeDocumentAnalyzer";
import { DemoDocumentAnalyzer } from "./DemoDocumentAnalyzer";
import type { DocumentAnalyzer } from "./DocumentAnalyzer";
import { GeminiDocumentAnalyzer } from "./GeminiDocumentAnalyzer";
import { UnavailableDocumentAnalyzer } from "./UnavailableDocumentAnalyzer";

/**
 * ANTHROPIC_API_KEY set → Claude reads the files; otherwise GEMINI_API_KEY →
 * Gemini. Without a key (or without a file) the demo answers with sample
 * values, real operation refuses.
 */
export function createDocumentAnalyzer(config: AppConfig): DocumentAnalyzer {
  /** What answers when no AI can be asked: samples in the demo, a clear message in real operation. */
  const withoutModel = (reason: string) => (config.demoMode ? new DemoDocumentAnalyzer() : new UnavailableDocumentAnalyzer(reason));
  const withoutFile = withoutModel("Bitte zuerst ein Dokument auswählen.");
  if (config.anthropicApiKey) return new ClaudeDocumentAnalyzer(config.anthropicApiKey, config.anthropicModel, withoutFile);
  if (config.geminiApiKey) return new GeminiDocumentAnalyzer(config.geminiApiKey, config.geminiModel, withoutFile);
  return withoutModel("Die KI-Erkennung ist noch nicht eingerichtet. Es wurde nichts gespeichert. Bitte tragen Sie die Daten von Hand ein.");
}
