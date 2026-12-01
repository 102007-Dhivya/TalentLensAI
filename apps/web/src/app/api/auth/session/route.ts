import { NextResponse } from "next/server";
import { getCurrentRecruiter } from "@/lib/auth";

export async function GET() {
  try {
    const user = await getCurrentRecruiter();
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { user },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Could not read the recruiter session.", error);
    return NextResponse.json(
      { error: "Session service is unavailable." },
      { status: 503 },
    );
  }
}
