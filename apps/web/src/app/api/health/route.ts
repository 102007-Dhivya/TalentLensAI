import { NextResponse } from "next/server";
import { fetchMlHealth, getMlApiBaseUrl } from "@/lib/ml-client";


export async function GET() {
  const mlStatus = await fetchMlHealth();

  return NextResponse.json(
    {
      frontend: {
        status: "ok",
        framework: "Next.js",
        timestampUtc: new Date().toISOString(),
      },
      mlService: {
        baseUrl: getMlApiBaseUrl(),
        ...mlStatus,
      },
    },
    { status: 200 }
  );
}
