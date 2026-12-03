"use client";
/* eslint-disable @next/next/no-img-element -- Kodland attachment URLs are shown as-is, without proxying or optimization. */
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, ExternalLink, Send } from "lucide-react";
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
  const formId = `kodland-correction-${reviewId}`;
  const statusLine = error ? "" : !view ? "Abrindo a entrega…" : [
    timing.open !== undefined ? `Aberta em ${seconds(timing.open)}` : "",
    timing.send !== undefined ? `envio confirmado em ${seconds(timing.send)}` : "",
  ].filter(Boolean).join(" · ");

  return <Modal open={Boolean(review)} title={review ? `${review.student_name} · ${review.task_title || "Atividade"}` : "Correção"} onClose={close} className="kodland-correction-modal">
    {review && <div className="kodland-correction">
      <form id={formId} className="kodland-correction-bar" onSubmit={event => { event.preventDefault(); if (canSend) void send(); }}>
        <p className="muted kodland-correction-timing" role="status">{statusLine}</p>
        {view && result !== "sent" && <div className="kodland-correction-grade" role="group" aria-label="Nota">
          <Button type="button" className="button-ghost" disabled={sending} onClick={() => applyQuick("min")}><ArrowDown size={16} aria-hidden="true" /> Pontuação mínima</Button>
          <Button type="button" className="button-ghost" disabled={sending} onClick={() => applyQuick("max")}><ArrowUp size={16} aria-hidden="true" /> Pontuação máxima</Button>
          <label className="kodland-correction-score">
            <span>Nota</span>
            <input className="input" inputMode="decimal" value={score} disabled={sending} onChange={event => setScore(event.target.value)} aria-invalid={Boolean(score) && typeof grade === "string"} aria-describedby={`${formId}-scale`} />
            <span id={`${formId}-scale`} className="muted">/ {view.max_score}</span>
          </label>
          {view.write_available
            ? <Button type="submit" disabled={!canSend}><Send size={16} aria-hidden="true" /> {sending ? "Enviando…" : "Avaliar"}</Button>
            : <Button type="button" disabled={typeof grade !== "number" || !feedback.trim()} onClick={() => void copy()}><Copy size={16} aria-hidden="true" /> Copiar correção</Button>}
        </div>}
        {(result === "sent" || !view) && <div className="kodland-correction-grade">
          {openLink}
          {result === "sent" && <Button type="button" onClick={onClose}>Fechar</Button>}
        </div>}
      </form>
      {(error || notice || result || (score && typeof grade === "string")) && <div className="kodland-correction-alerts">
        {error && <p className="form-error" role="alert">{error}</p>}
        {score && typeof grade === "string" && <p className="form-error">{grade}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {result && <p className={result === "sent" ? "notice" : "form-error"} role="status">{statusMessage[result]}</p>}
      </div>}
      {view && <div className="kodland-correction-body">
        <section className="kodland-correction-statement" aria-label="Enunciado">
          {view.statement_blocks.map((block, index) => block.type === "image"
            ? <a key={index} href={block.url} target="_blank" rel="noreferrer noopener"><img src={block.url} alt="Imagem do enunciado" loading="lazy" referrerPolicy="no-referrer" /></a>
            : <p key={index} className="kodland-correction-text">{block.text}</p>)}
        </section>
        <section className="kodland-correction-chat" aria-label="Entrega do aluno">
          <div className="kodland-correction-messages">
            {view.messages.length === 0 && <p className="muted">Nenhuma mensagem nesta entrega.</p>}
            {view.messages.map(message => <div key={message.ref} className="kodland-correction-bubble">
              <strong>{review.student_name || "Estudante"}</strong>
              {message.text && <p className="kodland-correction-text">{message.text}</p>}
              {message.image && <a href={message.image} target="_blank" rel="noreferrer noopener"><img src={message.image} alt="Imagem enviada pelo aluno" loading="lazy" referrerPolicy="no-referrer" /></a>}
            </div>)}
          </div>
          {result !== "sent" && <label className="kodland-correction-feedback">
            <span>Feedback para o aluno</span>
            <textarea form={formId} className="input" rows={4} maxLength={4000} value={feedback} disabled={sending} onChange={event => setFeedback(event.target.value)} placeholder="Escreva o comentário que vai junto com a nota" />
          </label>}
          {!view.write_available && result !== "sent" && <p className="muted kodland-correction-timing">O envio direto está desativado neste servidor: copie a correção e cole na Kodland. {openLink}</p>}
        </section>
      </div>}
    </div>}
  </Modal>;
}
