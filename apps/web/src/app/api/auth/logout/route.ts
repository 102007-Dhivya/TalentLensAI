import { NextResponse } from "next/server";
import { clearRecruiterSession } from "@/lib/auth";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  await clearRecruiterSession();
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
