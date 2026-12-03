"use client";

import Link from "next/link";
import { availabilityMeetings } from "@/lib/availability-meetings";
import { readWithDeadline } from "@/lib/read-deadline";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MessageSettings } from "./message-settings";
import { NotificationSettingsPanel } from "./student-notifications";
import { DataContent, type DataDemoAdapter } from "@/components/data-page";
import { AccountUsernameSettings } from "@/components/account-username-settings";
import { SlackSettings } from "@/components/slack-settings";
import { useAuthUser } from "@/components/auth-user-context";
import { Button, Input } from "@/components/ui";
import { CalendarClock, Clock3, MessageCircle, Plug, Plus, ShieldCheck, UserRound } from "lucide-react";
import { manualAdapter as productionAdapter } from "@/lib/manual-adapters-runtime";
import type { ManualAdapters } from "@/lib/manual-adapters";
import { type ManualAvailability, type ManualOccurrence, type TutorPreferences } from "@/lib/manual-operations";
import type { ManualClass } from "@/lib/manual-teaching";

const weekdays = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const minutes = (value: string) => { const [hour, minute] = value.split(":").map(Number); return hour * 60 + minute; };
const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
const todayInSaoPaulo = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const settingsSections = [
  { id: "account", label: "Conta", hint: "Acesso e nick", description: "Como você entra no NexusClass.", icon: UserRound },
  { id: "lessons", label: "Aulas e agenda", hint: "Padrões e disponibilidade", description: "Valores dos novos cadastros e horários livres na semana.", icon: CalendarClock },
  { id: "communication", label: "Comunicação", hint: "Mensagens e alertas", description: "Textos enviados aos responsáveis e alertas do sino.", icon: MessageCircle },
  { id: "integrations", label: "Integrações e dados", hint: "Kodland, Slack e backup", description: "Plataformas conectadas, sincronização e cópias dos seus dados.", icon: Plug },
] as const;
export type SettingsSection = (typeof settingsSections)[number]["id"];

