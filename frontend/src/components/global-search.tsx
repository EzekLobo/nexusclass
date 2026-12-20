"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { BookOpen, LayoutGrid, MessageCircle, Search, UserRound } from "lucide-react";
import { Modal } from "@/components/modal";
import { kodlandApi, manualTeachingApi, tutorPreferencesApi } from "@/lib/api";
import { buildSearchIndex, requestSearchFocus, searchItems, type SearchItem } from "@/lib/global-search";

const kindLabel = { page: "Página", class: "Turma", student: "Aluno" } as const;
const KindIcon = ({ kind }: { kind: SearchItem["kind"] }) =>
  kind === "student" ? <UserRound size={16} aria-hidden="true" /> : kind === "class" ? <BookOpen size={16} aria-hidden="true" /> : <LayoutGrid size={16} aria-hidden="true" />;

async function loadIndex(): Promise<SearchItem[]> {
  const preferences = await tutorPreferencesApi.get().catch(() => ({ kodland_enabled: false }));
  const empty = Promise.resolve({ items: [] });
  const [groups, students, manualClasses, manualStudents] = await Promise.allSettled([
    preferences.kodland_enabled ? kodlandApi.groups() : empty,
    preferences.kodland_enabled ? kodlandApi.students() : empty,
    manualTeachingApi.classes(),
    manualTeachingApi.students(),
  ]);
  return buildSearchIndex({
    groups: groups.status === "fulfilled" ? groups.value.items : [],
    students: students.status === "fulfilled" ? students.value.items : [],
    manualClasses: manualClasses.status === "fulfilled" ? manualClasses.value : [],
    manualStudents: manualStudents.status === "fulfilled" ? manualStudents.value : [],
  });
}

/** Ctrl+K (or ⌘K) finds a student, class or page from anywhere, using data already saved in the app. */
export function GlobalSearch() {
  const router = useRouter();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<SearchItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const openSearch = useCallback(() => {
    setOpen(true); setQuery(""); setActive(0);
    // Read on every open: the api layer caches and dedupes, so this is cheap and never stale for long.
    setLoading(true);
    void loadIndex().then(setIndex).catch(() => undefined).finally(() => setLoading(false));
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); openSearch(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSearch]);

  const results = useMemo(() => searchItems(index ?? [], query), [index, query]);
  const choose = (item: SearchItem) => {
    setOpen(false);
    if (item.focus) requestSearchFocus(item.focus);
    router.push(item.href);
  };
  const onInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") { event.preventDefault(); setActive((value) => Math.min(value + 1, results.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((value) => Math.max(value - 1, 0)); }
    else if (event.key === "Enter" && results[active]) { event.preventDefault(); choose(results[active]); }
  };
  const optionId = (item: SearchItem) => `${listId}-${item.id}`;

  return (
    <>
      <button className="button button-ghost header-search-button" type="button" aria-label="Buscar aluno, turma ou página (Ctrl+K)" title="Buscar (Ctrl+K)" aria-keyshortcuts="Control+K Meta+K" onClick={openSearch}>
        <Search size={18} aria-hidden="true" /><span>Buscar</span><kbd aria-hidden="true">Ctrl K</kbd>
      </button>
      <Modal open={open} title="Buscar" onClose={() => setOpen(false)} className="global-search-modal">
        <input
          ref={inputRef}
          className="input global-search-input"
          type="search"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-activedescendant={results[active] ? optionId(results[active]) : undefined}
          aria-label="Buscar aluno, turma ou página"
          placeholder="Nome do aluno, turma ou página"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={onInputKey}
          autoComplete="off"
        />
        {loading && !index && <p className="muted" role="status">Carregando alunos e turmas…</p>}
        {index && query.trim() && results.length === 0 && <p className="muted" role="status">Nada encontrado para “{query.trim()}”.</p>}
        <ul id={listId} role="listbox" aria-label="Resultados" className="global-search-results">
          {results.map((item, position) => (
            <li key={item.id} id={optionId(item)} role="option" aria-selected={position === active} className={`global-search-result${position === active ? " is-active" : ""}`} onMouseEnter={() => setActive(position)}>
              <button type="button" className="global-search-main" onClick={() => choose(item)} tabIndex={-1}>
                <span className="global-search-icon"><KindIcon kind={item.kind} /></span>
                <span className="global-search-text"><strong>{item.title}</strong><small>{kindLabel[item.kind]} · {item.subtitle}</small></span>
              </button>
              {item.whatsapp && <a className="button button-ghost global-search-action" href={item.whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`Abrir WhatsApp de ${item.title}`} title="Abrir WhatsApp" tabIndex={-1}><MessageCircle size={18} aria-hidden="true" /></a>}
            </li>
          ))}
        </ul>
        <p className="muted global-search-hint">↑ ↓ para navegar · Enter para abrir · Esc para fechar</p>
      </Modal>
    </>
  );
}
