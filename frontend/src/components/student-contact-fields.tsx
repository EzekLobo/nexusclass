"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { ApiError, kodlandApi, manualTeachingApi, type KodlandStudent } from "@/lib/api";
import { restoreKodlandCredentials } from "@/lib/browser-credentials";
import { KodlandSyncPersistenceError, KodlandSyncResponseError } from "@/lib/kodland-sync-response";
import type { ManualStudent } from "@/lib/manual-teaching";
import { notifyStudentNotificationsChanged } from "@/lib/student-notification-store";
import { whatsappUrl } from "@/lib/whatsapp";
import { WelcomeContact } from "./welcome-contact";
import { Button, Input } from "./ui";

export function StudentContactFields({ student, demo = false, onSaved, onContactRefreshed }: { student: KodlandStudent | ManualStudent; demo?: boolean; onSaved: (phone: string) => void; onContactRefreshed?: (phone: string) => void }) {
  const demoKey = `nexusclass.demo.student-phone.${student.id}`;
  const [phone, setPhone] = useState(() => { try { return demo ? localStorage.getItem(demoKey) ?? student.student_phone ?? "" : student.student_phone ?? ""; } catch { return student.student_phone ?? ""; } });
  const [savedPhone, setSavedPhone] = useState(phone);
  const [profilePhone, setProfilePhone] = useState(student.student_phone ?? "");
  if (!demo && profilePhone !== (student.student_phone ?? "")) {
    const value = student.student_phone ?? "";
    setProfilePhone(value);
    if (phone === savedPhone) { setPhone(value); setSavedPhone(value); }
  }
  const [recipient, setRecipient] = useState("guardian");
  const [saving, setSaving] = useState(false);
  const [refreshingContact, setRefreshingContact] = useState(false);
  const [guardianPhone, setGuardianPhone] = useState(student.phone ?? "");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const valid = (value: string) => /^\d{10,15}$/.test(value.replace(/\D/g, ""));
  const target = recipient === "student" ? savedPhone : guardianPhone;
  async function save() {
    setError(""); setNotice(""); setSaving(true);
    try {
      const value = phone.trim();
      if (demo) localStorage.setItem(demoKey, value);
      else if ("external_id" in student) await kodlandApi.updateStudent(student.id, { student_phone: value });
      else await manualTeachingApi.saveStudent({ ...student, student_phone: value });
      setSavedPhone(value); onSaved(value); if (!demo) notifyStudentNotificationsChanged(); setNotice("Número do aluno salvo.");
    } catch { setError("Não foi possível salvar o número. Tente novamente."); }
    finally { setSaving(false); }
  }
  async function refreshContact() {
    if (!("external_id" in student) || demo || refreshingContact) return;
    setError(""); setNotice(""); setRefreshingContact(true);
    try {
      const credentials = await restoreKodlandCredentials();
      if (!credentials) throw new Error("Salve as credenciais da Kodland em Configurações antes de atualizar o contato.");
      await kodlandApi.sync(credentials.username.trim(), credentials.password, "profiles", { profileStudentIds: [student.external_id] });
      const refreshed = (await kodlandApi.students()).items.find(item => item.id === student.id || item.external_id === student.external_id);
      const value = refreshed?.phone?.trim() ?? "";
      setGuardianPhone(value);
      onContactRefreshed?.(value);
      notifyStudentNotificationsChanged();
      setNotice(value ? "Contato atualizado pela Kodland." : "A Kodland respondeu, mas não informou um contato para este aluno.");
    } catch (reason) {
      setError(reason instanceof ApiError || reason instanceof KodlandSyncResponseError || reason instanceof KodlandSyncPersistenceError || reason instanceof Error
        ? reason.message
        : "Não foi possível atualizar o contato. Tente novamente.");
    } finally { setRefreshingContact(false); }
  }
  return <div className="form management-form">
    <label className="field">WhatsApp do responsável / contato cadastrado<Input type="tel" value={guardianPhone} readOnly placeholder="Não carregado" /></label>
    {"external_id" in student && !demo && <Button type="button" className="button-ghost" disabled={refreshingContact} aria-busy={refreshingContact} onClick={() => void refreshContact()}><RefreshCw size={17} aria-hidden="true" className={refreshingContact ? "sync-icon-spinning" : undefined} /> {refreshingContact ? "Atualizando contato…" : "Atualizar contato"}</Button>}
    <label className="field">WhatsApp do aluno<Input type="tel" inputMode="tel" autoComplete="off" placeholder="DDD e número" value={phone} onChange={event => { setPhone(event.target.value); setNotice(""); }} /></label>
    <Button type="button" disabled={saving || phone.trim() === savedPhone || Boolean(phone.trim() && !valid(phone))} onClick={() => void save()}>{saving ? "Salvando…" : "Salvar número do aluno"}</Button>
    {phone.trim() && !valid(phone) && <p role="status">Informe de 10 a 15 dígitos, incluindo DDD.</p>}
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
    <label className="field">Enviar mensagem para<select className="input" value={recipient} onChange={event => setRecipient(event.target.value)}><option value="guardian">Responsável / contato cadastrado</option><option value="student">Aluno</option></select></label>
    {!valid(target) && <p className="muted">{recipient === "student" ? "Salve um número válido do aluno para enviar." : "Contato do responsável não cadastrado."}</p>}
    <WelcomeContact name={student.name} phone={guardianPhone} className={"external_class_name" in student ? student.external_class_name : ""} />
    <a className="button button-primary" aria-disabled={!valid(target)} href={valid(target) ? whatsappUrl(target, `Olá! Gostaria de conversar sobre as aulas de ${student.name}.`) : undefined} target="_blank" rel="noreferrer" onClick={event => { if (!valid(target)) event.preventDefault(); }}>Abrir WhatsApp</a>
  </div>;
}
