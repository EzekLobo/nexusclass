"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { User } from "@/lib/api";

const AuthUserContext = createContext<User | null>(null);

/** Supplied once by the authenticated layout so pages never remount the Shell. */
export function AuthUserProvider({ user, children }: { user: User; children: ReactNode }) {
  return <AuthUserContext.Provider value={user}>{children}</AuthUserContext.Provider>;
}

export function useAuthUser(): User {
  const user = useContext(AuthUserContext);
  if (!user) throw new Error("useAuthUser precisa estar dentro de AuthUserProvider.");
  return user;
}
