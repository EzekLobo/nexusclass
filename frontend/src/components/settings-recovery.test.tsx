import { renderToStaticMarkup } from "react-dom/server";
import type { AnchorHTMLAttributes } from "react";
import { expect, it, vi } from "vitest";
vi.mock("next/link", () => ({ default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} /> }));
import { SettingsContent, resolveSettingsSection } from "./settings-page";
it("mantém a sincronização acessível sem esperar as configurações do Firebase", () => {
 const markup = renderToStaticMarkup(<SettingsContent accountAccess initialSection="data" />);
 expect(markup).toContain("Sincronização Kodland");
 expect(markup).toContain("Sincronizar tudo");
 expect(markup).not.toContain("Carregando configurações");
});

it("mostra acesso à administração somente quando autorizado e mesmo sem preferências carregadas",()=>{
 const owner=renderToStaticMarkup(<SettingsContent accountAccess administrator initialSection="data" />);
 const regular=renderToStaticMarkup(<SettingsContent accountAccess initialSection="data" />);
 expect(owner).toContain('href="/admin"');expect(regular).not.toContain('href="/admin"');
});

it("agrupa as configurações em quatro seções e leva links antigos ao grupo novo", () => {
 const markup = renderToStaticMarkup(<SettingsContent accountAccess initialSection="data" />);
 for (const label of ["Conta", "Aulas e agenda", "Comunicação", "Integrações e dados"]) expect(markup).toContain(`<span class="settings-tab-label">${label}</span>`);
 expect(markup.match(/role="tab"/g)).toHaveLength(4);
 expect(markup).toContain("Integração ativa");
 expect(markup).toContain('id="settings-card-slack"');
 expect(renderToStaticMarkup(<SettingsContent />).match(/role="tab"/g)).toHaveLength(3);
 expect(resolveSettingsSection("#data")).toEqual({ section: "integrations" });
 expect(resolveSettingsSection("notifications")).toEqual({ section: "communication", card: "notifications" });
 expect(resolveSettingsSection("message")).toEqual({ section: "communication", card: "messages" });
 expect(resolveSettingsSection("availability")).toEqual({ section: "lessons", card: "availability" });
 expect(resolveSettingsSection("slack")).toEqual({ section: "integrations", card: "slack" });
 expect(resolveSettingsSection("settings")).toBeNull();
});
