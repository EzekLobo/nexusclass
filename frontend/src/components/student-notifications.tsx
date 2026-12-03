"use client";

import Link from "next/link";
import { readKodlandLocal } from "@/lib/kodland-sync-client";
import { subscribeTutorPreferencesChanged } from "@/lib/tutor-preference-events";
import { useReleaseNotes } from "./release-notes";
import { observeOperation, reportOperation } from "@/lib/operation-log-client";
import { classifyOperationError } from "@/lib/operation-log";
import { HeaderDropdown } from "./header-dropdown";
import { ActivityMissingList } from "./activity-missing-list";
import { useKodlandAutoSync } from "./use-kodland-auto-sync";
import type { AutoSyncStatus } from "@/lib/kodland-auto-sync";
import { useSearchParams } from "next/navigation";
import { Bell, ChevronRight, RefreshCw, Settings, X } from "lucide-react";
import { Suspense, createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, Input } from "./ui";
import { kodlandApi, manualTeachingApi, tutorPreferencesApi } from "@/lib/api";
import type { DemoSnapshot } from "@/lib/demo-snapshot";
import { DEFAULT_ABSENCE_MESSAGE } from "@/lib/manual-operations";
import { defaultNotificationSettings, validateActivityMessageTemplate, validateNotificationSettings, evaluateStudentNotifications, needsNotificationContact, notificationMessage, notificationTarget, type NotificationCase, type NotificationSettings, type StudentNotification } from "@/lib/student-notification-rules";
import { clearStudentNotificationSourceCache, demoStudentNotificationSource, loadStudentNotificationSource, loadBrowserKodlandNotificationSource, type NotificationSource } from "@/lib/student-notification-source";
import { createDemoStudentNotificationStore, createStudentNotificationStore, subscribeStudentNotifications } from "@/lib/student-notification-store";
import { whatsappUrl } from "@/lib/whatsapp";

type NotificationContext = {
  settings: NotificationSettings | null; cases: NotificationCase[]; warnings: string[]; error: string; loading: boolean; updated: string; demo: boolean;
  refresh: (force?: boolean) => Promise<void>;
  save: (settings: NotificationSettings) => Promise<void>;
  preview: (settings: NotificationSettings) => Promise<number>;
  confirm: (item: NotificationCase) => Promise<void>;
  read: (item: NotificationCase) => Promise<void>;
  contact: (item: StudentNotification, phone: string) => Promise<void>;
  activitySource: (force?: boolean) => Promise<NotificationSource>;
  absenceTemplate: string;
  autoSync: AutoSyncStatus;
};
const Context = createContext<NotificationContext | null>(null);
export const useStudentNotifications = () => useContext(Context);

