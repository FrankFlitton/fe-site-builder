import { useSessionsStore } from "@/store/sessions";
import { RuntimeProvider } from "@/chat/RuntimeProvider";
import { Thread } from "@/components/assistant-ui/thread";
import { SiteRenderer } from "@/preview/SiteRenderer";

export function Builder() {
  const activeSession = useSessionsStore((state) =>
    state.activeSessionId ? state.sessions[state.activeSessionId] : undefined,
  );

  if (!activeSession) return null;

  return (
    <div className="flex min-h-0 flex-1">
      <RuntimeProvider>
        <div className="flex h-full min-h-0 w-96 shrink-0 flex-col border-r border-border">
          <Thread />
        </div>
      </RuntimeProvider>
      <div className="min-w-0 flex-1 overflow-auto bg-muted/30 p-4">
        <SiteRenderer site={activeSession.site} />
      </div>
    </div>
  );
}
