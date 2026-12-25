import { PRIVATE_HEADERS, smallJson } from "@/lib/admin-auth";
import { APP_WEB_ORIGIN, SITE_ORIGIN } from "@/lib/app-origin";
import { feedbackOriginAllowed } from "@/lib/discovery-feedback";
import { parseMediaRequest, saveMediaRequest } from "@/lib/media-requests";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/runtime-cache";

export const runtime = "nodejs";

function failure(status: number, error: string) {
  return Response.json({ error }, { status, headers: PRIVATE_HEADERS });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
    (origin !== APP_WEB_ORIGIN && origin !== SITE_ORIGIN && !feedbackOriginAllowed(origin, request.url))) {
    return failure(403, "origin_required");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return failure(415, "json_required");
  }
  const rate = checkRateLimit("media-request:" + clientIp(request), 12, 3_600_000);
  if (!rate.allowed) return rateLimitedResponse(rate);

  let input;
  try {
    input = parseMediaRequest(await smallJson(request, 10_240));
  } catch (error) {
    return error instanceof Error && error.message === "body_too_large"
      ? failure(413, "body_too_large") : failure(400, "invalid_request");
  }
  if (!input) return failure(400, "invalid_request");
  const globalRate = checkRateLimit("media-requests:global", 120, 60_000);
  if (!globalRate.allowed) return rateLimitedResponse(globalRate);
  try {
    const id = saveMediaRequest(input);
    return Response.json({ ok: true, id }, { headers: PRIVATE_HEADERS });
  } catch {
    return failure(503, "storage_unavailable");
  }
}
