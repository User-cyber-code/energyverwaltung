/**
 * What Meta sends to /api/whatsapp/webhook: checks that a request really
 * comes from Meta and turns its nested JSON into simple messages.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** One message a person sent to a customer's number. */
export type IncomingMessage = {
  /** Meta's id of the number that received it (= which customer). */
  phoneId: string;
  messageId: string;
  /** Sender, digits only with country code. */
  from: string;
  text: string;
  /** Photo or document, if one was sent. */
  media: { id: string; fileName: string } | null;
};

/** Compares two texts without revealing by timing how much of them matches. */
export function sameSecret(given: string, expected: string): boolean {
  /** Hash with a fixed length, so the comparison takes the same time for every text. */
  const digest = (value: string) => createHmac("sha256", "compare").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** True when the body was signed with our app secret (header X-Hub-Signature-256). */
export function isSignedByMeta(rawBody: string, signature: string | null, appSecret: string): boolean {
  if (!signature) return false;
  return sameSecret(signature, `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`);
}

const media = z.object({ id: z.string(), caption: z.string().optional(), filename: z.string().optional() });
const webhookBody = z.object({
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }).optional(),
            messages: z
              .array(
                z.object({
                  id: z.string(),
                  from: z.string(),
                  text: z.object({ body: z.string() }).optional(),
                  image: media.optional(),
                  document: media.optional(),
                }),
              )
              .optional(),
          }),
        }),
      ),
    }),
  ),
});

/** All messages of a webhook call; delivery receipts and unknown content give an empty list. */
export function parseWebhook(rawBody: string): IncomingMessage[] {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return [];
  }
  const parsed = webhookBody.safeParse(json);
  if (!parsed.success) return [];
  return parsed.data.entry
    .flatMap((entry) => entry.changes)
    .flatMap(({ value }) =>
      (value.messages ?? []).map((message) => {
        const file = message.image ?? message.document;
        return {
          phoneId: value.metadata?.phone_number_id ?? "",
          messageId: message.id,
          from: message.from.replace(/\D/g, ""),
          text: (message.text?.body ?? file?.caption ?? "").slice(0, 2000),
          media: file ? { id: file.id, fileName: (file.filename ?? (message.image ? "Foto aus WhatsApp.jpg" : "Dokument aus WhatsApp.pdf")).slice(0, 200) } : null,
        };
      }),
    );
}
