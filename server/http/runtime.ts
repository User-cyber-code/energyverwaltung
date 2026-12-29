/**
 * Process-wide service container for the running web server
 * (tests build their own with `createServices`).
 */
import "server-only";
import { createDocumentAnalyzer } from "@/server/ai/createDocumentAnalyzer";
import { getConfig } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import { createMailer } from "@/server/mail/Mailer";
import { createServices, type Services } from "@/server/services";
import { createWhatsAppGateway } from "@/server/whatsapp/WhatsAppGateway";

/** Process-wide, see the note in server/db/client.ts. */
const holder = globalThis as typeof globalThis & { __loreServices?: Promise<Services> };

/** Returns the shared services, connecting to the database on first use. */
export function getServices(): Promise<Services> {
  holder.__loreServices ??= (async () => {
    const config = getConfig();
    return createServices({
      db: await getDb(),
      config,
      mailer: createMailer(config),
      analyzer: createDocumentAnalyzer(config),
      whatsapp: createWhatsAppGateway(config),
    });
  })();
  return holder.__loreServices;
}
