import { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type User as FirebaseUser } from "firebase/auth";
import type { User } from "@/lib/api";
import { getFirebaseAuth } from "@/lib/firebase";
import { isEmailLogin } from "@/lib/login-username";

export function mapFirebaseUser(user: FirebaseUser): User {
  return {
    id: user.uid,
    name: user.displayName || user.email?.split("@")[0] || "Professor",
    email: user.email || "",
  };
}

export async function loginWithFirebase(login: string, password: string): Promise<User> {
  const normalized = login.trim().toLowerCase();
  let email = normalized;
  if (!isEmailLogin(normalized)) {
    const response = await fetch("/api/auth/username", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: normalized }),
    });
    const payload = await response.json() as { email?: string };
    if (!response.ok || !payload.email) throw new Error("invalid-login");
    email = payload.email;
  }
  const credential = await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
  return mapFirebaseUser(credential.user);
}

export function resetFirebasePassword(email: string): Promise<void> {
  return sendPasswordResetEmail(getFirebaseAuth(), email.trim());
}

export async function reauthenticateWithFirebase(password: string): Promise<void> {
  const user = getFirebaseAuth().currentUser;
  if (!user?.email) throw new Error("Sua sessão expirou. Entre novamente para continuar.");
  await signInWithEmailAndPassword(getFirebaseAuth(), user.email, password);
}

/** Account changes only; no token refresh. Use for components that must reset state when the user switches. */
export function subscribeToAuthUser(callback: (user: User | null) => void): () => void {
  // Without a configured Firebase app there is no account to switch, so these
  // listeners have nothing to watch and must not crash the page that hosts them.
  let auth: ReturnType<typeof getFirebaseAuth>;
  try { auth = getFirebaseAuth(); } catch { return () => undefined; }
  return onAuthStateChanged(auth, (user) => callback(user ? mapFirebaseUser(user) : null));
}

/** Current account id, or null when signed out or when Firebase is not configured. */
export function currentAuthUid(): string | null {
  try { return getFirebaseAuth().currentUser?.uid ?? null; } catch { return null; }
}

/** Minimum spacing between forced token refreshes used to detect revoked or disabled accounts. */
const accessCheckIntervalMs = 5 * 60_000;

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  const auth = getFirebaseAuth();
  let checking = false;
  let stopped = false;
  let verifiedAt = 0;
  const checkAccess = async (force: boolean) => {
    const user = auth.currentUser;
    if (!user || checking || document.visibilityState === "hidden") return;
    if (!force && Date.now() - verifiedAt < accessCheckIntervalMs) return;
    checking = true;
    try {
      // A forced refresh is the only call that surfaces revocation; the SDK renews normal tokens on its own.
      await user.getIdToken(true);
      verifiedAt = Date.now();
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
      if (!stopped && auth.currentUser === user && ["auth/user-disabled", "auth/user-token-expired", "auth/invalid-user-token"].includes(code)) {
        await signOut(auth);
      }
    } finally {
      checking = false;
    }
  };
  const verifyAccess = () => { void checkAccess(false).catch(() => undefined); };
  const unsubscribe = onAuthStateChanged(auth, (user) => {
    callback(user ? mapFirebaseUser(user) : null);
    if (user) void checkAccess(true).catch(() => undefined);
  });
  window.addEventListener("focus", verifyAccess);
  document.addEventListener("visibilitychange", verifyAccess);
  return () => {
    stopped = true;
    unsubscribe();
    window.removeEventListener("focus", verifyAccess);
    document.removeEventListener("visibilitychange", verifyAccess);
  };
}

export function logoutFromFirebase(): Promise<void> {
  return signOut(getFirebaseAuth());
}
