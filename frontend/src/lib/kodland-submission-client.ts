"use client";
import { getFirebaseAuth } from "./firebase";
import { restoreKodlandCredentials } from "./browser-credentials";
import type { KodlandCorrectionSelection } from "./correction-client";

export type KodlandSubmissionView = {
  statement: string; statement_images: string[];
  statement_blocks: Array<{ type: "text"; text: string } | { type: "image"; url: string }>;
  messages: { ref: string; text: string; image?: string }[];
  max_score: number; min_score: number; precision: number;
  snapshot_hash: string; correction_url: string; write_available: boolean;
};
export type KodlandGradeStatus = "sent" | "send_partial" | "send_unknown";

export class KodlandSubmissionError extends Error {
  constructor(message: string, readonly status: number, readonly code = "") { super(message); }
}

const validSelection = (selection: KodlandCorrectionSelection) => Object.values(selection).every(id => /^[1-9]\d{0,14}$/.test(id));

async function post<T>(body: Record<string, unknown>, selection: KodlandCorrectionSelection, signal: AbortSignal): Promise<T> {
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
    body: JSON.stringify({ ...body, access: { ...selection, username: credentials.username.trim(), password: credentials.password } }),
  });
  const payload = await response.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
  if (auth.currentUser?.uid !== user.uid) throw new KodlandSubmissionError("A conta mudou. Reabra a correção.", 401);
  if (!response.ok || !payload) throw new KodlandSubmissionError(typeof payload?.error === "string" ? payload.error.slice(0, 500) : "Não foi possível falar com a Kodland.", response.status, payload?.code ?? "");
  return payload;
}

export async function readKodlandSubmission(selection: KodlandCorrectionSelection, signal: AbortSignal): Promise<KodlandSubmissionView> {
  const view = await post<KodlandSubmissionView>({ action: "read" }, selection, signal);
  if (typeof view.statement !== "string" || !Array.isArray(view.statement_blocks) || !Array.isArray(view.messages) || !Number.isFinite(view.max_score) || typeof view.snapshot_hash !== "string") throw new KodlandSubmissionError("A Kodland retornou uma entrega em formato inesperado.", 502);
  return view;
}

export async function gradeKodlandSubmission(selection: KodlandCorrectionSelection, snapshotHash: string, score: number, feedback: string, signal: AbortSignal): Promise<KodlandGradeStatus> {
  const result = await post<{ status: KodlandGradeStatus; score: number; feedback: string }>({ action: "grade", snapshot_hash: snapshotHash, score, feedback }, selection, signal);
  if (!["sent", "send_partial", "send_unknown"].includes(result.status) || result.score !== score) throw new KodlandSubmissionError("Resposta de envio inválida. Confira a entrega na Kodland.", 502);
  return result.status;
}

/** Score input → number within the Kodland scale and precision, or an error message. */
export function parseGrade(value: string, view: Pick<KodlandSubmissionView, "max_score" | "min_score" | "precision">): number | string {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return "Informe a nota.";
  const score = Number(normalized);
  if (!Number.isFinite(score)) return "Nota inválida.";
  if (score < 0 || score > view.max_score || (score !== 0 && score < view.min_score)) return `A nota deve ficar entre ${view.min_score} e ${view.max_score}.`;
  const factor = 10 ** view.precision;
  if (Math.abs(score * factor - Math.round(score * factor)) > 1e-7) return view.precision ? `Use no máximo ${view.precision} casa(s) decimal(is).` : "Use uma nota inteira.";
  return score;
}
