"use client";
/* eslint-disable @next/next/no-img-element -- Kodland attachment URLs are shown as-is, without proxying or optimization. */
import { useEffect, useRef, useState } from "react";
import { Copy, ExternalLink, Send } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui";
import { kodlandApi, type KodlandReview } from "@/lib/api";
import type { KodlandCorrectionSelection } from "@/lib/correction-client";
import { gradeKodlandSubmission, parseGrade, readKodlandSubmission, type KodlandGradeStatus, type KodlandSubmissionView } from "@/lib/kodland-submission-client";

const PENDING_STATUS = ["TASK_SUBMITTED", "TASK_SUBMITTED_LATE"];

/** A Kodland review that can be read and graded inside the app. */
export function kodlandSelectionFor(review: Pick<KodlandReview, "task_id" | "external_student_id" | "external_class_id" | "lesson_id" | "status_key">): KodlandCorrectionSelection | null {
  if (!PENDING_STATUS.includes(review.status_key)) return null;
  const selection = { taskId: String(review.task_id ?? ""), studentId: String(review.external_student_id ?? ""), groupId: String(review.external_class_id ?? ""), lessonId: String(review.lesson_id ?? "") };
  return Object.values(selection).every(id => /^[1-9]\d{0,14}$/.test(id)) ? selection : null;
}

/** Quick grades: the score plus a starter feedback the tutor can still edit. */
export function quickGrade(kind: "min" | "max", view: Pick<KodlandSubmissionView, "min_score" | "max_score">) {
  return kind === "max"
    ? { score: String(view.max_score), feedback: "Excelente trabalho! Você cumpriu a atividade." }
    : { score: String(view.min_score), feedback: "A atividade ainda não atende ao pedido. Revise o enunciado e envie de novo." };
}

const seconds = (ms: number) => `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}s`;

const statusMessage: Record<KodlandGradeStatus, string> = {
  sent: "Nota e feedback confirmados na Kodland.",
  send_partial: "A Kodland confirmou só parte da correção. Confira nota e feedback na Kodland.",
  send_unknown: "Não foi possível confirmar o envio. Confira a entrega na Kodland antes de tentar de novo.",
};

