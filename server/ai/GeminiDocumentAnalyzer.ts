/**
 * Document recognition with Google Gemini (REST `generateContent`, no SDK).
 * The answer is requested as JSON in the given schema and checked with Zod.
 */
import { z } from "zod";
import { ValidationError } from "@/server/core/errors";
import type { DocumentAnalyzer, UploadedDocument } from "./DocumentAnalyzer";
import { ModelDocumentAnalyzer, SYSTEM_PROMPT, UNREADABLE } from "./ModelDocumentAnalyzer";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const RETRY_PAUSES_MS = [2_000, 5_000];
const TIMEOUT_MS = 90_000;

/** The part of Google's answer that is used. */
type GeminiAnswer = { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };

export class GeminiDocumentAnalyzer extends ModelDocumentAnalyzer {
  /** `fallback` answers requests without a file. */
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    fallback: DocumentAnalyzer,
  ) {
    super(fallback);
  }

  /** Sends the pages to Gemini and returns its answer, checked against the schema. */
  protected async extract<T>(files: UploadedDocument[], instruction: string, schema: z.ZodType<T>): Promise<T> {
    const pages = files.map((file) => ({ inlineData: { mimeType: file.mediaType, data: Buffer.from(file.bytes).toString("base64") } }));
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [...pages, { text: instruction }] }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: z.toJSONSchema(schema) },
    });
    // Google answers 503 for short moments of high demand: try again before giving up.
    let response = await this.post(body);
    for (const pause of RETRY_PAUSES_MS) {
      if (response.status !== 503) break;
      await new Promise((resolve) => setTimeout(resolve, pause));
      response = await this.post(body);
    }
    if (!response.ok) {
      // Google's text explains the reason (wrong key, unknown model, …); it does not contain the key.
      console.error("[ai] Gemini", response.status, (await response.text()).slice(0, 500));
      throw new ValidationError(GeminiDocumentAnalyzer.reason(response.status));
    }
    const answer = (await response.json()) as GeminiAnswer;
    const text = (answer.candidates?.[0]?.content?.parts ?? []).filter((part) => !part.thought).map((part) => part.text ?? "").join("");
    return GeminiDocumentAnalyzer.parse(text, schema);
  }

  /** One HTTP call. The key travels only in a header, never in the address or in a log. */
  private post(body: string): Promise<Response> {
    return fetch(`${API}/${this.model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((error: unknown) => {
      console.error("[ai] Gemini not reachable", error);
      throw new ValidationError("Die KI-Erkennung ist gerade nicht erreichbar. Bitte später erneut versuchen.");
    });
  }

  /** Message for the user by HTTP status. */
  private static reason(status: number): string {
    if (status === 401 || status === 403) return "Der KI-Schlüssel wird nicht akzeptiert. Bitte GEMINI_API_KEY prüfen.";
    if (status === 429) return "Das Kontingent der KI-Erkennung ist gerade aufgebraucht. Bitte später erneut versuchen.";
    return "Die KI-Erkennung ist gerade nicht verfügbar. Bitte später erneut versuchen.";
  }

  /** An empty (blocked), cut-off or differently shaped answer is refused, never guessed. */
  private static parse<T>(text: string, schema: z.ZodType<T>): T {
    try {
      return schema.parse(JSON.parse(text));
    } catch {
      throw new ValidationError(UNREADABLE);
    }
  }
}
