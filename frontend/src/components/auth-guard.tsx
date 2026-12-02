"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { User } from "@/lib/api";
import { subscribeToAuth } from "@/lib/firebase-auth";

export function AuthGuard({ children }: { children: (user: User) => ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // The subscription must outlive route changes: resubscribing per pathname forced a token refresh on every navigation.
  const currentPath = useRef(pathname);
  useEffect(() => { currentPath.current = pathname; }, [pathname]);
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    const redirect = () => router.replace(`/login?next=${encodeURIComponent(currentPath.current)}`);
    try {
      const unsubscribe = subscribeToAuth((currentUser) => {
        queueMicrotask(() => {
          if (!active) return;
          setUser(currentUser);
          if (!currentUser) redirect();
          setChecking(false);
        });
      });
      return () => { active = false; unsubscribe(); };
    } catch {
      queueMicrotask(() => {
        if (!active) return;
        setChecking(false);
        redirect();
      });
      return () => { active = false; };
    }
  }, [router]);

  if (checking || user === null) return <main className="auth-page"><p className="muted">Verificando sua sessão…</p></main>;
  return <div key={user.id} style={{ display: "contents" }}>{children(user)}</div>;
}
