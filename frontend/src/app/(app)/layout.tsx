"use client";

import type { ReactNode } from "react";
import { AuthGuard } from "@/components/auth-guard";
import { AuthUserProvider } from "@/components/auth-user-context";
import { Shell } from "@/components/shell";

/**
 * One Shell for every authenticated page. Navigating between pages keeps
 * AuthGuard, telemetry, notifications and the Kodland scheduler mounted, so
 * their caches survive instead of being rebuilt on each route change.
 */
export default function AuthenticatedLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      {(user) => (
        <Shell user={user}>
          <AuthUserProvider user={user}>{children}</AuthUserProvider>
        </Shell>
      )}
    </AuthGuard>
  );
}