export function StudentNotificationsProvider({ uid, snapshot, onDemoChange, pathname, children }: { uid: string; snapshot?: DemoSnapshot | null; onDemoChange?: (change: (value: DemoSnapshot) => DemoSnapshot) => void; pathname?: string; children: ReactNode }) {
  const demo = uid === "demo-profile";
  const autoSync = useKodlandAutoSync(uid, demo, pathname);
  const store = useMemo(() => demo ? createDemoStudentNotificationStore() : createStudentNotificationStore(uid), [uid, demo]);
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [cases, setCases] = useState<NotificationCase[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [updated, setUpdated] = useState("");
  const [absenceTemplate, setAbsenceTemplate] = useState(DEFAULT_ABSENCE_MESSAGE);
  const source = useCallback(async (value: NotificationSettings, force = false): Promise<NotificationSource> => {
    if (!demo) return loadStudentNotificationSource(uid, value, force);
    if (!snapshot) throw new Error("Demonstração ainda não carregada.");
    return demoStudentNotificationSource(snapshot, value);
  }, [demo, uid, snapshot]);
  const generation = useRef(0);
  const cached = useRef<{ at: number; settings: NotificationSettings; history: NotificationCase[]; signature: string } | null>(null);
  const metadataRevision = useRef(0);
  const refreshing = useRef(false);
  const mounted = useRef(false);
  const refreshPending = useRef(false);
  const pendingForce = useRef(false);
  const refreshLatest = useRef<(force?: boolean) => Promise<void>>(async () => undefined);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastLogged = useRef("");
  const lastLoggedAt = useRef(0);
  const refresh = useCallback(async (force = false) => {
    if (refreshing.current) { refreshPending.current = true; pendingForce.current ||= force; return; }
    refreshing.current = true;
    const run = ++generation.current;
    const revision = metadataRevision.current;
    const startedAt = new Date().toISOString();
    if (!cached.current) setLoading(true);
    try {
      const previous = cached.current;
      const remote = force || !previous || Date.now() - previous.at >= 6 * 3600000;
      const [value, history] = remote ? await Promise.all([store.settings(force), store.cases(force)]) : [previous.settings, previous.history];
      if (run !== generation.current) return;
      setSettings(value); setCases(history);
      const prefs = demo ? snapshot?.tutorPreferences : remote ? await readKodlandLocal(() => tutorPreferencesApi.get(), crypto.randomUUID(), "Mensagem de ausência", 3000).catch(() => null) : null;
      if (run !== generation.current) return;
      if (prefs || demo) setAbsenceTemplate(prefs?.absence_message_template || DEFAULT_ABSENCE_MESSAGE);
      const data = value.enabled ? await source(value, force) : null;
      if (run !== generation.current || revision !== metadataRevision.current) return;
      const items = data ? evaluateStudentNotifications(data.lessons, data.obligations, value, new Date()) : [];
      const itemSignature = JSON.stringify({ items, coverage: data?.coverage ?? null });
      const rows = remote || previous?.signature !== itemSignature ? await store.reconcile(items, startedAt, data?.coverage) : history;
      if (run !== generation.current) return;
      cached.current = revision === metadataRevision.current ? { at: remote ? Date.now() : previous.at, settings: value, history: rows, signature: itemSignature } : null;
      if (run !== generation.current) return;
      setCases(rows); setWarnings(data?.warnings ?? []); setUpdated(data?.loaded_at ?? ""); setError("");
      const summary = { alerts: rows.filter(item => item.active).length, pending: rows.filter(needsNotificationContact).length, warnings: data?.warnings.length ?? 0 };
      const signature = JSON.stringify(summary);
      if (!demo && (signature !== lastLogged.current || Date.now() - lastLoggedAt.current >= 6 * 3600000)) {
        lastLogged.current = signature; lastLoggedAt.current = Date.now();
        reportOperation("notifications_refresh", summary.warnings ? "warning" : "success", { counts: summary, durationMs: Math.min(3600000, Math.max(0, Date.now() - Date.parse(startedAt))) }, 0);
      }
    } catch (reason) { if (run === generation.current) {
      setError(reason instanceof Error ? reason.message : "Não foi possível atualizar os alertas. O histórico foi preservado.");
      if (!demo) { lastLogged.current = ""; const errorCode = classifyOperationError(reason); reportOperation("notifications_refresh", errorCode === "sync_incomplete" ? "warning" : "error", { errorCode }); }
    } }
    finally {
      refreshing.current = false;
      if (run === generation.current) setLoading(false);
      // A replaced source queues a fresh read while the old one is still finishing.
      if (mounted.current && refreshPending.current) {
        refreshPending.current = false; const forceNext = pendingForce.current; pendingForce.current = false;
        pendingTimer.current = setTimeout(() => void refreshLatest.current(forceNext), 0);
      }
    }
  }, [demo, snapshot, store, source]);
  useEffect(() => { refreshLatest.current = refresh; }, [refresh]);
  useEffect(() => {
    mounted.current = true;
    metadataRevision.current++; cached.current = null;
    const reload = () => { if (document.visibilityState !== "hidden" && navigator.onLine) void refresh(); };
    // Switching windows often fires focus and visibilitychange together: re-read at most once a minute.
    let lastReturn = 0;
    const reloadOnReturn = () => { const now = Date.now(); if (now - lastReturn < 60000) return; lastReturn = now; reload(); };
    const timer = window.setTimeout(reload, 0);
    const interval = window.setInterval(reload, 60000);
    const unsubscribe = subscribeStudentNotifications((change, domains) => {
      if (change === "source" && domains && !domains.some(domain => ["activities", "attendance", "ranking", "agenda"].includes(domain))) return;
      if (change === "source") clearStudentNotificationSourceCache(!domains);
      else { metadataRevision.current++; cached.current = null; }
      reload();
    });
    const unsubscribePreferences = subscribeTutorPreferencesChanged(uid, () => { clearStudentNotificationSourceCache(); metadataRevision.current++; cached.current = null; reload(); });
    const storageChanged = (event: StorageEvent) => {
      if (event.key === `nexusclass:kodland-change:${uid}`) { clearStudentNotificationSourceCache(false); reload(); }
      else if (event.key === "nexusclass:sync-data-event") {
        try {
          const update = JSON.parse(event.newValue ?? "null")?.event;
          if (update?.uid === uid && Array.isArray(update.domains) && update.domains.some((domain: string) => ["activities", "attendance", "ranking", "agenda"].includes(domain))) { clearStudentNotificationSourceCache(false); reload(); }
        } catch { /* Ignore unrelated/invalid cross-tab messages. */ }
      }
      else if (demo && event.key?.startsWith("nexusclass.demo.")) { clearStudentNotificationSourceCache(); metadataRevision.current++; cached.current = null; reload(); }
    };
    window.addEventListener("focus", reloadOnReturn); window.addEventListener("online", reload); window.addEventListener("storage", storageChanged); document.addEventListener("visibilitychange", reloadOnReturn);
    const runGeneration = generation;
    return () => { mounted.current = false; runGeneration.current++; clearTimeout(pendingTimer.current); refreshPending.current = false; pendingForce.current = false; clearTimeout(timer); clearInterval(interval); unsubscribe(); unsubscribePreferences(); window.removeEventListener("focus", reloadOnReturn); window.removeEventListener("online", reload); window.removeEventListener("storage", storageChanged); document.removeEventListener("visibilitychange", reloadOnReturn); };
  }, [refresh, uid, demo]);
  const value: NotificationContext = {
    settings, cases, warnings, error, loading, updated, demo, absenceTemplate, autoSync,
    refresh: (force) => refresh(force),
    save: async input => { await observeOperation("notifications_settings", () => store.saveSettings(input)); await refresh(true); },
    activitySource: async (force = false) => {
      const value = settings ?? defaultNotificationSettings();
      if (!demo && (await kodlandApi.browserState())?.active) return loadBrowserKodlandNotificationSource(uid, value);
      return source(value, force);
    },
    preview: async input => { const checked = validateNotificationSettings(input); const data = await source(checked, true); return evaluateStudentNotifications(data.lessons, data.obligations, checked, new Date()).length; },
    read: item => store.markRead(item.id, item.notification.revision),
    confirm: async item => { await observeOperation("notifications_contact", () => store.confirmContact(item.id, item.notification.revision)); await refresh(); },
    contact: async (item, phone) => {
      if (!phone.trim() || phone.replace(/\D/g, "").length < 10) throw new Error("Informe um telefone válido do responsável.");
      if (demo) {
        if (!onDemoChange) throw new Error("Demonstração indisponível.");
        onDemoChange(current => item.source === "manual" ? { ...current, manualStudents: current.manualStudents.map(student => student.id === item.student_id ? { ...student, phone } : student) } : { ...current, students: current.students.map(student => student.external_id === item.student_id && student.external_class_id === item.class_id ? { ...student, phone } : student) });
      } else if (item.source === "manual") {
        const student = (await manualTeachingApi.students()).find(student => student.id === item.student_id);
        if (!student) throw new Error("Aluno não encontrado.");
        await manualTeachingApi.saveStudent({ ...student, phone });
      } else {
        const student = (await kodlandApi.students()).items.find(student => student.external_id === item.student_id && student.external_class_id === item.class_id);
        if (!student) throw new Error("Aluno não encontrado.");
        await kodlandApi.updateStudent(student.id, { phone });
      }
      clearStudentNotificationSourceCache(); await refresh(true);
    },
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

const labels = { absence: "Falta", classroom: "Atividade de aula", homework: "Dever de casa" };
export function StudentNotificationBell() {
  const state = useStudentNotifications();
  const news = useReleaseNotes();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  if (!state) return null;
  const NavigationLink = state.demo ? "a" : Link;
  const pending = state.settings?.enabled ? state.cases.filter(needsNotificationContact) : [];
  const newsUnread = (news?.unread ?? 0) > 0;
  const count = pending.length;
  const list = [...state.cases].sort((a, b) => Number(needsNotificationContact(b)) - Number(needsNotificationContact(a)) || b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id));
  return <div className="notifications-anchor"><div><button ref={trigger} aria-expanded={open} aria-controls={panelId} type="button" className="button button-ghost notification-bell" aria-label={`Notificações: ${count} pendentes`} title="Notificações" onClick={() => setOpen(value => !value)}><Bell size={20} aria-hidden="true" />{count > 0 && <span className="notification-counter" aria-hidden="true">{count > 99 ? "99+" : count}</span>}</button>
    <HeaderDropdown open={open} id={panelId} label="Notificações" trigger={trigger} onClose={() => setOpen(false)} className="student-alerts-dropdown">
      <div className="notifications-heading"><div><h2>Notificações</h2><small>{count ? `${count} pendente${count === 1 ? "" : "s"}` : "Tudo em dia"}</small></div><div className="notification-heading-actions">
        <button type="button" aria-label="Atualizar notificações" title="Atualizar notificações" disabled={state.loading} onClick={() => void state.refresh(true)}><RefreshCw size={18} aria-hidden="true" /></button>
        <NavigationLink aria-label="Configurar notificações" title="Configurar notificações" href={state.demo ? "/demo?section=notifications#settings" : "/settings#notifications"} onClick={() => { setOpen(false); window.dispatchEvent(new Event("nexusclass:open-notification-settings")); }}><Settings size={18} aria-hidden="true" /></NavigationLink>
        <button type="button" aria-label="Fechar notificações" title="Fechar notificações" onClick={() => setOpen(false)}><X size={18} aria-hidden="true" /></button>
      </div></div>
      <div className="notifications-scroll">
        {state.error && <p className="form-error notification-status" role="alert">{state.error}</p>}
        {!state.demo && state.autoSync.phase === "error" && state.autoSync.message && <p className="form-error notification-status" role="status">{state.autoSync.message}</p>}
        {state.warnings.map(item => <p className="muted notification-status" key={item}>{item}</p>)}
        {!state.settings?.enabled && <p className="muted notification-status">Ative os alertas nas configurações para acompanhar seus alunos.</p>}
        {state.loading && !state.cases.length && <p className="muted notification-status" role="status">Atualizando notificações…</p>}
        <div className="notification-list">
          {news && <button className="notification-news-row" type="button" onClick={() => { setOpen(false); news.open(() => trigger.current?.focus()); }}><span className="notification-row-icon" aria-hidden="true"><Bell size={18} /></span><span className="notification-row-content"><strong>Novidades da aplicação</strong><small>{newsUnread ? `${news.unread} melhorias para conferir` : "Confira as últimas melhorias"}</small></span><ChevronRight size={18} aria-hidden="true" /></button>}
          {list.map(item => {
            const isPending = needsNotificationContact(item);
            return <article className="notification-card" key={item.id}><NavigationLink className="notification-row" href={notificationTarget(item.notification, state.demo)} onClick={() => { setOpen(false); void state.read(item).catch(() => undefined); }}>
              <span className={`notification-row-icon${isPending ? " is-pending" : ""}`} aria-hidden="true"><Bell size={18} /></span>
              <span className="notification-row-content"><strong>{item.notification.student_name}</strong><span>{item.notification.reason}</span><small>{labels[item.notification.category]} · {item.notification.class_name} · {item.notification.lesson_label} · {item.notification.lesson_date.split("-").reverse().join("/")}</small><small>{isPending ? "Contato pendente" : item.active ? "Contato confirmado" : "Fora das pendências atuais"}</small></span>
              <ChevronRight size={18} aria-hidden="true" />
            </NavigationLink></article>;
          })}
        </div>
        {!state.loading && !list.length && <p className="muted notification-status">Nenhuma notificação de alunos por enquanto.</p>}
      </div>
    </HeaderDropdown></div></div>;
}

export function NotificationSettingsPanel() {
  const state = useStudentNotifications();
  const [draft, setDraft] = useState<NotificationSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<number | null>(null);
  useEffect(() => { if (state?.settings) { const timer = setTimeout(() => setDraft(current => current ?? state.settings), 0); return () => clearTimeout(timer); } }, [state?.settings]);
  if (!state) return <p>Notificações indisponíveis neste contexto.</p>;
  if (!draft) return <div><p role="status">Carregando notificações…</p>{state.error && <p role="alert">{state.error}</p>}</div>;
  const change = (patch: Partial<NotificationSettings>) => { setDraft({ ...draft, ...patch }); setPreview(null); setNotice(""); };
  const run = async (save: boolean) => { setBusy(true); setError(""); try { validateActivityMessageTemplate(draft.activity_message_template); if (save) { await state.save(draft); setNotice("Regras de notificações salvas."); } else setPreview(await state.preview(draft)); } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar."); } finally { setBusy(false); } };
  return <section className="panel settings-section settings-card notification-settings" aria-labelledby="notification-settings-title"><div className="settings-section-heading"><span className="settings-section-icon"><Bell size={19} aria-hidden="true" /></span><div><h3 id="notification-settings-title">Alertas de acompanhamento</h3><p>Aparecem no sino e são recalculados ao abrir o app ou sincronizar a Kodland. Nada é enviado aos responsáveis sem a sua revisão.</p></div></div><form onSubmit={event => { event.preventDefault(); void run(true); }}><fieldset disabled={busy} className="settings-fieldset notification-fields">
    <label><input type="checkbox" checked={draft.enabled} onChange={event => change({ enabled: event.target.checked })} /> Ativar notificações</label>
    <label><input type="checkbox" checked={draft.attendance_enabled} onChange={event => change({ attendance_enabled: event.target.checked })} /> Alertar faltas sem justificativa</label>
    <label className="field">Atividades de aula<select className="input" value={draft.classroom_rule} onChange={event => change({ classroom_rule: event.target.value as NotificationSettings["classroom_rule"] })}><option value="off">Não alertar</option><option value="none_submitted">Nenhuma atividade da aula entregue</option><option value="more_than">Mais de N atividades sem entregar</option></select></label>
    {draft.classroom_rule === "more_than" && <label className="field">Limite de atividades (N)<Input type="number" min="0" max="1000" value={draft.classroom_threshold} onChange={event => change({ classroom_threshold: Number(event.target.value) })} /><small>Mais de 2 significa 3 ou mais pendentes.</small></label>}
    <label><input type="checkbox" checked={draft.homework_enabled} onChange={event => change({ homework_enabled: event.target.checked })} /> Alertar deveres de casa vencidos</label>
    <div className="notification-form-grid"><label className="field">Tolerância: minutos após o fim da aula antes de alertar<Input type="number" min="0" max="43200" value={draft.tolerance_minutes} onChange={event => change({ tolerance_minutes: Number(event.target.value) })} /></label><label className="field">Deveres sem prazo: cobrar após quantos dias da aula (vazio = não cobrar)<Input type="number" min="0" max="365" placeholder="Não cobrar sem prazo" value={draft.homework_days_after_lesson ?? ""} onChange={event => change({ homework_days_after_lesson: event.target.value === "" ? null : Number(event.target.value) })} /><small>Prazo às 23:59 no fuso escolhido. Vazio desativa cobrança sem prazo explícito.</small></label><label className="field">Acompanhar aulas a partir de<Input type="date" required value={draft.start_date} onChange={event => change({ start_date: event.target.value })} /></label><label className="field">Fuso horário<Input required value={draft.time_zone} onChange={event => change({ time_zone: event.target.value })} /></label></div>
    <small className="muted">A atualização automática depende da integração Kodland ativa, em Integrações e dados.</small>
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{preview !== null && <p role="status">Com estas regras, {preview} alerta(s) apareceriam agora. A prévia não salva nada.</p>}
    <div className="settings-card-footer"><span>Regras do sino de notificações.</span><div className="settings-card-actions"><Button type="button" className="button-ghost" onClick={() => void run(false)}>Ver prévia</Button><Button type="submit">{busy ? "Salvando…" : "Salvar alertas"}</Button></div></div>
  </fieldset></form></section>;
}

export function NotificationResolution({ onContext }: { onContext?: (item: StudentNotification) => void }) {
  return <Suspense fallback={<p role="status">Localizando a pendência…</p>}><NotificationResolutionContent onContext={onContext} /></Suspense>;
}
function NotificationResolutionContent({ onContext }: { onContext?: (item: StudentNotification) => void }) {
  const state = useStudentNotifications();
  const id = useSearchParams().get("notification") ?? "";
  const notification = state?.cases.find(item => item.id === id)?.notification;
  useEffect(() => { if (notification) onContext?.(notification); }, [notification, onContext]);
  if (!state || !id) return null;
  const item = state.cases.find(item => item.id === id);
  if (state.loading && !item) return <p role="status">Localizando a pendência…</p>;
  if (!item) return <section className="panel"><h3>Alerta indisponível</h3><p>Este alerta foi removido ou não pertence a esta conta. Abra a central e atualize as notificações.</p></section>;
  return <NotificationResolutionCard key={`${item.id}:${item.notification.revision}`} item={item} />;
}

function NotificationResolutionCard({ item }: { item: NotificationCase }) {
  const state = useStudentNotifications()!;
  const notification = item.notification;
  const [message, setMessage] = useState(() => notificationMessage(notification, notification.category === "absence" ? state.absenceTemplate : state.settings?.activity_message_template ?? defaultNotificationSettings().activity_message_template));
  const [phone, setPhone] = useState(notification.guardian_phone);
  const [editingContact, setEditingContact] = useState(!notification.guardian_phone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [opened, setOpened] = useState(false);
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(""); try { await action(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar."); } finally { setBusy(false); } };
  return <section className="panel notification-resolution" aria-label="Resolver notificação"><small>{labels[notification.category]} · {notification.lesson_date.split("-").reverse().join("/")}</small><h3>{notification.student_name} · {notification.class_name}</h3><strong>{notification.lesson_label}</strong><p>{notification.reason}</p>{!item.active && <p role="status">Esta condição não está mais nas pendências atuais. Consulte os dados antes de entrar em contato.</p>}
    {notification.activities.length > 0 && <ul>{notification.activities.map(activity => <li key={activity.id}>{activity.title}{activity.due_at ? ` · Prazo: ${new Date(activity.due_at).toLocaleString("pt-BR")}` : ""}</li>)}</ul>}
    <p>Telefone do responsável: {notification.guardian_phone || "Não cadastrado"}</p><Button type="button" className="button-ghost" onClick={() => setEditingContact(!editingContact)}>Cadastrar ou editar telefone</Button>
    {editingContact && <form onSubmit={event => { event.preventDefault(); void run(async () => { await state.contact(notification, phone); setEditingContact(false); }); }}><fieldset disabled={busy} className="settings-fieldset notification-fields"><label className="field">Telefone do responsável<Input type="tel" value={phone} required onChange={event => setPhone(event.target.value)} /></label><Button type="submit">Salvar telefone</Button></fieldset></form>}
    {notification.category !== "absence" && <ActivityMissingList target={{ source: notification.source, class_id: notification.class_id, student_id: notification.student_id }} loadSource={state.activitySource} onInsert={(block, previous) => setMessage(current => previous && current.includes(previous) ? current.replace(previous, block) : `${current.trimEnd()}\n\n${block}`)} />}
    <label className="field">Mensagem para o responsável<textarea aria-label="Mensagem para o responsável" className="input" rows={6} value={message} onChange={event => setMessage(event.target.value)} /></label>
    <div className="form-actions">{notification.guardian_phone && message.trim() && <a className="button button-primary" href={whatsappUrl(notification.guardian_phone, message)} target="_blank" rel="noreferrer" onClick={() => setOpened(true)}>Abrir WhatsApp</a>}<Button type="button" className="button-ghost" disabled={busy || !item.active || !needsNotificationContact(item)} onClick={() => void run(() => state.confirm(item))}>Confirmar contato realizado</Button></div>
    {opened && <p className="muted">WhatsApp aberto. Após enviar a mensagem, confirme que realizou o contato.</p>}{!needsNotificationContact(item) && item.active && <p role="status">Contato confirmado para esta pendência.</p>}{error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
