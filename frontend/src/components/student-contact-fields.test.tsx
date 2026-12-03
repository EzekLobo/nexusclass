import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StudentContactFields } from "./student-contact-fields";

const student = {
  id: "kodland-student-42",
  external_id: "42",
  name: "Ana",
  phone: "",
  student_phone: "",
  status: "active",
  progress_summary: "0/0",
  external_class_id: "group",
  external_class_name: "Turma",
  local_note: "",
  hidden: false,
  created_at: "2026-12-03T00:00:00.000Z",
};

describe("StudentContactFields", () => {
  it("offers a targeted contact retry for a Kodland student", () => {
    const markup = renderToStaticMarkup(<StudentContactFields student={student} onSaved={vi.fn()} />);
    expect(markup).toContain("Atualizar contato");
    expect(markup).toContain('placeholder="Não carregado"');
  });

  it("does not offer an external retry in the demonstration", () => {
    const markup = renderToStaticMarkup(<StudentContactFields student={student} demo onSaved={vi.fn()} />);
    expect(markup).not.toContain("Atualizar contato");
  });
});
