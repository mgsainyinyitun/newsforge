import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ path: string[] }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const { path } = await context.params;
  if (!path || path.length === 0) {
    return new NextResponse(null, { status: 404 });
  }

  const base = (process.env.NEWSFORGE_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");
  const target = `${base}/api/v1/media/${path
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;

  let upstream: Response;
  try {
    upstream = await fetch(target, { cache: "no-store" });
  } catch {
    return new NextResponse("Media unavailable", { status: 502 });
  }

  if (!upstream.ok) {
    return new NextResponse(null, { status: upstream.status });
  }

  const headers = new Headers();
  const contentType = upstream.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) headers.set("content-length", contentLength);
  headers.set("cache-control", "public, max-age=86400, immutable");

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers,
  });
}
