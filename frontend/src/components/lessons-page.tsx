"use client";
import styles from "./lessons-page.module.css";
import { kodlandReadPreference } from "@/lib/kodland-read-preference";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readWithDeadline } from "@/lib/read-deadline";
import { Archive, ArrowDown, ArrowUp, BookPlus, ChevronRight, Copy, Download, Pencil, Plus, Trash2, RefreshCw } from "lucide-react";
import { useAuthUser } from "@/components/auth-user-context";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { isHttpUrl } from "@/lib/manual-pedagogy";
import { Modal } from "@/components/modal";
import { Button, Input } from "@/components/ui";
import { kodlandApi, manualCoursesApi, tutorPreferencesApi, type KodlandGroup, type KodlandLesson } from "@/lib/api";
import { manualCourseLessons, type ManualCourse, type ManualCourseLesson, type ManualCourseModule } from "@/lib/manual-courses";
import type { ManualAdapters } from "@/lib/manual-adapters";
import { formatDate } from "@/lib/finance";
import { kodlandLessonLocation } from "@/lib/kodland-lessons";
import { LessonMaterialModal, type LessonMaterialDetails } from "@/components/lesson-material-modal";
import { groupKodlandLessonsByCourse, groupLessonsByModule } from "@/lib/kodland-course-groups";
import { kodlandCourseCatalogApi } from "@/lib/kodland-course-catalog-api";
import type { KodlandCatalogCourse } from "@/lib/kodland-course-catalog";
import { restoreKodlandCredentials } from "@/lib/browser-credentials";

const now = () => new Date().toISOString();
const newId = () => `manual-course-${crypto.randomUUID()}`;
const emptyLesson = (moduleNumber: number, lessonNumber: number): ManualCourseLesson => ({ id: newId(), title: `Aula ${moduleNumber}.${lessonNumber}`, activities: "", guide: "", slides: "", homework: "" });
const makeModules = (moduleCount: number, lessonsPerModule: number): ManualCourseModule[] => Array.from({ length: Math.max(1, moduleCount) }, (_, moduleIndex) => ({ id: newId(), title: `Módulo ${moduleIndex + 1}`, lessons: Array.from({ length: Math.max(1, lessonsPerModule) }, (_, lessonIndex) => emptyLesson(moduleIndex + 1, lessonIndex + 1)) }));
type ManualLessonSelection = { course: ManualCourse; module: ManualCourseModule; lesson: ManualCourseLesson; code: string };

const move = <T,>(items: T[], index: number, direction: -1 | 1) => {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
};

