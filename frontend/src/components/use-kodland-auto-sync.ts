"use client";
import { activityWindow, markRefreshed, refreshDue, refreshStamp, type ActivityWindow } from "@/lib/automatic-refresh-cache";
import { calendarDay } from "@/lib/sync-policy";
import { refreshIncompleteProfiles } from "@/lib/auto-sync-profiles";
import { subscribeTutorPreferencesChanged } from "@/lib/tutor-preference-events";
import { setAutomaticPayrollEnabled } from "@/lib/auto-sync-payroll";
import { automaticTasks, attendanceConfirmed, type AutomaticTaskState } from "@/lib/kodland-sync-policy";
import { subscribeStudentNotifications } from "@/lib/student-notification-store";
import { KodlandAutoSyncBusyError, kodlandAutoSyncAvailable } from "@/lib/kodland-sync-lock";
import { readKodlandLocal, watchKodlandSync } from "@/lib/kodland-sync-client";
import { classifyOperationError } from "@/lib/operation-log";
import { reportOperation } from "@/lib/operation-log-client";
import { useEffect, useState } from "react";
import { kodlandApi, tutorPreferencesApi, type KodlandExtraLesson, type KodlandGroup, type KodlandLesson, type KodlandStudent } from "@/lib/api";
import { restoreKodlandCredentials } from "@/lib/browser-credentials";
import { getFirebaseAuth } from "@/lib/firebase";
import { createKodlandAutoSync, type AutoSyncStatus } from "@/lib/kodland-auto-sync";
import { groupRequestDue, planRequestRound } from "@/lib/kodland-request-policy";
import { backoffMessage, kodlandBackoff, recordKodlandFailure, recordKodlandSuccess } from "@/lib/kodland-backoff";
import { meterKodlandAvoided, meterKodlandRequest } from "@/lib/kodland-request-meter";

/** Pause between automatic rounds when more groups are due than the per-round budget. */
const ROUND_PAUSE_MS = 30000;
/** Returning to the tab re-checks at most once per minute. */
const RESUME_THROTTLE_MS = 60000;

