"use client";

import type { UserSession } from "@/backend/auth/context";
import { createContext, useContext } from "react";

// The signed-in user from the server, so role-based UI renders the same in the
// server HTML as after hydration (no layout shift, no hydration mismatch).
const SessionUserContext = createContext<UserSession | null>(null);

export function SessionUserProvider({
  user,
  children,
}: {
  user: UserSession | null;
  children: React.ReactNode;
}) {
  return (
    <SessionUserContext.Provider value={user}>
      {children}
    </SessionUserContext.Provider>
  );
}

export function useSessionUser() {
  return useContext(SessionUserContext);
}
