/**
 * Connection to WhatsApp. The portal depends only on this interface:
 *   WHATSAPP_ACCESS_TOKEN set → Meta's WhatsApp Cloud API
 *   otherwise                 → nothing is sent; only the demo can receive (its own sample messages)
 * API reference: https://developers.facebook.com/docs/whatsapp/cloud-api
 */
import type { UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import { MAX_UPLOAD_BYTES, SUPPORTED_MEDIA_TYPES } from "@/server/ai/DocumentAnalyzer";
import type { AppConfig } from "@/server/config/env";
import { ConflictError, ValidationError } from "@/server/core/errors";

const GRAPH_URL = "https://graph.facebook.com";
const TIMEOUT_MS = 20_000;
/** Meta serves the files only from its own hosts; the token must never go anywhere else. */
const MEDIA_HOST = /(^|\.)(facebook\.com|fbcdn\.net|fbsbx\.com|whatsapp\.net)$/;

export interface WhatsAppGateway {
  /** False while no access data is configured. */
  readonly connected: boolean;
  /** Loads a photo or PDF somebody sent. */
  downloadMedia(mediaId: string, fileName: string): Promise<UploadedDocument>;
  /** Answers a person from the customer's own number. */
  sendText(fromPhoneId: string, to: string, text: string): Promise<void>;
}

/** Used while WhatsApp is not connected: answers appear only in the portal. */
export class OfflineWhatsAppGateway implements WhatsAppGateway {
  readonly connected = false;

  /** Nothing can be loaded without a connection. */
  async downloadMedia(): Promise<UploadedDocument> {
    throw new ConflictError("WhatsApp ist noch nicht verbunden.");
  }

  /** Sends nothing: the answer is only shown in the portal. */
  async sendText(): Promise<void> {}
}

/** Meta's WhatsApp Cloud API. */
export class MetaWhatsAppGateway implements WhatsAppGateway {
  readonly connected = true;

  constructor(
    private readonly accessToken: string,
    private readonly graphVersion: string,
  ) {}

  /** Two steps: ask for the short-lived address of the file, then load it. */
  async downloadMedia(mediaId: string, fileName: string): Promise<UploadedDocument> {
    const info = (await (await this.call(`${GRAPH_URL}/${this.graphVersion}/${encodeURIComponent(mediaId)}`)).json()) as {
      url: string;
      mime_type: string;
      file_size?: number;
    };
    const mediaType = info.mime_type.split(";")[0].trim();
    if (!SUPPORTED_MEDIA_TYPES.some((type) => type === mediaType)) throw new ValidationError("Bitte ein Foto (JPG, PNG, WebP) oder ein PDF senden.");
    if ((info.file_size ?? 0) > MAX_UPLOAD_BYTES) throw new ValidationError("Die Datei ist zu groß (höchstens 20 MB).");
    const address = new URL(info.url);
    if (address.protocol !== "https:" || !MEDIA_HOST.test(address.hostname)) throw new Error("WhatsApp: unexpected media host");
    const bytes = new Uint8Array(await (await this.call(address.href)).arrayBuffer());
    if (bytes.length > MAX_UPLOAD_BYTES) throw new ValidationError("Die Datei ist zu groß (höchstens 20 MB).");
    return { name: fileName, mediaType, bytes };
  }

  /** Sends a text from the customer's number. */
  async sendText(fromPhoneId: string, to: string, text: string): Promise<void> {
    await this.call(`${GRAPH_URL}/${this.graphVersion}/${encodeURIComponent(fromPhoneId)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text } }),
    });
  }

  /** Calls Meta with the access token; the token never appears in an error message. */
  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    const response = await fetch(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${this.accessToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`WhatsApp answered ${response.status}`);
    return response;
  }
}

/** Returns the gateway for the current configuration. */
export function createWhatsAppGateway({ whatsapp }: AppConfig): WhatsAppGateway {
  return whatsapp.accessToken ? new MetaWhatsAppGateway(whatsapp.accessToken, whatsapp.graphVersion) : new OfflineWhatsAppGateway();
}
