/**
 * Entrance for WhatsApp messages (called by Meta, not by the portal).
 *  GET  – Meta checks the address once with our verify token.
 *  POST – new messages; only accepted with Meta's signature.
 * The answer goes out at once and the photo is read afterwards, because Meta
 * repeats a call that takes too long.
 */
import { after, NextResponse, type NextRequest } from "next/server";
import { getConfig } from "@/server/config/env";
import { getServices } from "@/server/http/runtime";
import { isSignedByMeta, parseWebhook, sameSecret } from "@/server/whatsapp/webhook";

/** Webhook calls contain only text and ids; photos are loaded separately. */
const MAX_BODY_BYTES = 1_000_000;

/** Meta's one-time check of the address: answers only to our verify token. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { verifyToken } = getConfig().whatsapp;
  const query = request.nextUrl.searchParams;
  const isValid = verifyToken && query.get("hub.mode") === "subscribe" && sameSecret(query.get("hub.verify_token") ?? "", verifyToken);
  return isValid ? new NextResponse(query.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } }) : new NextResponse(null, { status: 403 });
}

/** Receives messages: checks Meta's signature, answers at once and handles them afterwards. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const { appSecret } = getConfig().whatsapp;
  if (!appSecret) return new NextResponse(null, { status: 404 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return new NextResponse(null, { status: 413 });
  const body = await request.text();
  if (!isSignedByMeta(body, request.headers.get("x-hub-signature-256"), appSecret)) return new NextResponse(null, { status: 403 });
  after(async () => {
    const { whatsapp } = await getServices();
    // One after the other: several photos at once would need a lot of memory.
    for (const message of parseWebhook(body)) {
      await whatsapp.receive(message).catch((error) => console.error("[whatsapp] message not handled", error));
    }
  });
  return NextResponse.json({ ok: true });
}
