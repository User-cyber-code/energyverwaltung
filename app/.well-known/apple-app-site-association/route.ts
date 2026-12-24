/** GET /.well-known/apple-app-site-association – iOS Universal Links for invitation links. */
import { NextResponse } from "next/server";
import { getConfig } from "@/server/config/env";

export const dynamic = "force-dynamic";

/** Names the iOS app allowed to open /invite/* links; empty until the app exists. */
export function GET() {
  const { iosAppId } = getConfig().nativeApp;
  return NextResponse.json({
    applinks: { details: iosAppId ? [{ appIDs: [iosAppId], components: [{ "/": "/invite/*" }] }] : [] },
  });
}
