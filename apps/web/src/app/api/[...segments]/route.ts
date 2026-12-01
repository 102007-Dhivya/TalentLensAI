import { NextResponse, type NextRequest } from "next/server";
import { getCurrentRecruiter } from "@/lib/auth";
import { getMlApiBaseUrl } from "@/lib/ml-client";

const MAX_RESUME_BYTES = 10 * 1024 * 1024;
const MAX_FORWARD_BYTES = MAX_RESUME_BYTES + 256 * 1024;
type RouteContext = { params: Promise<{ segments: string[] }> };

async function forward(
  request: NextRequest,
  context: RouteContext,
  method: string,
) {
  const { segments } = await context.params;
  if (
    !segments.length ||
    segments.some((segment) => !/^[A-Za-z0-9._-]+$/.test(segment) || segment === "." || segment === "..")
  ) {
    return NextResponse.json({ error: "Invalid API path." }, { status: 400 });
  }

  let recruiter;
  try {
    recruiter = await getCurrentRecruiter();
  } catch (error) {
    console.error("Could not authenticate the API request.", error);
    return NextResponse.json(
      { error: "Authentication service is unavailable." },
      { status: 503 },
    );
  }
  if (!recruiter) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const internalSecret = process.env.INTERNAL_SERVICE_SECRET;
  if (!internalSecret || internalSecret.startsWith("replace-with-")) {
    return NextResponse.json(
      { error: "Internal API authentication is not configured." },
      { status: 503 },
    );
  }

  let body: ArrayBuffer | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const declaredLength = Number(request.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_FORWARD_BYTES) {
      return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
    }
    body = await request.arrayBuffer();
    if (body.byteLength > MAX_FORWARD_BYTES) {
      return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
    }
    if (
      segments.join("/") === "resumes/parse" &&
      body.byteLength > MAX_RESUME_BYTES + 256 * 1024
    ) {
      return NextResponse.json({ error: "Resume exceeds the 10 MB limit." }, { status: 413 });
    }
  }

  const target = new URL(
    `${getMlApiBaseUrl()}/api/v1/${segments.map(encodeURIComponent).join("/")}`,
  );
  target.search = request.nextUrl.search;
  const headers = new Headers({
    "X-Internal-Service-Secret": internalSecret,
    "X-Recruiter-ID": recruiter.id,
    Accept: request.headers.get("accept") ?? "application/json",
  });
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);
  try {
    const response = await fetch(target, {
      method,
      headers,
      body,
      cache: "no-store",
      signal: controller.signal,
    });
    const responseHeaders = new Headers();
    for (const headerName of ["content-type", "content-disposition", "cache-control"]) {
      const value = response.headers.get(headerName);
      if (value) responseHeaders.set(headerName, value);
    }
    const responseBody =
      method === "HEAD" || response.status === 204
        ? null
        : await response.arrayBuffer();
    return new Response(responseBody, {
      status: response.status,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error("FastAPI request failed.", error);
    return NextResponse.json(
      { error: "The application service could not complete the request." },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
}

export const GET = (request: NextRequest, context: RouteContext) =>
  forward(request, context, "GET");
export const POST = (request: NextRequest, context: RouteContext) =>
  forward(request, context, "POST");
export const PATCH = (request: NextRequest, context: RouteContext) =>
  forward(request, context, "PATCH");
export const DELETE = (request: NextRequest, context: RouteContext) =>
  forward(request, context, "DELETE");
