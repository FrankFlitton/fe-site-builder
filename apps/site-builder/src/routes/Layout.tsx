import { useEffect } from "react";
import { Outlet } from "react-router";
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

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-background text-foreground">
      <SessionSidebar />
      <Outlet />
    </div>
  );
}