export function LessonsContent({ demoData, manualAdapter }: { demoData?: { groups: KodlandGroup[]; lessons: KodlandLesson[] }; onDemoAction?: () => void; manualAdapter?: ManualAdapters } = {}) {
  const coursesApi = manualAdapter?.courses ?? manualCoursesApi;
  const preferencesApi = manualAdapter?.preferences ?? tutorPreferencesApi;
  const [courseGroups, setCourseGroups] = useState<KodlandGroup[]>([]);
  const [courseLessons, setCourseLessons] = useState<KodlandLesson[]>([]);
  const [availableCourses, setAvailableCourses] = useState<KodlandCatalogCourse[]>([]);
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);
  const [manualCourses, setManualCourses] = useState<ManualCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [replacingStructure, setReplacingStructure] = useState(false);
  const [deletingCourse, setDeletingCourse] = useState<ManualCourse | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState("");
  const [courseName, setCourseName] = useState("");
  const [moduleCount, setModuleCount] = useState(1);
  const [lessonsPerModule, setLessonsPerModule] = useState(4);
  const [expandedModule, setExpandedModule] = useState("");
  const [expandedLesson, setExpandedLesson] = useState("");
  const [removingDraft, setRemovingDraft] = useState<{ moduleId: string; lessonId?: string } | null>(null);
  const [draftModules, setDraftModules] = useState<ManualCourseModule[]>([]);
  const [selectedMaterial, setSelectedMaterial] = useState<LessonMaterialDetails | null>(null);
  const [selectedManualLesson, setSelectedManualLesson] = useState<ManualLessonSelection | null>(null);
  const [saving, setSaving] = useState(false);
  const [kodlandEnabled, setKodlandEnabled] = useState(false);

  const loadGeneration = useRef(0);
  const load = useCallback(async () => {
    const run = ++loadGeneration.current;
    setLoading(true); setError("");
    try {
      const result = await readWithDeadline(async () => {
        const localOnly = !demoData && Boolean((await kodlandApi.browserState())?.active);
        const preferences = await kodlandReadPreference(() => preferencesApi.get(), localOnly);
        if (demoData || !preferences.kodland_enabled) return { enabled: preferences.kodland_enabled, groups: preferences.kodland_enabled ? demoData?.groups ?? [] : [], lessons: preferences.kodland_enabled ? demoData?.lessons ?? [] : [], courses: await coursesApi.list(), catalog: null };
        const [groups, lessons, courses, catalog] = await Promise.all([kodlandApi.groups(), kodlandApi.lessons(), localOnly ? Promise.resolve(null) : coursesApi.list(), kodlandCourseCatalogApi.get()]);
        return { enabled: true, groups: groups.items.filter(group => !group.archived), lessons: lessons.items, courses, catalog };
      }, "Cursos");
      if (run !== loadGeneration.current) return;
      setKodlandEnabled(result.enabled); setCourseGroups(result.groups); setCourseLessons(result.lessons);
      if (result.courses) setManualCourses(result.courses);
      if (result.catalog) setAvailableCourses(result.catalog);
    } catch (reason) { if (run === loadGeneration.current) setError(reason instanceof Error ? reason.message : "Não foi possível carregar os cursos."); }
    finally { if (run === loadGeneration.current) setLoading(false); }
  }, [coursesApi, demoData, preferencesApi]);
  useEffect(() => { const generation = loadGeneration; const timer = window.setTimeout(() => void load(), 0); return () => { generation.current++; window.clearTimeout(timer); }; }, [load]);
  const refreshCatalog = useCallback(async (force = false) => {
    if (demoData || !kodlandEnabled || loading) return;
    setRefreshingCatalog(true);
    try {
      const credentials = await restoreKodlandCredentials();
      if (!credentials) throw new Error("Salve o acesso à Kodland em Configurações > Dados e backup para consultar todos os cursos.");
      setAvailableCourses(await kodlandCourseCatalogApi.refresh(credentials.username.trim(), credentials.password, force));
      setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível atualizar o catálogo. Os cursos anteriores foram preservados."); }
    finally { setRefreshingCatalog(false); }
  }, [demoData, kodlandEnabled, loading]);
  useEffect(() => { const timer = window.setTimeout(() => void refreshCatalog(), 0); return () => window.clearTimeout(timer); }, [refreshCatalog]);
  const courseCatalog = useMemo(() => kodlandEnabled ? groupKodlandLessonsByCourse(courseGroups, courseLessons, availableCourses) : [], [courseGroups, courseLessons, availableCourses, kodlandEnabled]);
  const openBuilder = (course?: ManualCourse) => {
    setError(""); setEditingCourseId(course?.id ?? ""); setCourseName(course?.name ?? ""); setModuleCount(course?.modules.length ?? 1);
    setLessonsPerModule(course?.modules[0]?.lessons.length ?? 4); setDraftModules(course ? structuredClone(course.modules) : []); setExpandedModule(course?.modules[0]?.id ?? ""); setExpandedLesson(course?.modules[0]?.lessons[0]?.id ?? ""); setBuilderOpen(true);
  };
  const replaceStructure = () => {
    const modules = makeModules(moduleCount, lessonsPerModule);
    setDraftModules(modules); setExpandedModule(modules[0].id); setExpandedLesson(modules[0].lessons[0].id); setError("");
  };
  const generateStructure = () => {
    if (!Number.isInteger(moduleCount) || moduleCount < 1 || moduleCount > 30 || !Number.isInteger(lessonsPerModule) || lessonsPerModule < 1 || lessonsPerModule > 30) { setError("Use entre 1 e 30 módulos e aulas por módulo."); return; }
    if (draftModules.length) { setReplacingStructure(true); return; }
    replaceStructure();
  };
  const updateLesson = (moduleId: string, lessonId: string, lessonPatch: Partial<ManualCourseLesson>) => setDraftModules((modules) => modules.map((module) => module.id !== moduleId ? module : { ...module, lessons: module.lessons.map((lesson) => lesson.id === lessonId ? { ...lesson, ...lessonPatch } : lesson) }));
  const updateModule = (moduleId: string, modulePatch: Partial<ManualCourseModule>) => setDraftModules((modules) => modules.map((module) => module.id === moduleId ? { ...module, ...modulePatch } : module));
  const saveCourse = async () => {
    if (saving) return;
    if (!courseName.trim() || !draftModules.length) { setError("Informe o nome do curso e gere a estrutura."); return; }
    const invalidModule = draftModules.find((module) => !module.title.trim() || !module.lessons.length || module.lessons.some((lesson) => !lesson.title.trim()));
    if (invalidModule) {
      setExpandedModule(invalidModule.id); setExpandedLesson(invalidModule.lessons.find((lesson) => !lesson.title.trim())?.id ?? "");
      setError("Informe o nome do módulo e o título de todas as aulas."); return;
    }
    const invalidSlide = draftModules.flatMap((module) => module.lessons).find((lesson) => lesson.slides.trim() && !isHttpUrl(lesson.slides.trim()));
    if (invalidSlide) { setExpandedModule(draftModules.find((module) => module.lessons.some((lesson) => lesson.id === invalidSlide.id))!.id); setExpandedLesson(invalidSlide.id); setError(`Informe um link http(s) válido para os slides de “${invalidSlide.title}”.`); return; }
    setSaving(true); setError("");
    const previous = manualCourses.find((item) => item.id === editingCourseId);
    const course: ManualCourse = { id: previous?.id ?? newId(), name: courseName.trim(), modules: draftModules, archived: previous?.archived ?? false, created_at: previous?.created_at ?? now(), updated_at: now() };
    try { const saved = await coursesApi.save(course); setManualCourses((items) => [...items.filter((item) => item.id !== saved.id), saved]); setBuilderOpen(false); setNotice(previous ? "Curso atualizado." : "Curso criado."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar o curso."); }
    finally { setSaving(false); }
  };
  const duplicateCourse = async (course: ManualCourse) => {
    const copy: ManualCourse = { ...structuredClone(course), id: newId(), name: `${course.name} — cópia`, archived: false, modules: course.modules.map((module) => ({ ...module, id: newId(), lessons: module.lessons.map((lesson) => ({ ...lesson, id: newId() })) })), created_at: now(), updated_at: now() };
    try { const saved = await coursesApi.save(copy); setManualCourses((items) => [...items, saved]); setNotice("Curso duplicado."); } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível duplicar o curso."); }
  };
  const toggleArchived = async (course: ManualCourse) => {
    try { const saved = await coursesApi.save({ ...course, archived: !course.archived }); setManualCourses((items) => items.map((item) => item.id === saved.id ? saved : item)); setNotice(saved.archived ? "Curso arquivado." : "Curso reativado."); } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível atualizar o curso."); }
  };
  const deleteCourse = async (course: ManualCourse) => {
    try { await coursesApi.delete(course.id); setManualCourses((items) => items.filter((item) => item.id !== course.id)); setNotice("Curso excluído."); } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível excluir o curso."); throw reason; }
  };
  const openKodlandLesson = (source: string, lesson: KodlandLesson) => setSelectedMaterial({ ...lesson, classroom_tasks: lesson.classroom_tasks ?? [], location: kodlandLessonLocation(lesson), source, note_key: `kodland:${lesson.external_class_id}:${lesson.id}` });

  return <div className="management-grid page-fill-grid">
    {error && <div role="alert"><p className="form-error">{error}</p><Button type="button" className="button-ghost" onClick={() => void load()}>Tentar novamente</Button></div>}{notice && <p className="notice" role="status">{notice}</p>}
    <section className="panel lessons-catalog-panel page-fill-panel">
      <div className="section-heading"><div><h2>Cursos</h2></div>{!demoData && kodlandEnabled && <Button type="button" className="button-ghost sync-icon-button" aria-label="Atualizar cursos" title={refreshingCatalog ? "Atualizando cursos" : "Atualizar cursos"} aria-busy={refreshingCatalog} disabled={refreshingCatalog} onClick={() => void refreshCatalog(true)}><RefreshCw size={18} aria-hidden="true" className={refreshingCatalog ? "sync-icon-spinning" : undefined} /></Button>}<Button type="button" className="create-course-button" aria-label="Criar novo curso" title="Criar novo curso" onClick={() => openBuilder()}><BookPlus size={19} aria-hidden="true" /><span>Curso</span></Button></div>
      {loading ? <p className="muted">Carregando cursos…</p> : !courseCatalog.length && !manualCourses.length ? <p className="muted">Nenhum curso cadastrado. Crie o primeiro para organizar módulos, aulas e materiais.</p> : <div className="course-list" data-tour="lessons-courses">
        {manualCourses.map((course) => <details className={`course-card manual-course-card${course.archived ? " manual-course-archived" : ""}`} key={course.id}><summary><span><strong>{course.name}</strong><small>Curso próprio · {course.modules.length} módulo{course.modules.length === 1 ? "" : "s"}{course.archived ? " · Arquivado" : ""}</small></span><b>{manualCourseLessons(course).length} aulas</b></summary><div className="course-card-actions"><button className="button button-ghost button-small" type="button" onClick={() => openBuilder(course)}><Pencil size={15} aria-hidden="true" /> Editar curso</button><button className="button button-ghost button-small" type="button" onClick={() => void duplicateCourse(course)}><Copy size={15} /> Duplicar</button><button className="button button-ghost button-small" type="button" onClick={() => void toggleArchived(course)}><Archive size={15} /> {course.archived ? "Reativar" : "Arquivar"}</button><button className="button button-ghost button-small" type="button" onClick={() => { setError(""); setDeletingCourse(course); }}><Trash2 size={15} aria-hidden="true" /> Excluir curso</button></div><div className="course-lessons">{course.modules.map((module, moduleIndex) => <section className="course-module" key={module.id}><div className="course-module-heading"><h3>{module.title}</h3><span>{module.lessons.filter((lesson) => !lesson.archived).length} aulas</span></div><div className="course-module-lessons">{module.lessons.filter((lesson) => !lesson.archived).map((lesson, lessonIndex) => <button className="course-lesson course-lesson-action" type="button" key={lesson.id} onClick={() => setSelectedManualLesson({ course, module, lesson, code: `M${moduleIndex + 1}L${lessonIndex + 1}` })}><div><strong>{`M${moduleIndex + 1}L${lessonIndex + 1}`} · {lesson.title}</strong><span>{[lesson.activities && "Atividades", lesson.guide && "Roteiro", lesson.slides && "Slides", lesson.homework && "Lição de casa"].filter(Boolean).join(" · ") || "Sem materiais cadastrados"}</span></div><span className="course-lesson-hint">Ver detalhes</span></button>)}</div></section>)}</div></details>)}
        {courseCatalog.length > 0 && [
          { id: "linked-courses", title: "Com turmas vinculadas", courses: courseCatalog.filter(course => course.groups.length > 0) },
          { id: "unlinked-courses", title: "Sem turmas vinculadas", courses: courseCatalog.filter(course => course.groups.length === 0) },
        ].map(section => <section className={styles.catalogSection} key={section.id} aria-labelledby={section.id}>
          <h3 id={section.id} className={styles.sectionTitle}>{section.title} <span>({section.courses.length})</span></h3>
          {section.courses.length === 0 && <p className="muted">Nenhum curso nesta seção.</p>}
          {section.courses.map((course) => <details className="course-card" key={course.id}><summary><span className={styles.courseIdentity}><strong>{course.name}</strong><small>{course.id.startsWith("course-") ? `Kodland #${course.id.slice(7)} · ` : ""}{course.groups.length ? `${course.groups.length} turma${course.groups.length === 1 ? "" : "s"} vinculada${course.groups.length === 1 ? "" : "s"}` : "Disponível no catálogo do professor"}</small>{course.groups.length > 0 && <span className={styles.groupChips} aria-label="Turmas vinculadas">{course.groups.map(group => <span className={styles.groupChip} key={group.external_id}>{group.title || group.external_id}</span>)}</span>}</span><b className={styles.lessonCount}>{course.lessons.length} aulas</b></summary><div className="course-lessons">{course.lessons.length ? groupLessonsByModule(course.lessons).map((module) => <section className="course-module" key={module.id}><div className="course-module-heading"><h3>{module.label}</h3><span>{module.lessons.length} aulas</span></div><div className="course-module-lessons">{module.lessons.map((lesson) => <button className="course-lesson course-lesson-action" type="button" key={lesson.id} onClick={() => openKodlandLesson(course.name, lesson)}><div><strong>Aula {(module.number ? lesson.lesson_number : lesson.course_index ?? lesson.lesson_number) || "—"}: {lesson.title || lesson.theme || "Aula"}</strong><span>{lesson.external_class_id.startsWith("course:") ? "Aula do catálogo" : lesson.lesson_date ? formatDate(lesson.lesson_date) : "Data a confirmar"}</span></div><span className="course-lesson-hint">Ver materiais</span></button>)}</div></section>) : <p className="muted">Ainda não há aulas disponíveis neste curso.</p>}</div></details>)}
        </section>)}
      </div>}
    </section>



    <ConfirmDialog open={replacingStructure} title="Substituir estrutura" confirmLabel="Substituir estrutura" danger onClose={() => setReplacingStructure(false)} onConfirm={replaceStructure}><p>A estrutura e os materiais em edição serão substituídos. Esta ação não pode ser desfeita.</p></ConfirmDialog>
    <ConfirmDialog open={Boolean(deletingCourse)} title="Excluir curso" confirmLabel="Confirmar exclusão" danger onClose={() => setDeletingCourse(null)} onConfirm={() => deletingCourse ? deleteCourse(deletingCourse) : undefined}><p>Excluir o curso “{deletingCourse?.name}” e seus materiais? Esta ação não pode ser desfeita.</p></ConfirmDialog>
    <ConfirmDialog open={removingDraft !== null} title={removingDraft?.lessonId ? "Remover aula" : "Remover módulo"} confirmLabel="Remover" danger onClose={() => setRemovingDraft(null)} onConfirm={() => {
      if (!removingDraft) return;
      if (removingDraft.lessonId) setDraftModules((modules) => modules.map((module) => module.id === removingDraft.moduleId ? { ...module, lessons: module.lessons.filter((lesson) => lesson.id !== removingDraft.lessonId) } : module));
      else setDraftModules((modules) => modules.filter((module) => module.id !== removingDraft.moduleId));
    }}><p>{removingDraft?.lessonId ? "A aula e seus materiais serão removidos deste rascunho." : "O módulo e todas as suas aulas serão removidos deste rascunho."} O curso só será atualizado ao salvar.</p></ConfirmDialog>
    <Modal open={builderOpen} title={editingCourseId ? "Editar curso" : "Criar novo curso"} onClose={() => { if (!saving) setBuilderOpen(false); }} className="manual-course-builder-modal">
      <div className="manual-course-builder">
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="manual-course-builder-body" role="group" aria-label="Estrutura do curso" aria-disabled={saving} inert={saving}>
          <label className="field">Nome do curso<Input autoFocus value={courseName} onChange={(event) => setCourseName(event.target.value)} placeholder="Ex.: Introdução à programação" /></label>
          {!editingCourseId && <div className="manual-course-builder-grid">
            <label className="field">Quantidade de módulos<input className="input" type="number" min="1" max="30" value={moduleCount || ""} onChange={(event) => setModuleCount(Number(event.target.value))} /></label>
            <label className="field">Aulas por módulo<input className="input" type="number" min="1" max="30" value={lessonsPerModule || ""} onChange={(event) => setLessonsPerModule(Number(event.target.value))} /></label>
            <Button type="button" className="button-ghost" onClick={generateStructure}><Plus size={17} aria-hidden="true" />Gerar estrutura</Button>
          </div>}
          {draftModules.length > 0 ? <div className="manual-course-draft">
            <p className="manual-course-structure-summary">{draftModules.length} módulo(s) · {draftModules.reduce((total, module) => total + module.lessons.length, 0)} aula(s)<span>Abra uma aula para editar os materiais.</span></p>
            {draftModules.map((module, moduleIndex) => <details className="manual-course-module" key={module.id} open={expandedModule === module.id}>
              <summary onClick={(event) => { event.preventDefault(); setExpandedModule(expandedModule === module.id ? "" : module.id); }}><ChevronRight size={17} aria-hidden="true" /><strong>{module.title || `Módulo ${moduleIndex + 1}`}</strong><small>{module.lessons.length} aulas</small></summary>
              <div className="manual-course-module-body">
                <div className="manual-course-name-row"><label className="field">Nome do módulo<Input value={module.title} onChange={(event) => updateModule(module.id, { title: event.target.value })} /></label><div className="manual-course-icon-actions">
                  <button type="button" title="Subir módulo" aria-label="Subir módulo" disabled={moduleIndex === 0} onClick={() => setDraftModules((items) => move(items, moduleIndex, -1))}><ArrowUp size={17} /></button>
                  <button type="button" title="Descer módulo" aria-label="Descer módulo" disabled={moduleIndex === draftModules.length - 1} onClick={() => setDraftModules((items) => move(items, moduleIndex, 1))}><ArrowDown size={17} /></button>
                  <button type="button" title="Remover módulo" aria-label="Remover módulo" disabled={draftModules.length === 1} onClick={() => setRemovingDraft({ moduleId: module.id })}><Trash2 size={17} /></button>
                </div></div>
                {module.lessons.map((lesson, lessonIndex) => <details className="manual-course-lesson" key={lesson.id} open={expandedLesson === lesson.id}>
                  <summary onClick={(event) => { event.preventDefault(); setExpandedLesson(expandedLesson === lesson.id ? "" : lesson.id); }}><ChevronRight size={16} aria-hidden="true" /><small>{moduleIndex + 1}.{lessonIndex + 1}</small><strong>{lesson.title || "Aula sem título"}</strong></summary>
                  {expandedLesson === lesson.id && <div className="manual-course-lesson-body">
                    <div className="manual-course-name-row"><label className="field">Título<Input value={lesson.title} onChange={(event) => updateLesson(module.id, lesson.id, { title: event.target.value })} /></label><div className="manual-course-icon-actions">
                      <button type="button" title="Subir aula" aria-label="Subir aula" disabled={lessonIndex === 0} onClick={() => updateModule(module.id, { lessons: move(module.lessons, lessonIndex, -1) })}><ArrowUp size={17} /></button>
                      <button type="button" title="Descer aula" aria-label="Descer aula" disabled={lessonIndex === module.lessons.length - 1} onClick={() => updateModule(module.id, { lessons: move(module.lessons, lessonIndex, 1) })}><ArrowDown size={17} /></button>
                      <button type="button" title="Remover aula" aria-label="Remover aula" disabled={module.lessons.length === 1} onClick={() => setRemovingDraft({ moduleId: module.id, lessonId: lesson.id })}><Trash2 size={17} /></button>
                    </div></div>
                    <label className="field">Atividades<textarea aria-label="Atividades" className="input" rows={2} value={lesson.activities} onChange={(event) => updateLesson(module.id, lesson.id, { activities: event.target.value })} /></label>
                    <label className="field">Roteiro<textarea aria-label="Roteiro" className="input" rows={2} value={lesson.guide} onChange={(event) => updateLesson(module.id, lesson.id, { guide: event.target.value })} /></label>
                    <label className="field">Slides (link)<Input type="url" value={lesson.slides} onChange={(event) => updateLesson(module.id, lesson.id, { slides: event.target.value })} placeholder="https://…" /></label>
                    <label className="field">Lição de casa<textarea aria-label="Lição de casa" className="input" rows={2} value={lesson.homework} onChange={(event) => updateLesson(module.id, lesson.id, { homework: event.target.value })} /></label>
                  </div>}
                </details>)}
                <Button type="button" className="button-ghost button-small" onClick={() => { const lesson = emptyLesson(moduleIndex + 1, module.lessons.length + 1); updateModule(module.id, { lessons: [...module.lessons, lesson] }); setExpandedLesson(lesson.id); }}><Plus size={16} aria-hidden="true" />Adicionar aula</Button>
              </div>
            </details>)}
            <Button type="button" className="button-ghost button-small" onClick={() => { const newModule = { id: newId(), title: `Módulo ${draftModules.length + 1}`, lessons: [emptyLesson(draftModules.length + 1, 1)] }; setDraftModules((items) => [...items, newModule]); setExpandedModule(newModule.id); setExpandedLesson(newModule.lessons[0].id); }}><Plus size={16} aria-hidden="true" />Adicionar módulo</Button>
          </div> : <p className="muted manual-course-empty">Gere a estrutura e depois personalize os módulos e as aulas.</p>}
        </div>
        <div className="form-actions manual-course-builder-footer"><Button type="button" className="button-ghost" disabled={saving} onClick={() => setBuilderOpen(false)}>Cancelar</Button><Button type="button" disabled={saving || !courseName.trim() || !draftModules.length} onClick={() => void saveCourse()}>{saving ? "Salvando…" : "Salvar curso"}</Button></div>
      </div>
    </Modal>
    <Modal open={Boolean(selectedManualLesson)} title={selectedManualLesson ? `${selectedManualLesson.code} · ${selectedManualLesson.lesson.title}` : "Aula"} onClose={() => setSelectedManualLesson(null)}>{selectedManualLesson && <div className="manual-course-lesson-details"><p className="muted">{selectedManualLesson.course.name} · {selectedManualLesson.module.title}</p>{([ ["Atividades", selectedManualLesson.lesson.activities], ["Roteiro", selectedManualLesson.lesson.guide], ["Slides", selectedManualLesson.lesson.slides], ["Lição de casa", selectedManualLesson.lesson.homework] ] as Array<[string, string]>).map(([label, value]) => value && <section key={label}><h3>{label}</h3>{/^https?:\/\//.test(value) ? <a href={value} target="_blank" rel="noreferrer"><Download size={16} aria-hidden="true" /> Abrir ou baixar material</a> : <p>{value}</p>}</section>)}</div>}</Modal>
    <LessonMaterialModal demoMode={Boolean(demoData)} open={Boolean(selectedMaterial)} title={selectedMaterial ? `${selectedMaterial.source} · ${selectedMaterial.location}` : "Materiais da aula"} lesson={selectedMaterial} onClose={() => setSelectedMaterial(null)} onMaterialsLoaded={(updated) => { setCourseLessons(items => items.map(item => item.id === updated.id ? updated : item)); setAvailableCourses(courses => courses.map(course => ({ ...course, lessons: course.lessons.map(item => item.id === updated.id ? updated : item) }))); }} />
  </div>;
}

export default function LessonsPage() { const user = useAuthUser(); return <LessonsContent key={user.id} />; }
