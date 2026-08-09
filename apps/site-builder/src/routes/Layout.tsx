import { useEffect } from "react";
import { Outlet } from "react-router";
import { apiClient } from "@/api/client";
import { useBrandStore } from "@/store/brandStore";
import { useSessionsStore } from "@/store/sessions";
import { SessionSidebar } from "@/components/SessionSidebar";

export function Layout() {
  useEffect(() => {
    const state = useSessionsStore.getState();
    if (!state.activeSessionId || !state.sessions[state.activeSessionId]) {
      state.createSession();
    }
    // Runs once on mount; reads live store state so React StrictMode's
    // double-invoke in dev doesn't create two sessions from a stale closure.
  }, []);

  useEffect(() => {
    // SQLite (via apps/api) is the canonical record of which chats exist;
    // pull in any this browser doesn't know about yet (e.g. seeded, or
    // created in a different browser) so they show up in the sidebar. A
    // separate, non-blocking effect: additive only, and never changes which
    // session is currently active — this must not race the synchronous
    // fallback-session creation above, and an unreachable API should just
    // leave local state as it was rather than block the app.
    void apiClient.listChats()
      .then((chats) => useSessionsStore.getState().hydrateFromServer(chats))
      .catch(() => { /* offline/unavailable API: fall back to local state only */ });
  }, []);

  useEffect(() => {
    // Same idea as chat hydration above, for the single canonical business
    // profile: adopt the server's copy when this browser has none of its
    // own, so a profile set up (or seeded) elsewhere shows up here too.
    void apiClient.getBusinessContext()
      .then((profile) => useBrandStore.getState().hydrateFromServer(profile))
      .catch(() => { /* offline/unavailable API: fall back to local state only */ });
  }, []);

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-background text-foreground">
      <SessionSidebar />
      <Outlet />
    </div>
  );
}
