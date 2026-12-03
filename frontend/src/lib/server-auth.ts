import "server-only";

import type { DecodedIdToken } from "firebase-admin/auth";
import { getAdminAuth } from "@/lib/firebase-admin";

/** First owner of this deployment. Additional administrators are configured with ADMIN_EMAILS. */
const ownerAdministrator = "ezeklobo.dev@gmail.com";

export function isOwnerAdministrator(email: string | null | undefined) {
  return email?.trim().toLowerCase() === ownerAdministrator;
}

export class RequestAuthError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export async function authenticatedUser(request: Request): Promise<DecodedIdToken> {
  const value = request.headers.get("authorization") ?? "";
  const token = value.startsWith("Bearer ") ? value.slice(7) : "";
  if (!token) throw new RequestAuthError(401, "Faça login para continuar.");

  try {
    return await getAdminAuth().verifyIdToken(token, true);
  } catch (error) {
    if (adminUnavailable(error)) {
      console.error("[server-auth] Firebase Admin credentials are missing or invalid; set FIREBASE_SERVICE_ACCOUNT_JSON.");
      throw new RequestAuthError(503, "Não foi possível confirmar sua conta agora. Tente novamente em alguns minutos; se o problema continuar, avise o suporte.");
    }
    throw new RequestAuthError(401, "Sua sessão não pôde ser confirmada. Entre novamente.");
  }
}

const adminUnavailable = (error: unknown) =>
  /credential|service account|default credentials|private key|project id/i.test(error instanceof Error ? error.message : "");

/**
 * Firebase uid of the caller, for routes that only need a signed-in teacher.
 * Uses the Admin SDK when configured; without server credentials (local dev) it asks
 * Firebase Auth to validate the token through the REST API, like the Kodland sync does.
 */
export async function authenticatedUid(request: Request): Promise<string> {
  try {
    return (await authenticatedUser(request)).uid;
  } catch (error) {
    if (!(error instanceof RequestAuthError) || error.status !== 503) throw error;
  }
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) throw new RequestAuthError(503, "Não foi possível confirmar sua conta agora. Tente novamente em alguns minutos; se o problema continuar, avise o suporte.");
  let response: Response;
  try {
    response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken: token }), cache: "no-store",
    });
  } catch {
    throw new RequestAuthError(503, "Não foi possível confirmar sua conta agora. Tente novamente em alguns minutos.");
  }
  if (response.status >= 500) throw new RequestAuthError(503, "Não foi possível confirmar sua conta agora. Tente novamente em alguns minutos.");
  const payload = response.ok ? await response.json().catch(() => null) as { users?: Array<{ localId?: string; disabled?: boolean }> } | null : null;
  const user = payload?.users?.[0];
  if (!user?.localId || user.disabled) throw new RequestAuthError(401, "Sua sessão não pôde ser confirmada. Entre novamente.");
  return user.localId;
}

export function assertAdministrator(user: DecodedIdToken) {
  const admins = [ownerAdministrator, ...(process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)];
  if (!user.email || !admins.includes(user.email.toLowerCase())) {
    throw new RequestAuthError(403, "Este acesso é restrito ao administrador.");
  }
}
