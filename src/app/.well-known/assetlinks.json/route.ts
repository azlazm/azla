import { NextResponse } from "next/server";
import { assetLinks } from "@/lib/pwa/assetlinks";

export const dynamic = "force-dynamic";

/** Set ANDROID_PACKAGE_NAME and ANDROID_CERT_SHA256 (comma separated) in the hosting settings. */
export function GET() {
  return NextResponse.json(assetLinks(process.env.ANDROID_PACKAGE_NAME, process.env.ANDROID_CERT_SHA256));
}