/** Runs only for authenticated accounts, while a visible tab has connectivity. */
export function useKodlandAutoSync(uid: string, demo: boolean, pathname = typeof window === "undefined" ? "" : window.location.pathname) {
  const [status, setStatus] = useState<AutoSyncStatus>({ phase: "idle" });
  useEffect(() => {
    if (demo) return;
    let disposed = false;
    let ticking = false;
    let enabledOverride: boolean | null = null;
    let preferencesRevision = 0;
    const accountOwner = () => !disposed && getFirebaseAuth().currentUser?.uid === uid;
    const owner = () => accountOwner() && enabledOverride !== false;
    let cache: { until: number; groups: KodlandGroup[]; lessons: KodlandLesson[]; extras: KodlandExtraLesson[]; students: KodlandStudent[]; states: Record<string, AutomaticTaskState>; updatedAt: Record<string, string>; blockedGroups: string[]; schedule: string | null } | null = null;
    let automaticRunning = false;
    let disabledUntil = 0;
    let previousPathname = pathname;
    let currentPathname = pathname;
    let agendaEntryPending = previousPathname === "/dashboard";
    let readyAt = Date.now();
    let page: "agenda" | "activities" | "attendance" | null = pathname === "/dashboard" ? "agenda" : null;
    let pageRevision = 1;
    let refreshedRevision = 0;
    let pageCompletionPending = false;
    let pageFailed = false;
    const sessionKey = `nexusclass:page-sync:${uid}`;
    const sessionDone = (scope: string) => { try { return sessionStorage.getItem(`${sessionKey}:${scope}`) === "1"; } catch { return false; } };
    const markSessionDone = (scope: string) => { try { sessionStorage.setItem(`${sessionKey}:${scope}`, "1"); } catch { /* Continue with in-memory state. */ } };
    let scheduleRefreshed = sessionDone("schedule");
    let attendanceRefreshed = sessionDone("attendance");
    let activitiesRefreshed = sessionDone("activities");
    const correctionGroups = new Map<string, number>();
    let priorityGroup: string | null = null;
    const recordingAttemptsThisVisit = new Set<string>();
    const inflight = new Map<string, Promise<Awaited<ReturnType<typeof kodlandApi.sync>> | undefined>>();
    let continuationTimer: ReturnType<typeof setTimeout> | undefined;
    let lastResume = 0;
    const unsubscribe = subscribeStudentNotifications(change => { if (change === "source" && !automaticRunning) { cache = null; disabledUntil = 0; } });
    const synchronize = async (credentials: { username: string; password: string }, mode: "schedule" | "classroom" | "corrections" | "profiles", groupId?: string, scope?: "attendance" | "activities", profileStudentIds?: string[], force = false) => {
      if (!owner()) return;
      const key = `page:${mode}:${groupId ?? "all"}:${scope ?? "both"}`;
      const ttl = mode === "schedule" || mode === "classroom" ? 24 * 3600000 : 5 * 60000;
      if (!force && mode !== "profiles" && scope !== "attendance" && !refreshDue(uid, key, ttl)) return;
      // Join a request for the same group/scope that is already running instead of sending another.
      const running = inflight.get(key);
      if (running) { meterKodlandAvoided("shared"); return running; }
      const request = synchronizeNow(credentials, mode, key, groupId, scope, profileStudentIds);
      inflight.set(key, request);
      const release = () => { if (inflight.get(key) === request) inflight.delete(key); };
      request.then(release, release);
      return request;
    };
    const synchronizeNow = async (credentials: { username: string; password: string }, mode: "schedule" | "classroom" | "corrections" | "profiles", key: string, groupId?: string, scope?: "attendance" | "activities", profileStudentIds?: string[]) => {
      automaticRunning = true;
      try {
        let activityWindows: Record<string, ActivityWindow> | undefined;
        if (mode === "corrections" && scope === "activities" && groupId && !refreshDue(uid, `activity-history:${groupId}`, 24 * 3600000)) {
          const [progress, lessons] = await readKodlandLocal(() => Promise.all([kodlandApi.taskProgress(), kodlandApi.lessons()]), crypto.randomUUID(), "Cache das atividades");
          if (!owner()) return;
          const window = activityWindow(groupId, lessons.items, progress.items, calendarDay(Date.now()));
          if (window) activityWindows = { [groupId]: window };
        }
        meterKodlandRequest(`${mode}:${scope ?? "all"}`);
        const result = await watchKodlandSync((report, assertActive) => kodlandApi.sync(credentials.username, credentials.password, mode, { automatic: true, activityWindows, profileStudentIds, correctionGroupIds: groupId ? [groupId] : undefined, refreshSchedule: mode === "schedule", followupScope: scope, onProgress: report, assertActive: () => { assertActive(); if (!owner()) throw new KodlandAutoSyncBusyError("A integração Kodland foi desligada."); } }), message => { if (owner()) setStatus({ phase: "syncing", message }); });
        if (owner() && mode !== "profiles") markRefreshed(uid, key);
        recordKodlandSuccess(uid);
        return result;
      } catch (reason) {
        if (!(reason instanceof KodlandAutoSyncBusyError) && owner()) recordKodlandFailure(uid);
        throw reason;
      } finally { automaticRunning = false; }
    };
    const scoped = async (credentials: { username: string; password: string }, input: Parameters<typeof kodlandApi.syncScope>[2]) => {
      automaticRunning = true;
      meterKodlandRequest(`scope:${input.scope}`);
      try { const result = await kodlandApi.syncScope(credentials.username, credentials.password, input, undefined, { automatic: true, assertActive: () => { if (!owner()) throw new KodlandAutoSyncBusyError("A integração Kodland foi desligada."); } }); recordKodlandSuccess(uid); return result; }
      catch (reason) { if (!(reason instanceof KodlandAutoSyncBusyError) && owner()) recordKodlandFailure(uid); throw reason; }
      finally { automaticRunning = false; }
    };
    const controller = createKodlandAutoSync({
      owner,
      available: () => document.visibilityState === "visible" && navigator.onLine && kodlandAutoSyncAvailable(uid),
      context: async () => {
        const revision = preferencesRevision;
        if (!owner() || disabledUntil > Date.now()) return { enabled: false, groups: [], updatedAt: {} };
        if (!cache || cache.until <= Date.now()) {
          const preferences = await readKodlandLocal(() => tutorPreferencesApi.get(), crypto.randomUUID(), "Preferências da atualização automática");
          const enabled = revision === preferencesRevision ? preferences.kodland_enabled : enabledOverride;
          if (!owner() || !enabled) { disabledUntil = Date.now() + 6 * 3600000; return { enabled: false, groups: [], updatedAt: {} }; }
          const [groups, state, lessons, extras, students, states, schedule] = await readKodlandLocal(() => Promise.all([kodlandApi.groups(), kodlandApi.followupState(), kodlandApi.lessons(), kodlandApi.extraLessons(), kodlandApi.students(), kodlandApi.automaticState(), kodlandApi.scheduleLastUpdatedAt()]), crypto.randomUUID(), "Contexto da atualização automática");
          if (!owner() || revision !== preferencesRevision) return { enabled: false, groups: [], updatedAt: {} };
          cache = { until: Date.now() + 6 * 3600000, groups: groups.items, lessons: lessons.items, extras: extras.items, students: students.items, states, schedule, ...state };
        }
        const agendaEntry = agendaEntryPending;
        const tasks = automaticTasks(Date.now(), cache.groups, cache.lessons, cache.students, cache.states, cache.schedule, cache.extras, agendaEntry, currentPathname === "/dashboard", recordingAttemptsThisVisit);
        return { enabled: owner(), groups: cache.groups.filter(group => !group.archived).map(group => group.external_id), updatedAt: cache.updatedAt, blockedGroups: cache.blockedGroups, tasks };
      },
      credentials: restoreKodlandCredentials,
      sync: async (groupId, credentials) => {
        await synchronize(credentials, "corrections", groupId, "activities", undefined, true);
        if (cache && owner()) { cache.updatedAt[groupId] = new Date().toISOString(); cache.blockedGroups = cache.blockedGroups.filter(id => id !== groupId); }
      },
      runTask: async (task, credentials) => {
        if ((task.kind === "extras_discovery" || task.kind === "recordings") && currentPathname !== "/dashboard") return;
        if (!cache || !owner()) return;
        const current = cache;
        const attempted = { attempts: (current.states[task.id]?.attempts ?? 0) + 1, at: new Date().toISOString(), complete: false };
        // Reserve before the remote request, so reloads and failed requests consume an attempt too.
        current.states[task.id] = attempted;
        await kodlandApi.saveAutomaticTask(task.id, attempted);
        if (!owner()) return;
        let classroomComplete = false;
        let recordingComplete = false;
        let extraCheckComplete = false;
        try {
          if (task.kind === "extras_discovery") {
            agendaEntryPending = false;
            await scoped(credentials, { scope: "extras_discovery", week_date: task.weekDate, known_extra_ids: task.knownExtraIds, time_zone: "America/Sao_Paulo" });
            const latestExtras = await readKodlandLocal(() => kodlandApi.extraLessons(), crypto.randomUUID(), "Aulas extras atualizadas");
            if (owner()) current.extras = latestExtras.items;
          } else if (task.kind === "classroom") {
            const result = await scoped(credentials, { scope: "call_link", time_zone: "America/Sao_Paulo", occurrence: task.occurrence });
            classroomComplete = result.complete && Boolean(result.call_url);
            if (result.call_url) {
              const row = task.occurrence.kind === "lesson" ? current.lessons.find(item => item.id === task.occurrence.id) : current.extras.find(item => item.id === task.occurrence.id);
              if (row) { row.call_url = result.call_url; row.call_occurrence_key = result.occurrence_key; }
            }
          } else if (task.kind === "recordings") {
            recordingAttemptsThisVisit.add(task.id);
            const result = await scoped(credentials, { scope: "recordings", time_zone: "America/Sao_Paulo", occurrence: task.occurrence });
            recordingComplete = result.complete && Boolean(result.recording_url);
            if (result.recording_url) {
              const row = task.occurrence.kind === "lesson" ? current.lessons.find(item => item.id === task.occurrence.id) : current.extras.find(item => item.id === task.occurrence.id);
              if (row) row.recording_url = result.recording_url;
            }
          } else if (task.kind === "extra_final_check") {
            const result = await scoped(credentials, { scope: "extra_final_check", time_zone: "America/Sao_Paulo", occurrence: task.occurrence });
            extraCheckComplete = result.complete && typeof result.final_completed === "boolean";
            const row = current.extras.find(item => item.id === task.occurrence.id);
            if (row && extraCheckComplete) {
              row.final_checked_at = new Date().toISOString();
              if (row.manual_status !== "DONE" && row.manual_status !== "ACCOUNTED") { row.completed = result.final_completed!; if (result.final_completed) row.manual_status = "DONE"; }
            }
          } else {
            await synchronize(credentials, "corrections", task.groupId, "attendance", undefined, true);
          }
        } catch (reason) {
          if (reason instanceof KodlandAutoSyncBusyError && owner()) {
            const cancelled = { ...attempted, attempts: attempted.attempts - 1, at: "", complete: false };
            await kodlandApi.saveAutomaticTask(task.id, cancelled);
            current.states[task.id] = cancelled;
          }
          throw reason;
        }
        if (!owner()) return;
        const complete = task.kind === "classroom" ? classroomComplete
          : task.kind === "recordings" ? recordingComplete
            : task.kind === "extra_final_check" ? extraCheckComplete
              : task.kind === "extras_discovery" ? true
                : task.kind === "attendance" && Boolean(task.lesson && attendanceConfirmed(task.lesson, task.students ?? [], await readKodlandLocal(() => kodlandApi.attendanceForGroup(task.groupId), crypto.randomUUID(), "Confirmação da presença")));
        if (!owner()) return;
        const result = { ...attempted, complete };
        await kodlandApi.saveAutomaticTask(task.id, result);
        if (!owner()) return;
        current.states[task.id] = result;
      },
      status: value => { if (owner()) {
        if (!pageFailed) setStatus(value);
        if (value.phase === "credentials" || value.phase === "empty") reportOperation("kodland_auto_sync", "warning", { trigger: "automatic", errorCode: value.phase === "credentials" ? "credentials_missing" : "groups_missing" }, 15 * 60000);
        if (value.phase === "error") reportOperation("kodland_auto_sync", "error", { trigger: "automatic", errorCode: classifyOperationError({ message: value.message }) });
      } },
    });
    const tick = async (refreshPage = false) => {
      if (Date.now() < readyAt || ticking || disposed || document.visibilityState !== "visible" || !navigator.onLine) return;
      const backoff = kodlandBackoff(uid);
      if (backoff.blocked) {
        // Repeated Kodland failures: wait instead of piling up requests. Manual Atualizar still works.
        if (owner() && backoff.warning) setStatus({ phase: "error", message: backoffMessage(backoff.until) });
        return;
      }
      ticking = true;
      const revision = pageRevision;
      const run = async () => {
        if (disposed) return;
        if (refreshPage && page && refreshedRevision !== revision) {
          if (!owner() || !kodlandAutoSyncAvailable(uid)) return;
          const preferences = await readKodlandLocal(() => tutorPreferencesApi.get(), crypto.randomUUID(), "Preferências da página", 15000);
          if (!owner()) return;
          if (!preferences.kodland_enabled) { refreshedRevision = revision; setStatus({ phase: "disabled" }); return; }
          const credentials = await readKodlandLocal(restoreKodlandCredentials, crypto.randomUUID(), "Acesso à Kodland", 15000);
          if (!owner()) return;
          if (!credentials) { refreshedRevision = revision; setStatus({ phase: "credentials", message: "Salve o acesso à Kodland em Configurações > Dados e backup para atualizar esta página." }); return; }
          const requestedPage = page;
          if (requestedPage === "agenda" && scheduleRefreshed) { refreshedRevision = revision; setStatus({ phase: "ready" }); return; }
          pageFailed = false;
          const firstPass = requestedPage === "attendance" ? !attendanceRefreshed : requestedPage === "activities" ? !activitiesRefreshed : true;
          if (requestedPage === "agenda" || firstPass) setStatus({ phase: "syncing", message: requestedPage === "agenda" ? "Atualizando a grade do Resumo…" : requestedPage === "attendance" ? "Atualizando presença…" : "Atualizando tarefas e ranking…" });
          let profileError: unknown;
          const repairProfiles = async () => {
            try {
              const students = await readKodlandLocal(() => kodlandApi.students(), crypto.randomUUID(), "Perfis dos alunos", 15000);
              if (!owner()) return;
              await refreshIncompleteProfiles(uid, students.items, ids => synchronize(credentials, "profiles", undefined, undefined, ids), owner);
            } catch (error) { profileError = error; }
          };
          if (requestedPage === "agenda") { await synchronize(credentials, "schedule", undefined, undefined, undefined, true); if (owner()) { scheduleRefreshed = true; markSessionDone("schedule"); } if (owner()) await repairProfiles(); }
          else {
            // Refresh the group next-lesson metadata without reimporting the timetable.
            if (requestedPage !== "attendance" && firstPass) await synchronize(credentials, "classroom");
            if (!owner() || pageRevision !== revision) return;
            // Contacts have their own explicit action in Turmas; they must not
            // delay the requested attendance/activity refresh for large rosters.
            if (!owner() || pageRevision !== revision) return;
            // Only groups whose data can have changed (agenda-aware TTL) are requested, a few per round.
            const [groups, lessons] = await readKodlandLocal(() => Promise.all([kodlandApi.groups(), kodlandApi.lessons()]), crypto.randomUUID(), "Turmas da página", 15000);
            if (!owner() || pageRevision !== revision) return;
            const domain = requestedPage;
            const activeIds = groups.items.filter(item => !item.archived).map(item => item.external_id);
            const stampFor = (id: string) => refreshStamp(uid, `page:corrections:${id}:${domain}`);
            const forcedSnapshot = domain === "activities" ? new Map([...correctionGroups].filter(([id]) => activeIds.includes(id))) : new Map<string, number>();
            const now = Date.now();
            const due = activeIds.filter(id => groupRequestDue({ domain, groupId: id, lessons: lessons.items, lastSyncedAt: stampFor(id), now }).due);
            const { round, deferred } = planRequestRound({ due, forced: [...forcedSnapshot.keys()], priority: priorityGroup, stamp: stampFor });
            meterKodlandAvoided("skipped", activeIds.length - round.length - deferred.length);
            let completed = 0;
            for (const groupId of round) {
              if (!owner() || pageRevision !== revision) return;
              if (!kodlandAutoSyncAvailable(uid)) throw new KodlandAutoSyncBusyError("A atualização aguarda a sincronização em andamento.");
              setStatus({ phase: "syncing", message: `Atualizando ${domain === "attendance" ? "presença" : "atividades"}: turma ${completed + 1} de ${round.length}${deferred.length ? ` (mais ${deferred.length} na fila)` : ""}…` });
              await synchronize(credentials, "corrections", groupId, domain, undefined, true);
              if (forcedSnapshot.has(groupId) && correctionGroups.get(groupId) === forcedSnapshot.get(groupId)) correctionGroups.delete(groupId);
              completed++;
            }
            clearTimeout(continuationTimer);
            if (deferred.length) continuationTimer = setTimeout(() => { if (!disposed && page === domain) { pageRevision++; runPage(); } }, ROUND_PAUSE_MS);
          }
          if (!owner()) return;
          refreshedRevision = revision;
          if (requestedPage === "attendance") { attendanceRefreshed = true; markSessionDone("attendance"); }
          if (requestedPage === "activities") { activitiesRefreshed = true; markSessionDone("activities"); }
          cache = null;
          if (profileError) throw new Error("A página foi atualizada, mas alguns contatos ou saldos de aulas continuam pendentes.");
          setStatus({ phase: "ready", updatedAt: new Date().toISOString() });
          return;
        }
        await controller.tick({ active: document.visibilityState === "visible", online: navigator.onLine, following: false, refreshActivities: false });
      };
      try {
        if (navigator.locks) await navigator.locks.request(`nexusclass:kodland-auto:${uid}`, { ifAvailable: true }, lock => lock ? run() : Promise.resolve());
        else await run();
      } catch (reason) {
        if (owner()) {
          // A new page/focus/online request retries failures; no timed page polling.
          pageFailed = !(reason instanceof KodlandAutoSyncBusyError);
          if (!(reason instanceof KodlandAutoSyncBusyError)) refreshedRevision = revision;
          setStatus({ phase: reason instanceof KodlandAutoSyncBusyError ? "paused" : "error", message: `${reason instanceof Error ? reason.message : "Não foi possível atualizar esta página."} Os dados anteriores foram preservados.` });
        }
      } finally {
        ticking = false;
        // A navigation during a request must be serviced after it completes.
        if (!disposed && (pageRevision !== revision || pageCompletionPending && refreshedRevision !== pageRevision)) {
          pageCompletionPending = false;
          void tick(true);
        }
      }
    };
    const prioritizeGroup = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (typeof id !== "string") return;
      priorityGroup = id;
      // Opening a group checks it first; the freshness policy decides whether a request is needed.
      if (page === "activities" || page === "attendance") { pageRevision++; runPage(); }
    };
    const correctionOpened = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (typeof id === "string" && id) correctionGroups.set(id, (correctionGroups.get(id) ?? 0) + 1);
    };
    const attendanceTimers = new Set<ReturnType<typeof setTimeout>>();
    const justificationOpened = (event: Event) => {
      const groupId = (event as CustomEvent<string>).detail;
      if (typeof groupId !== "string" || !groupId) return;
      for (const delay of [5 * 60000, 15 * 60000]) {
        const timer = setTimeout(() => {
          attendanceTimers.delete(timer);
          void (async () => {
            if (!owner() || !navigator.onLine || !kodlandAutoSyncAvailable(uid)) return;
            const credentials = await restoreKodlandCredentials();
            if (credentials && owner()) await synchronize(credentials, "corrections", groupId, "attendance", undefined, true);
          })().catch(() => { if (owner()) setStatus({ phase: "error", message: "Não foi possível verificar a justificativa. Use Atualizar presença para tentar novamente." }); });
        }, delay);
        attendanceTimers.add(timer);
      }
    };
    window.addEventListener("nexusclass:attendance-justification-open", justificationOpened);
    window.addEventListener("nexusclass:activity-correction-open", correctionOpened);
    window.addEventListener("nexusclass:activity-group-open", prioritizeGroup);
    const pageChanged = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (next !== "activities" && next !== "attendance") return;
      page = next; pageRevision++; cache = null;
      void tick(true);
    };
    const routeChanged = (event: Event) => {
      const nextPath = (event as CustomEvent<string>).detail;
      if (typeof nextPath === "string" && nextPath !== previousPathname) {
        currentPathname = nextPath;
        page = nextPath === "/dashboard" ? "agenda" : null;
        pageRevision++;
        if (nextPath === "/dashboard") { agendaEntryPending = true; recordingAttemptsThisVisit.clear(); cache = null; readyAt = Math.min(readyAt, Date.now()); }
        if (previousPathname === "/dashboard" && nextPath !== "/dashboard") { agendaEntryPending = false; recordingAttemptsThisVisit.clear(); }
        previousPathname = nextPath;
      }
      readyAt = Math.min(readyAt, Date.now());
      if (["/classes", "/corrections"].includes(currentPathname)) window.dispatchEvent(new Event("nexusclass:kodland-page-request"));
      void tick(true).catch(() => undefined);
    };
    const unsubscribePreferences = subscribeTutorPreferencesChanged(uid, change => {
      if (!accountOwner()) return;
      preferencesRevision++;
      enabledOverride = change.kodland_enabled;
      setAutomaticPayrollEnabled(uid, change.kodland_enabled);
      cache = null;
      disabledUntil = change.kodland_enabled ? 0 : Number.POSITIVE_INFINITY;
      if (!change.kodland_enabled) setStatus({ phase: "disabled" });
    });
    const invalidate = (event: StorageEvent) => { if (event.key === `nexusclass:kodland-change:${uid}`) { cache = null; disabledUntil = 0; } };
    window.addEventListener("storage", invalidate);
    window.addEventListener("nexusclass:kodland-route", routeChanged);
    window.addEventListener("nexusclass:kodland-page", pageChanged);
    const run = () => { void tick().catch(() => undefined); };
    const runPage = () => { void tick(true).catch(() => undefined); };
    let completionTimer: ReturnType<typeof setTimeout> | undefined;
    const requestCompleted = () => {
      if (!page || refreshedRevision === pageRevision) return;
      if (ticking) { pageCompletionPending = true; return; }
      clearTimeout(completionTimer);
      completionTimer = setTimeout(runPage, 0);
    };
    window.addEventListener("nexusclass:kodland-synced", requestCompleted);
    const resume = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const now = Date.now();
      // Returning from a Kodland correction tab must re-check that group right away.
      if (now - lastResume < RESUME_THROTTLE_MS && !correctionGroups.size) return;
      lastResume = now;
      pageRevision++; cache = null; runPage();
    };
    const first = window.setTimeout(runPage, 0);
    const interval = window.setInterval(run, 30000);
    window.addEventListener("focus", resume); window.addEventListener("online", resume); document.addEventListener("visibilitychange", resume);
    return () => { disposed = true; clearTimeout(continuationTimer); attendanceTimers.forEach(clearTimeout); window.removeEventListener("nexusclass:attendance-justification-open", justificationOpened); window.removeEventListener("nexusclass:activity-correction-open", correctionOpened); window.removeEventListener("nexusclass:activity-group-open", prioritizeGroup); unsubscribe(); unsubscribePreferences(); window.removeEventListener("storage", invalidate); window.removeEventListener("nexusclass:kodland-route", routeChanged); window.removeEventListener("nexusclass:kodland-page", pageChanged); window.removeEventListener("nexusclass:kodland-synced", requestCompleted); clearTimeout(completionTimer); clearTimeout(first); clearInterval(interval); window.removeEventListener("focus", resume); window.removeEventListener("online", resume); document.removeEventListener("visibilitychange", resume); };
    // Keep one scheduler per account; path changes arrive through the route event below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, demo]);
  useEffect(() => { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("nexusclass:kodland-route", { detail: pathname })); }, [pathname]);
  return status;
}
