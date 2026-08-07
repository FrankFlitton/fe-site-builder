import { useEffect } from "react";
import { useSessionsStore } from "@/store/sessions";
import { SessionSidebar } from "@/components/SessionSidebar";
import { Builder } from "@/components/Builder";

function App() {
  const activeSessionId = useSessionsStore((state) => state.activeSessionId);
  const hasActiveSession = useSessionsStore((state) =>
    state.activeSessionId ? Boolean(state.sessions[state.activeSessionId]) : false,
  );
  useEffect(() => {
    const state = useSessionsStore.getState();
    if (!state.activeSessionId || !state.sessions[state.activeSessionId]) {
      state.createSession();
    }
    // Runs once on mount; reads live store state so React StrictMode's
    // double-invoke in dev doesn't create two sessions from a stale closure.
  }, []);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      <SessionSidebar />
      {activeSessionId && hasActiveSession ? <Builder /> : null}
    </div>
  );
}

export default App;
