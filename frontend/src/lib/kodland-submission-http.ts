import "server-only";
import { NextResponse } from "next/server";
import { authenticatedUid, RequestAuthError } from "./server-auth";
import { AssistantError } from "./assistant-validation";
import { closed, invalidCorrection, readCorrectionBody, record } from "./correction-validation";
import { kodlandDeliveryPending, openKodlandDelivery, parseKodlandCorrectionAccess } from "./kodland-correction";

const reply = (body: unknown, status = 200, retryAfter?: number) => NextResponse.json(body, { status,
  headers: { "cache-control": "no-store", ...(retryAfter ? { "retry-after": String(retryAfter) } : {}) } });

/** In-app correction of one Kodland delivery: open its signed-in Kodland page, or check whether it is still pending. */
export async function kodlandSubmissionRoute(request: Request) {
  try {
    await authenticatedUid(request);
    const body = await readCorrectionBody(request);
    if (!record(body)) throw invalidCorrection();
    closed(body, ["action", "access"]);
    const access = parseKodlandCorrectionAccess(body.access);
    if (body.action === "open") return reply(await openKodlandDelivery(access, request.signal));
    if (body.action === "status") return reply({ pending: await kodlandDeliveryPending(access, request.signal) });
    throw invalidCorrection();
  } catch (error) {
    const failure = error instanceof AssistantError ? error : error instanceof RequestAuthError
      ? new AssistantError(error.status, error.status === 401 ? "unauthenticated" : "auth_unavailable", error.message)
      : new AssistantError(503, "kodland_submission_unavailable", "A correção na Kodland está temporariamente indisponível.");
    return reply({ error: failure.message, code: failure.code }, failure.status, failure.retryAfter);
  }
}
