"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Video } from "lucide-react";
import { createScheduleEntryGesture, nextScheduleCallBoundary, safeScheduleCallUrl, type ScheduleCallLink } from "@/lib/schedule-call";

const systemClock = () => Date.now();
const openCall = (url: string) => { window.open(url, "_blank", "noopener,noreferrer"); };

export type ScheduleEntryActionProps = {
  children: ReactNode;
  label: string;
  onDetails(): void;
  className?: string;
  call?: ScheduleCallLink | null;
  /** Injectable for fixtures and deterministic rendering; production uses the current time. */
  clock?: () => number;
  onOpenCall?: (url: string) => void;
};

/** Details button and direct classroom link are siblings, avoiding nested interactive elements. */
export function ScheduleEntryAction({ children, label, onDetails, className, call, clock = systemClock, onOpenCall = openCall }: ScheduleEntryActionProps) {
  const [clockTick, setClockTick] = useState(0);
  const callUrl = safeScheduleCallUrl(call, clock());
  useEffect(() => {
    const now = clock();
    const boundary = nextScheduleCallBoundary(call, now);
    if (boundary === null) return;
    // Re-render only at availability/expiry, rather than polling every card.
    const timer = setTimeout(() => setClockTick(value => value + 1), Math.min(2_147_483_647, Math.max(1, boundary - now)));
    return () => clearTimeout(timer);
  }, [call, clock, clockTick]);
  const gesture = useMemo(() => createScheduleEntryGesture({
    onDetails,
    onOpenCall,
    getCallUrl: () => safeScheduleCallUrl(call, clock()),
    now: clock,
  }), [onDetails, onOpenCall, call, clock]);
  useEffect(() => () => gesture.dispose(), [gesture]);

  return <div className={`schedule-entry-action${call ? " has-call-control" : ""}`}>
    <button
      type="button"
      className={className}
      aria-label={label}
      style={{ width: "100%", touchAction: "manipulation" }}
      onClick={event => gesture.activate(event.detail === 0 ? "keyboard" : "pointer")}
      onDoubleClick={event => { event.preventDefault(); event.stopPropagation(); }}
    >{children}</button>
    {call && !callUrl && <span
      className="schedule-call-link is-disabled"
      role="img"
      aria-label="Chamada ainda não disponível"
      title="O link da chamada aparece 10 minutos antes da aula"
    ><Video size={16} aria-hidden="true" /></span>}
    {callUrl && <a
      className="schedule-call-link"
      href={callUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Chamada disponível para ${label}. Abrir chamada`}
      title="Chamada disponível · Abrir chamada"
      style={{ minWidth: 44, minHeight: 44, touchAction: "manipulation" }}
      onClick={event => {
        event.stopPropagation();
        gesture.cancel();
        // The clock may have crossed the lesson end since rendering the icon.
        if (!safeScheduleCallUrl(call, clock())) { event.preventDefault(); onDetails(); }
      }}
      onDoubleClick={event => event.stopPropagation()}
    ><Video size={16} aria-hidden="true" /></a>}
  </div>;
}

