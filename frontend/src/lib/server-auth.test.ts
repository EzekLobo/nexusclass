import { beforeEach, describe, expect, it, vi } from "vitest";
const verifyIdToken = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase-admin", () => ({ getAdminAuth: () => ({ verifyIdToken }) }));
import { authenticatedUid, authenticatedUser } from "./server-auth";
beforeEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("autenticação do servidor", () => {
  it("verifica a revogação de tokens e o bloqueio da conta", async () => {
    verifyIdToken.mockResolvedValue({ uid: "teacher" });
    await authenticatedUser(new Request("http://localhost", { headers: { authorization: "Bearer token" } }));
    expect(verifyIdToken).toHaveBeenCalledWith("token", true);
  });
  it("recusa tokens revogados", async () => {
    verifyIdToken.mockRejectedValue(new Error("auth/id-token-revoked"));
    await expect(authenticatedUser(new Request("http://localhost", { headers: { authorization: "Bearer token" } }))).rejects.toMatchObject({ status: 401 });
  });
  describe("sem credenciais do Admin no servidor", () => {
    const request = () => new Request("http://localhost", { headers: { authorization: "Bearer token" } });
    beforeEach(() => { verifyIdToken.mockRejectedValue(new Error("Failed to determine service account")); vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "public-key"); });
    it("confirma o token pelo Firebase Auth", async () => {
      const lookup = vi.fn(async () => Response.json({ users: [{ localId: "teacher" }] }));
      vi.stubGlobal("fetch", lookup);
      await expect(authenticatedUid(request())).resolves.toBe("teacher");
      expect(lookup).toHaveBeenCalledWith(expect.stringContaining("accounts:lookup?key=public-key"), expect.objectContaining({ body: JSON.stringify({ idToken: "token" }) }));
    });
    it("recusa token inválido ou conta desativada", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { message: "INVALID_ID_TOKEN" } }, { status: 400 })));
      await expect(authenticatedUid(request())).rejects.toMatchObject({ status: 401 });
      vi.stubGlobal("fetch", vi.fn(async () => Response.json({ users: [{ localId: "teacher", disabled: true }] })));
      await expect(authenticatedUid(request())).rejects.toMatchObject({ status: 401 });
    });
    it("não aceita token revogado quando o Admin está disponível", async () => {
      verifyIdToken.mockRejectedValue(new Error("auth/id-token-revoked"));
      const lookup = vi.fn();
      vi.stubGlobal("fetch", lookup);
      await expect(authenticatedUid(request())).rejects.toMatchObject({ status: 401 });
      expect(lookup).not.toHaveBeenCalled();
    });
  });
});