/** Old section names keep working in links, hashes and `?section=`; each maps to its new group and card. */
const sectionAliases: Record<string, { section: SettingsSection; card?: string }> = {
  account: { section: "account" },
  lessons: { section: "lessons" }, defaults: { section: "lessons", card: "defaults" }, availability: { section: "lessons", card: "availability" },
  communication: { section: "communication" }, message: { section: "communication", card: "messages" }, messages: { section: "communication", card: "messages" }, notifications: { section: "communication", card: "notifications" },
  integrations: { section: "integrations" }, integration: { section: "integrations", card: "kodland" }, kodland: { section: "integrations", card: "kodland" }, slack: { section: "integrations", card: "slack" }, data: { section: "integrations" },
};
export function resolveSettingsSection(value: string | null | undefined) { return value ? sectionAliases[value.replace(/^#/, "")] ?? null : null; }

type SettingsProps = { adapter?: ManualAdapters; accountAccess?: boolean; dataDemo?: DataDemoAdapter; initialSection?: SettingsSection | "data"; administrator?: boolean; slackOwnerUid?: string };

export function SettingsContent({ adapter = productionAdapter, accountAccess = false, dataDemo, initialSection, administrator = false, slackOwnerUid }: SettingsProps) {
  const sections = settingsSections.filter((item) => accountAccess || item.id !== "account");
  const [section, setSection] = useState<SettingsSection>(resolveSettingsSection(initialSection)?.section ?? (accountAccess ? "account" : "lessons"));
  const [focusCard, setFocusCard] = useState<string | null>(null);
  useEffect(() => {
    const open = (target: { section: SettingsSection; card?: string } | null) => { if (!target) return; setSection(target.section); setFocusCard(target.card ?? null); };
    const syncLocation = () => open(resolveSettingsSection(new URLSearchParams(window.location.search).get("section")) ?? resolveSettingsSection(window.location.hash));
    const openNotifications = () => open({ section: "communication", card: "notifications" });
    window.addEventListener("nexusclass:open-notification-settings", openNotifications);
    const timer = window.setTimeout(syncLocation, 0);
    window.addEventListener("hashchange", syncLocation);
    return () => { window.clearTimeout(timer); window.removeEventListener("hashchange", syncLocation); window.removeEventListener("nexusclass:open-notification-settings", openNotifications); };
  }, []);
  useEffect(() => {
    if (!focusCard) return;
    const timer = window.setTimeout(() => document.getElementById(`settings-card-${focusCard}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
    return () => window.clearTimeout(timer);
  }, [focusCard, section]);
  const availabilityLoaded = useRef(false);
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [availabilityFailed, setAvailabilityFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [availabilityAttempt, setAvailabilityAttempt] = useState(0);
  const [preferences, setPreferences] = useState<TutorPreferences | null>(null);
  const [availability, setAvailability] = useState<ManualAvailability[]>([]);
  const [classes, setClasses] = useState<ManualClass[]>([]);
  const [occurrences, setOccurrences] = useState<ManualOccurrence[]>([]);
  const [defaultRate, setDefaultRate] = useState("");
  const [newSlot, setNewSlot] = useState({ week_day: 1, start_time: "18:00", end_time: "21:00" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void readWithDeadline(() => Promise.all([adapter.preferences.get(), adapter.settings.get()]), "Configurações").then(([prefs, finance]) => {
      if (!active) return;
      setPreferences(prefs); setDefaultRate(finance.default_hourly_rate_cents == null ? "" : (finance.default_hourly_rate_cents / 100).toFixed(2).replace(".", ","));
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Não foi possível carregar as configurações."); });
    return () => { active = false; };
  }, [adapter, loadAttempt]);
  useEffect(() => {
    availabilityLoaded.current = false;
  }, [adapter]);
  useEffect(() => {
    if (section !== "lessons" || availabilityLoaded.current) return;
    let active = true;
    const timer = setTimeout(() => {
      setAvailabilityLoading(true);
      void readWithDeadline(() => Promise.all([adapter.operations.availability(), adapter.teaching.classes(), adapter.operations.occurrences()]), "Disponibilidade").then(([slots, rows, meetings]) => {
        if (!active) return;
        setAvailability(slots); setClasses(rows); setOccurrences(meetings); availabilityLoaded.current = true;
      }).catch(reason => { if (active) { setAvailabilityFailed(true); setError(reason instanceof Error ? reason.message : "Não foi possível carregar a disponibilidade."); } })
        .finally(() => { if (active) setAvailabilityLoading(false); });
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [adapter, section, availabilityAttempt]);
  const meetings = useMemo(() => availabilityMeetings(classes, occurrences, todayInSaoPaulo()), [classes, occurrences]);
  const freeByAvailability = useMemo(() => new Map(availability.map((availabilityItem) => {
    let free: Array<[number, number]> = [[minutes(availabilityItem.start_time), minutes(availabilityItem.end_time)]];
    const today = todayInSaoPaulo();
    const activeClassIds = new Set(classes.filter((item) => item.active).map((item) => item.id));
    const occupied = meetings.filter((item) => activeClassIds.has(item.class_id) && item.lesson_date >= today && (item.status === "planned" || item.status === "held") && new Date(`${item.lesson_date}T12:00:00Z`).getUTCDay() === availabilityItem.week_day).map((item) => [minutes(item.start_time), minutes(item.start_time) + item.duration_minutes] as [number, number]);
    for (const [occupiedStart, occupiedEnd] of occupied) free = free.flatMap(([start, end]) => occupiedEnd <= start || occupiedStart >= end ? [[start, end]] : [[start, Math.max(start, occupiedStart)], [Math.min(end, occupiedEnd), end]].filter(([left, right]) => right > left) as Array<[number, number]>);
    return [availabilityItem.id, free.map(([start, end]) => `${clock(start)}–${clock(end)}`).join(", ") || "sem horário livre"];
  })), [availability, classes, meetings]);

  function selectSection(value: SettingsSection) {
    if (busy || availabilityBusy) return;
    setSection(value); setFocusCard(null); setError(""); setNotice("");
  }

  async function saveDefaults(event: FormEvent) {
    event.preventDefault();
    if (!preferences || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const rate = Math.round(Number(defaultRate.replace(",", ".")) * 100);
      if (!Number.isInteger(rate) || rate <= 0) throw new Error("Informe uma tarifa padrão válida.");
      const changes = { default_duration_minutes: preferences.default_duration_minutes, default_payment_day: preferences.default_payment_day };
      const saved = await adapter.preferences.save({ ...changes, onboarding_completed: true });
      await adapter.settings.setDefaultRate(rate);
      setPreferences((current) => current ? { ...current, ...changes, onboarding_completed: saved.onboarding_completed, updated_at: saved.updated_at } : saved);
      setNotice("Padrões das aulas salvos.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  }

  async function toggleKodland(enabled: boolean) {
    if (!preferences || busy) return;
    const previous = preferences.kodland_enabled;
    setPreferences({ ...preferences, kodland_enabled: enabled });
    setBusy(true); setError(""); setNotice("");
    try {
      const saved = await adapter.preferences.save({ kodland_enabled: enabled, onboarding_completed: true });
      setPreferences((current) => current ? { ...current, kodland_enabled: enabled, onboarding_completed: saved.onboarding_completed, updated_at: saved.updated_at } : saved);
      setNotice(enabled ? "Integração Kodland ativada." : "Integração Kodland desativada.");
    } catch (reason) {
      setPreferences((current) => current ? { ...current, kodland_enabled: previous } : current);
      setError(reason instanceof Error ? reason.message : "Não foi possível alterar a integração.");
    } finally { setBusy(false); }
  }

  async function addAvailability() {
    if (availabilityBusy) return;
    setAvailabilityBusy(true); setError(""); setNotice("");
    try {
      const saved = await adapter.operations.saveAvailability({ id: `availability-${crypto.randomUUID()}`, ...newSlot, active: true });
      setAvailability((current) => [...current, saved].sort((a, b) => a.week_day - b.week_day || a.start_time.localeCompare(b.start_time)));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar o horário."); }
    finally { setAvailabilityBusy(false); }
  }

  async function removeAvailability(id: string) {
    if (availabilityBusy) return;
    setAvailabilityBusy(true); setError(""); setNotice("");
    try {
      await adapter.operations.deleteAvailability(id);
      setAvailability((current) => current.filter((slot) => slot.id !== id));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível remover o horário."); }
    finally { setAvailabilityBusy(false); }
  }

  const adminLink = administrator ? <Link href="/admin" className="settings-admin-link"><ShieldCheck size={18} aria-hidden="true" /><span>Administração</span></Link> : null;
  const loadingPreferences = error && !preferences
    ? <Button type="button" className="button-ghost button-small" onClick={() => { setError(""); setLoadAttempt(value => value + 1); }}>Tentar novamente</Button>
    : <p className="muted settings-empty" role="status">Carregando…</p>;
  const groupHeading = (id: SettingsSection) => { const item = settingsSections.find((entry) => entry.id === id)!; return <header className="settings-group-heading"><h2>{item.label}</h2><p>{item.description}</p></header>; };
  const kodlandToggle = <label className="settings-toggle"><span><strong>Integração ativa</strong><small>Mostra as turmas, o cronograma e as atividades da Kodland no app.</small></span><input type="checkbox" checked={preferences?.kodland_enabled ?? false} disabled={!preferences || busy} onChange={(event) => void toggleKodland(event.target.checked)} /><i aria-hidden="true" /></label>;
  const slack = <div id="settings-card-slack" className="settings-slack-card">{slackOwnerUid ? <SlackSettings ownerUid={slackOwnerUid} /> : <SlackSettings demo />}</div>;

  return <div className="settings-page settings-layout">
    <nav className="settings-menu" aria-label="Configurações"><div className="settings-tabs" role="tablist" aria-label="Seções das configurações" aria-orientation="vertical">{sections.map((item, index) => {
      const Icon = item.icon;
      return <button key={item.id} id={`settings-tab-${item.id}`} type="button" role="tab" aria-selected={section === item.id} aria-controls={`settings-panel-${item.id}`} aria-label={item.label} aria-describedby={`settings-tab-hint-${item.id}`} tabIndex={section === item.id ? 0 : -1} disabled={busy || availabilityBusy} onClick={() => selectSection(item.id)} onKeyDown={(event) => {
        const offset = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
        const target = event.key === "Home" ? 0 : event.key === "End" ? sections.length - 1 : offset ? (index + offset + sections.length) % sections.length : -1;
        if (target < 0) return;
        event.preventDefault(); selectSection(sections[target].id);
        document.getElementById(`settings-tab-${sections[target].id}`)?.focus();
      }}><span className="settings-tab-icon"><Icon size={18} aria-hidden="true" /></span><span className="settings-tab-text"><span className="settings-tab-label">{item.label}</span><small id={`settings-tab-hint-${item.id}`} className="settings-tab-hint">{item.hint}</small></span></button>;
    })}</div>{adminLink}</nav>
    <div className="settings-content">
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}

    {accountAccess && <div id="settings-panel-account" className="settings-group" role="tabpanel" aria-labelledby="settings-tab-account" hidden={section !== "account"} tabIndex={0}>
      {groupHeading("account")}
      <AccountUsernameSettings />
    </div>}

    <div id="settings-panel-lessons" className="settings-group" role="tabpanel" aria-labelledby="settings-tab-lessons" hidden={section !== "lessons"} tabIndex={0}>
      {groupHeading("lessons")}
      <form id="settings-card-defaults" className="panel settings-section settings-card" aria-labelledby="settings-defaults-title" onSubmit={saveDefaults}>
        <div className="settings-section-heading"><span className="settings-section-icon"><Clock3 size={19} aria-hidden="true" /></span><div><h3 id="settings-defaults-title">Padrões das aulas</h3><p>Preenchidos automaticamente em novas turmas e aulas.</p></div></div>
        {preferences ? <fieldset className="settings-fieldset" disabled={busy}><div className="settings-default-grid">
          <label><span>Duração</span><span className="settings-input-with-suffix"><Input type="number" min="15" max="480" value={preferences.default_duration_minutes} onChange={(event) => setPreferences({ ...preferences, default_duration_minutes: Number(event.target.value) })} /><small>minutos</small></span></label>
          <label><span>Dia de pagamento</span><span className="settings-input-with-suffix"><Input type="number" min="1" max="31" value={preferences.default_payment_day} onChange={(event) => setPreferences({ ...preferences, default_payment_day: Number(event.target.value) })} /><small>do mês</small></span></label>
          <label><span>Tarifa por hora</span><span className="settings-input-with-prefix"><small>R$</small><Input inputMode="decimal" value={defaultRate} onChange={(event) => setDefaultRate(event.target.value)} /></span></label>
        </div></fieldset> : loadingPreferences}
        <div className="settings-card-footer"><span>Aplicado aos próximos cadastros.</span><Button type="submit" disabled={busy || !preferences}>{busy ? "Salvando…" : "Salvar"}</Button></div>
      </form>
      <section id="settings-card-availability" className="panel settings-section settings-card settings-availability" aria-labelledby="settings-availability-title">
        <div className="settings-section-heading"><span className="settings-section-icon"><CalendarClock size={19} aria-hidden="true" /></span><div><h3 id="settings-availability-title">Disponibilidade semanal</h3><p>Horários em que você aceita aulas. Salvo automaticamente.</p></div></div>
        {availabilityLoading && <p role="status" className="muted settings-empty">Carregando disponibilidade…</p>}
        {availabilityFailed && !availabilityLoading && <Button type="button" className="button-ghost button-small" onClick={() => { setError(""); setAvailabilityFailed(false); setAvailabilityAttempt(value => value + 1); }}>Tentar novamente</Button>}
        {!availabilityLoading && availability.filter((item) => item.active).length === 0 && <p className="muted settings-empty">Nenhum horário cadastrado.</p>}
        <div className="availability-list">{availability.filter((item) => item.active).map((item) => <div className="availability-row" key={item.id}><span><strong>{weekdays[item.week_day]} · {item.start_time}–{item.end_time}</strong><small className="muted">Livre após descontar aulas: {freeByAvailability.get(item.id)}</small></span><button className="button button-ghost button-small" type="button" disabled={availabilityBusy || availabilityLoading} onClick={() => void removeAvailability(item.id)}>Remover</button></div>)}</div>
        <div className="availability-add"><label><span>Dia da semana</span><select className="input" value={newSlot.week_day} onChange={(event) => setNewSlot({ ...newSlot, week_day: Number(event.target.value) })}>{weekdays.map((day, index) => <option value={index} key={day}>{day}</option>)}</select></label><label><span>Início</span><Input type="time" value={newSlot.start_time} onChange={(event) => setNewSlot({ ...newSlot, start_time: event.target.value })} /></label><label><span>Fim</span><Input type="time" value={newSlot.end_time} onChange={(event) => setNewSlot({ ...newSlot, end_time: event.target.value })} /></label><Button className="availability-add-button" disabled={availabilityBusy || availabilityLoading} type="button" aria-label="Adicionar horário" title="Adicionar horário" onClick={() => void addAvailability()}><Plus size={20} aria-hidden="true" /></Button></div>
      </section>
    </div>

    <div id="settings-panel-communication" className="settings-group" role="tabpanel" aria-labelledby="settings-tab-communication" hidden={section !== "communication"} tabIndex={0}>
      {groupHeading("communication")}
      <div id="settings-card-messages">{preferences ? <MessageSettings absence={preferences.absence_message_template} onAbsenceChange={value => setPreferences({ ...preferences, absence_message_template: value })} saveAbsence={async () => { await adapter.preferences.save({ absence_message_template: preferences.absence_message_template }); }} /> : <section className="panel settings-section settings-card"><div className="settings-section-heading"><span className="settings-section-icon"><MessageCircle size={19} aria-hidden="true" /></span><div><h3>Modelos de mensagem</h3></div></div>{loadingPreferences}</section>}</div>
      <div id="settings-card-notifications">{section === "communication" && <NotificationSettingsPanel />}</div>
    </div>

    <div id="settings-panel-integrations" className="settings-group" role="tabpanel" aria-labelledby="settings-tab-integrations" hidden={section !== "integrations"} tabIndex={0}>
      {groupHeading("integrations")}
      {section === "integrations" && <DataContent demo={dataDemo} kodlandControl={kodlandToggle} kodlandEnabled={preferences?.kodland_enabled} afterSync={slack} />}
    </div>
    </div>
  </div>;
}

export default function SettingsPage() { const user = useAuthUser(); return <SettingsContent key={user.id} accountAccess slackOwnerUid={user.id} administrator={user.email.trim().toLowerCase() === "ezeklobo.dev@gmail.com"} />; }
