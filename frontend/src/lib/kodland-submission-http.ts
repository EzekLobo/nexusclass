import "server-only";
import { NextResponse } from "next/server";
import { authenticatedUser, RequestAuthError } from "./server-auth";
import { AssistantError } from "./assistant-validation";
import { closed, correctionError, invalidCorrection, readCorrectionBody, record } from "./correction-validation";
import { gradeKodlandSubmission, parseKodlandCorrectionAccess, readKodlandSubmission } from "./kodland-correction";

const reply = (body: unknown, status = 200, retryAfter?: number) => NextResponse.json(body, { status,
  headers: { "cache-control": "no-store", ...(retryAfter ? { "retry-after": String(retryAfter) } : {}) } });

/** In-app correction of one Kodland delivery: read it, or grade it after the tutor's explicit action. */
export async function kodlandSubmissionRoute(request: Request) {
  try {
    await authenticatedUser(request);
    const body = await readCorrectionBody(request);
    if (!record(body)) throw invalidCorrection();
    if (body.action === "read") {
      closed(body, ["action", "access"]);
      return reply(await readKodlandSubmission(parseKodlandCorrectionAccess(body.access), request.signal));
    }
    if (body.action === "grade") {
      closed(body, ["action", "access", "snapshot_hash", "score", "feedback"]);
      if (typeof body.snapshot_hash !== "string" || !/^[a-f0-9]{64}$/.test(body.snapshot_hash) || typeof body.score !== "number" || typeof body.feedback !== "string") throw invalidCorrection();
      if (body.feedback.trim().length > 4000) throw correctionError(400, "invalid_feedback", "Escreva um feedback de até 4000 caracteres.");
      const access = parseKodlandCorrectionAccess(body.access);
      // Re-verify the session right before the external write.
      await authenticatedUser(request);
      const status = await gradeKodlandSubmission(access, body.snapshot_hash, body.score, body.feedback.trim(), request.signal);
      return reply({ status, score: body.score, feedback: body.feedback.trim() });
    }
    throw invalidCorrection();
  } catch (error) {
    const failure = error instanceof AssistantError ? error : error instanceof RequestAuthError
      ? new AssistantError(error.status, error.status === 401 ? "unauthenticated" : "auth_unavailable", "Não foi possível validar sua sessão.")
      : new AssistantError(503, "kodland_submission_unavailable", "A correção na Kodland está temporariamente indisponível.");
    return reply({ error: failure.message, code: failure.code }, failure.status, failure.retryAfter);
  }
}