export function KodlandCorrectionModal({ review, onClose, onCorrected }: {
  review: KodlandReview | null;
  onClose: () => void;
  onCorrected: (review: KodlandReview) => void;
}) {
  const [view, setView] = useState<KodlandSubmissionView | null>(null);
  const [error, setError] = useState("");
  const [score, setScore] = useState("");
  const [feedback, setFeedback] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<KodlandGradeStatus | null>(null);
  const [notice, setNotice] = useState("");
  const [timing, setTiming] = useState<{ open?: number; send?: number }>({});
  const controller = useRef<AbortController | null>(null);
  const selection = review ? kodlandSelectionFor(review) : null;
  // A list refresh may hand a new object for the same review: keep the typed correction.
  const reviewId = review?.id ?? "";
  const reviewRef = useRef(review);
  useEffect(() => { reviewRef.current = review; }, [review]);
  const correctionUrl = view?.correction_url || review?.correction_url || "";

  useEffect(() => {
    const opened = reviewRef.current;
    if (!reviewId || !opened) return;
    const current = new AbortController();
    controller.current = current;
    const target = kodlandSelectionFor(opened);
    const start = window.setTimeout(() => {
      if (!target) { setError("Esta entrega não pode ser aberta aqui. Use Abrir na Kodland."); return; }
      const startedAt = performance.now();
      readKodlandSubmission(target, current.signal)
        .then(value => { if (!current.signal.aborted) { setView(value); setTiming({ open: performance.now() - startedAt }); } })
        .catch(reason => { if (!current.signal.aborted) setError(reason instanceof Error ? reason.message : "Não foi possível abrir a entrega."); });
    }, 0);
    return () => {
      window.clearTimeout(start); current.abort();
      setView(null); setError(""); setScore(""); setFeedback(""); setSending(false); setResult(null); setNotice(""); setTiming({});
    };
  }, [reviewId]);

  const close = () => { if (!sending) onClose(); };
  const grade = view ? parseGrade(score, view) : "";
  const canSend = Boolean(view?.write_available && selection && typeof grade === "number" && feedback.trim() && !sending && result !== "sent");

  const send = async () => {
    if (!review || !view || !selection || typeof grade !== "number") return;
    setSending(true); setError("");
    const startedAt = performance.now();
    try {
      const status = await gradeKodlandSubmission(selection, view.snapshot_hash, grade, feedback.trim(), controller.current?.signal ?? new AbortController().signal);
      setResult(status);
      setTiming(current => ({ ...current, send: performance.now() - startedAt }));
      if (status === "sent") {
        // Only this task changes locally; no group sync is requested.
        await kodlandApi.markTaskCorrected({ groupId: selection.groupId, studentId: selection.studentId, taskId: selection.taskId }).catch(() => undefined);
        onCorrected(review);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível enviar a correção.");
    } finally { setSending(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(`Nota: ${score}${view ? `/${view.max_score}` : ""}\n${feedback.trim()}`); setNotice("Correção copiada. Cole na Kodland."); }
    catch { setError("Não foi possível copiar. Selecione o texto do feedback."); }
  };
  const applyQuick = (kind: "min" | "max") => {
    if (!view) return;
    const next = quickGrade(kind, view);
    setScore(next.score);
    // Keep a feedback the tutor already wrote.
    setFeedback(current => current.trim() ? current : next.feedback);
  };
  const openKodland = () => { if (review) window.dispatchEvent(new CustomEvent("nexusclass:activity-correction-open", { detail: review.external_class_id })); };

  const openLink = correctionUrl ? <a className="button button-ghost" href={correctionUrl} target="_blank" rel="noreferrer" onClick={openKodland}><ExternalLink size={17} aria-hidden="true" /> Abrir na Kodland</a> : null;

  return <Modal open={Boolean(review)} title={review ? `${review.student_name} · ${review.task_title || "Atividade"}` : "Correção"} onClose={close} className="kodland-correction-modal">
    {review && <div className="kodland-correction">
      <div className="kodland-correction-content">
        {!view && !error && <p className="muted" role="status">Abrindo a entrega na Kodland…</p>}
        {!view && error && <p className="form-error" role="alert">{error}</p>}
        {view && <>
          <section className="kodland-correction-section" aria-label="Enunciado">
            <h3>Enunciado</h3>
            <p className="kodland-correction-text">{view.statement}</p>
            {view.statement_images.map(url => <a key={url} href={url} target="_blank" rel="noreferrer noopener"><img src={url} alt="Imagem do enunciado" loading="lazy" referrerPolicy="no-referrer" /></a>)}
          </section>
          <section className="kodland-correction-section" aria-label="Entrega do aluno">
            <h3>Entrega</h3>
            {view.messages.length === 0 && <p className="muted">Nenhuma mensagem nesta entrega.</p>}
            {view.messages.map(message => <div key={message.ref} className="kodland-correction-message">
              {message.text && <p className="kodland-correction-text">{message.text}</p>}
              {message.image && <a href={message.image} target="_blank" rel="noreferrer noopener"><img src={message.image} alt="Imagem enviada pelo aluno" loading="lazy" referrerPolicy="no-referrer" /></a>}
            </div>)}
          </section>
        </>}
      </div>
      <aside className="kodland-correction-side" aria-label="Correção">
        {view && error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {result && <p className={result === "sent" ? "notice" : "form-error"} role="status">{statusMessage[result]}</p>}
        {view && result !== "sent" && <form className="form kodland-correction-form" onSubmit={event => { event.preventDefault(); if (canSend) void send(); }}>
          <div className="kodland-correction-quick" role="group" aria-label="Nota rápida">
            <Button type="button" className="button-ghost" disabled={sending} onClick={() => applyQuick("min")}>Nota mínima ({view.min_score})</Button>
            <Button type="button" className="button-ghost" disabled={sending} onClick={() => applyQuick("max")}>Nota máxima ({view.max_score})</Button>
          </div>
          <label className="field">Nota (de {view.min_score} a {view.max_score})
            <input className="input" inputMode="decimal" value={score} disabled={sending} onChange={event => setScore(event.target.value)} aria-invalid={Boolean(score) && typeof grade === "string"} />
          </label>
          {score && typeof grade === "string" && <p className="form-error">{grade}</p>}
          <label className="field">Feedback
            <textarea className="input" rows={6} maxLength={4000} value={feedback} disabled={sending} onChange={event => setFeedback(event.target.value)} />
          </label>
          {!view.write_available && <p className="muted">O envio direto está desativado neste servidor. Copie a correção e cole na Kodland.</p>}
          <div className="form-actions kodland-correction-actions">
            {openLink}
            {!view.write_available && <Button type="button" disabled={typeof grade !== "number" || !feedback.trim()} onClick={() => void copy()}><Copy size={17} aria-hidden="true" /> Copiar correção</Button>}
            {view.write_available && <Button type="submit" disabled={!canSend}><Send size={17} aria-hidden="true" /> {sending ? "Enviando…" : "Enviar nota"}</Button>}
          </div>
        </form>}
        {result === "sent" && <div className="form-actions"><Button type="button" onClick={onClose}>Fechar</Button></div>}
        {!view && error && openLink && <div className="form-actions">{openLink}</div>}
        {(timing.open !== undefined || timing.send !== undefined) && <p className="muted kodland-correction-timing">
          {timing.open !== undefined && <>Entrega aberta em {seconds(timing.open)}</>}
          {timing.send !== undefined && <>{timing.open !== undefined && " · "}envio confirmado em {seconds(timing.send)}</>}
        </p>}
      </aside>
    </div>}
  </Modal>;
}
