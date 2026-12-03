"use client";
import { getFirebaseAuth } from "./firebase";
import { restoreKodlandCredentials } from "./browser-credentials";
import type { KodlandCorrectionSelection } from "./correction-client";

/** The Kodland correction page for one delivery; `embed_url` is null when it cannot open signed in. */
export type KodlandDeliveryPage = { embed_url: string | null; correction_url: string };

export class KodlandSubmissionError extends Error {
  constructor(message: string, readonly status: number, readonly code = "") { super(message); }
}

const validSelection = (selection: KodlandCorrectionSelection) => Object.values(selection).every(id => /^[1-9]\d{0,14}$/.test(id));
const kodlandPage = (value: unknown) => typeof value === "string" && value.startsWith("https://learn.kodland.org/");

async function post<T>(action: "open" | "status", selection: KodlandCorrectionSelection, signal: AbortSignal): Promise<T> {
  if (!validSelection(selection)) throw new KodlandSubmissionError("A entrega está sem identificação da Kodland. Atualize as atividades e tente novamente.", 400);
  const auth = getFirebaseAuth();
  const user = auth.currentUser;
  if (!user) throw new KodlandSubmissionError("Sua sessão expirou. Entre novamente.", 401);
  const credentials = await restoreKodlandCredentials();
  signal.throwIfAborted();
  if (!credentials) throw new KodlandSubmissionError("Salve seu acesso Kodland em Configurações > Dados e backup.", 400);
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) throw new KodlandSubmissionError("A conta mudou. Reabra a correção.", 401);
  const response = await fetch("/api/kodland/submission", {
    method: "POST", signal, cache: "no-store",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, access: { ...selection, username: credentials.username.trim(), password: credentials.password } }),
  });
  const payload = await response.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
  if (auth.currentUser?.uid !== user.uid) throw new KodlandSubmissionError("A conta mudou. Reabra a correção.", 401);
  if (!response.ok || !payload) throw new KodlandSubmissionError(typeof payload?.error === "string" ? payload.error.slice(0, 500) : "Não foi possível falar com a Kodland.", response.status, payload?.code ?? "");
  return payload;
}

export async function openKodlandDelivery(selection: KodlandCorrectionSelection, signal: AbortSignal): Promise<KodlandDeliveryPage> {
  const page = await post<KodlandDeliveryPage>("open", selection, signal);
  if (!kodlandPage(page.correction_url) || (page.embed_url !== null && !kodlandPage(page.embed_url))) throw new KodlandSubmissionError("A Kodland retornou um endereço inesperado.", 502);
  return page;
}

/** One cheap read to learn whether the delivery still waits for a grade. */
export async function kodlandDeliveryPending(selection: KodlandCorrectionSelection, signal: AbortSignal): Promise<boolean> {
  const result = await post<{ pending: boolean }>("status", selection, signal);
  if (typeof result.pending !== "boolean") throw new KodlandSubmissionError("Resposta inesperada da Kodland.", 502);
  return result.pending;
}
