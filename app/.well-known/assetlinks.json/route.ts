/** GET /.well-known/assetlinks.json – Android App Links: invitation links open the app. */
import { NextResponse } from "next/server";
import { getConfig } from "@/server/config/env";

export const dynamic = "force-dynamic";

/** Lists the app allowed to handle portal links; empty until the app is signed. */
export function GET() {
  const { androidPackage, androidCertSha256 } = getConfig().nativeApp;
  const statements = androidCertSha256
    ? [
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: { namespace: "android_app", package_name: androidPackage, sha256_cert_fingerprints: [androidCertSha256] },
        },
      ]
    : [];
  return NextResponse.json(statements);
}
