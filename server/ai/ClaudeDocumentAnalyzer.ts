/**
 * Document recognition with Claude (Anthropic API). The answer is constrained
 * to the Zod schema (structured outputs), so it always has the expected shape.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { ValidationError } from "@/server/core/errors";
import type { DocumentAnalyzer, UploadedDocument } from "./DocumentAnalyzer";
import { ModelDocumentAnalyzer, SYSTEM_PROMPT, UNREADABLE } from "./ModelDocumentAnalyzer";

export class ClaudeDocumentAnalyzer extends ModelDocumentAnalyzer {
  private readonly client: Anthropic;

  /** `fallback` answers requests without a file. */
  constructor(
    apiKey: string,
    private readonly model: string,
    fallback: DocumentAnalyzer,
  ) {
    super(fallback);
    this.client = new Anthropic({ apiKey });
  }

  /**
   * `fallbacks: "default"` lets the API retry on another model if the request
   * is declined by a safety classifier; Claude Haiku has none, so there the
   * user is asked to enter the values by hand.
   */
  protected async extract<T>(files: UploadedDocument[], instruction: string, schema: z.ZodType<T>): Promise<T> {
    const response = await this.client.beta.messages.parse({
      model: this.model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM_PROMPT,
      output_config: { effort: "low", format: betaZodOutputFormat(schema) },
      messages: [{ role: "user", content: [...files.map(ClaudeDocumentAnalyzer.toContentBlock), { type: "text", text: instruction }] }],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      throw new ValidationError(UNREADABLE);
    }
    return response.parsed_output as T;
  }

  /** Builds a PDF document block or an image block for the upload. */
  private static toContentBlock(file: UploadedDocument): Anthropic.Beta.BetaContentBlockParam {
    const data = Buffer.from(file.bytes).toString("base64");
    if (file.mediaType === "application/pdf") {
      return { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
    }
    return {
      type: "image",
      source: { type: "base64", media_type: file.mediaType as "image/jpeg" | "image/png" | "image/webp", data },
    };
  }
}
