import { Link, useNavigate } from "react-router";
import { useSessionsStore } from "@/store/sessions";
import { Button } from "@/components/ui/button";
import { ModelSelector } from "@/components/ModelSelector";
import { cn } from "@/lib/utils";

export function SessionSidebar() {
  const sessions = useSessionsStore((state) => state.sessions);
  const activeSessionId = useSessionsStore((state) => state.activeSessionId);
  const createSession = useSessionsStore((state) => state.createSession);
  const setActiveSession = useSessionsStore((state) => state.setActiveSession);
  const deleteSession = useSessionsStore((state) => state.deleteSession);
  const navigate = useNavigate();

  const list = Object.values(sessions).sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <aside className="flex w-56 shrink-0 flex-col gap-2 border-r border-border p-3">
      <Button
        size="sm"
        onClick={() => {
          createSession();
          navigate("/");
        }}
      >
        + New site
      </Button>
      <div className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {list.map((session) => (
          <div key={session.id} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setActiveSession(session.id);
                navigate("/");
              }}
              className={cn(
                "flex-1 truncate rounded-md px-2 py-1 text-left text-sm",
                session.id === activeSessionId
                  ? "bg-accent text-accent-foreground"
                  : "hover:bg-accent/50",
              )}
            >
              {session.title}
            </button>
            <button
              type="button"
              aria-label={`Delete ${session.title}`}
              onClick={() => deleteSession(session.id)}
              className="px-1.5 text-xs text-muted-foreground hover:text-destructive"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <Button size="sm" variant="outline" asChild>
        <Link to="/brand">Brand identity</Link>
      </Button>
      <ModelSelector />
    </aside>
  );
}
