"use client";
import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui";
import { kodlandApi, type KodlandReview } from "@/lib/api";
import type { KodlandCorrectionSelection } from "@/lib/correction-client";
import { kodlandDeliveryPending, openKodlandDelivery } from "@/lib/kodland-submission-client";

const PENDING_STATUS = ["TASK_SUBMITTED", "TASK_SUBMITTED_LATE"];

/** A Kodland review that can be opened inside the app. */
export function kodlandSelectionFor(review: Pick<KodlandReview, "task_id" | "external_student_id" | "external_class_id" | "lesson_id" | "status_key">): KodlandCorrectionSelection | null {
  if (!PENDING_STATUS.includes(review.status_key)) return null;
  const selection = { taskId: String(review.task_id ?? ""), studentId: String(review.external_student_id ?? ""), groupId: String(review.external_class_id ?? ""), lessonId: String(review.lesson_id ?? "") };
  return Object.values(selection).every(id => /^[1-9]\d{0,14}$/.test(id)) ? selection : null;
}

const seconds = (ms: number) => `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}s`;

/**
 * After the tutor closes the Kodland page, one status read decides whether only this task
 * leaves the pending list. No group sync is requested.
 */
async function settleCorrection(review: KodlandReview, selection: KodlandCorrectionSelection, onCorrected: (review: KodlandReview) => void) {
  try {
    if (await kodlandDeliveryPending(selection, AbortSignal.timeout(15000))) return;
    await kodlandApi.markTaskCorrected({ groupId: selection.groupId, studentId: selection.studentId, taskId: selection.taskId }).catch(() => undefined);
    onCorrected(review);
  } catch { /* The next regular sync still picks the grade up. */ }
}

export function KodlandCorrectionModal({ review, onClose, onCorrected }: {
  review: KodlandReview | null;
  onClose: () => void;
  onCorrected: (review: KodlandReview) => void;
}) {
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);
  const [pageUrl, setPageUrl] = useState("");
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [openedIn, setOpenedIn] = useState<number | null>(null);
  const startedAt = useRef(0);
  // A list refresh may hand a new object for the same review: keep the open page.
  const reviewId = review?.id ?? "";
  const reviewRef = useRef(review);
  useEffect(() => { reviewRef.current = review; }, [review]);
  const correctionUrl = pageUrl || review?.correction_url || "";

  useEffect(() => {
    const opened = reviewRef.current;
    if (!reviewId || !opened) return;
    const controller = new AbortController();
    const target = kodlandSelectionFor(opened);
    const start = window.setTimeout(() => {
      startedAt.current = performance.now();
      if (!target) { setError("Esta entrega não pode ser aberta aqui. Use Abrir em nova aba."); return; }
      openKodlandDelivery(target, controller.signal)
        .then(page => {
          if (controller.signal.aborted) return;
          setPageUrl(page.correction_url);
          if (page.embed_url) setEmbedUrl(page.embed_url);
          else setError("A Kodland não liberou a abertura aqui. Use Abrir em nova aba.");
        })
        .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Não foi possível abrir a entrega."); });
    }, 0);
    return () => {
      window.clearTimeout(start); controller.abort();
      setEmbedUrl(null); setPageUrl(""); setError(""); setLoaded(false); setOpenedIn(null);
    };
  }, [reviewId]);

  const close = () => {
    const opened = reviewRef.current;
    const target = opened ? kodlandSelectionFor(opened) : null;
    // Only a page that actually opened can have produced a grade.
    if (opened && target && embedUrl) void settleCorrection(opened, target, onCorrected);
    onClose();
  };
  const openKodland = () => { if (review) window.dispatchEvent(new CustomEvent("nexusclass:activity-correction-open", { detail: review.external_class_id })); };

  return <Modal open={Boolean(review)} title={review ? `${review.student_name} · ${review.task_title || "Atividade"}` : "Correção"} onClose={close} className="kodland-correction-modal">
    {review && <div className="kodland-correction">
      <div className="kodland-correction-bar">
        <p className="muted kodland-correction-timing" role="status">
          {error ? "" : !embedUrl ? "Entrando na Kodland…" : !loaded ? "Carregando a página da Kodland…" : `Corrija e clique em Avaliar. Página aberta em ${seconds(openedIn ?? 0)}.`}
        </p>
        <div className="kodland-correction-actions">
          {correctionUrl && <a className="button button-ghost" href={correctionUrl} target="_blank" rel="noreferrer" onClick={openKodland}><ExternalLink size={17} aria-hidden="true" /> Abrir em nova aba</a>}
          <Button type="button" onClick={close}><Check size={17} aria-hidden="true" /> Concluir</Button>
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {embedUrl && <iframe
        className="kodland-correction-frame"
        src={embedUrl}
        title={`Correção na Kodland: ${review.student_name}`}
        referrerPolicy="no-referrer"
        allow="clipboard-read; clipboard-write; fullscreen"
        onLoad={() => { if (!loaded) { setLoaded(true); setOpenedIn(performance.now() - startedAt.current); } }}
      />}
    </div>}
  </Modal>;
}
