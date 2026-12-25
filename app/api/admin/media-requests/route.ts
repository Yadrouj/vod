import { isAdminRequest, PRIVATE_HEADERS, smallJson } from "@/lib/admin-auth";
import { changeMediaRequestStatus, statusChange } from "@/lib/media-requests";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const headers = PRIVATE_HEADERS;
  if (!isAdminRequest(request)) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  const change = statusChange.safeParse(await smallJson(request, 512).catch(() => null));
  if (!change.success) return Response.json({ error: "invalid_request" }, { status: 400, headers });
  try {
    if (!changeMediaRequestStatus(change.data)) {
      return Response.json({ error: "not_found" }, { status: 404, headers });
    }
    return Response.json({ ok: true }, { headers });
  } catch {
    return Response.json({ error: "storage_unavailable" }, { status: 503, headers });
  }
}
