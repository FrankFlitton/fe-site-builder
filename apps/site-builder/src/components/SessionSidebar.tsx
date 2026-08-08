import { Palette, Plus } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { useBrandStore } from "@/store/brandStore";
import { useSessionsStore } from "@/store/sessions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Labels/actions are always in the DOM (for a11y + so hover/focus-expand
 * doesn't need JS state) but collapse to zero width + opacity, not just
 * `truncate`, so a collapsed icon stays perfectly centered instead of
 * leaving a phantom gap for invisible text.
 */
const expandableLabel =
  "w-0 shrink truncate opacity-0 transition-[width,opacity,margin-left] duration-200 group-hover/nav:ml-2 group-hover/nav:w-auto group-hover/nav:opacity-100 group-focus-within/nav:ml-2 group-focus-within/nav:w-auto group-focus-within/nav:opacity-100";

export function SessionSidebar() {
  const sessions = useSessionsStore((state) => state.sessions);
  const activeSessionId = useSessionsStore((state) => state.activeSessionId);
  const createSession = useSessionsStore((state) => state.createSession);
  const setActiveSession = useSessionsStore((state) => state.setActiveSession);
  const deleteSession = useSessionsStore((state) => state.deleteSession);
  const logo = useBrandStore((state) => state.profile.logo);
  const navigate = useNavigate();

  const list = Object.values(sessions).sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <aside className="group/nav relative w-14 shrink-0">
      <div className="absolute inset-y-0 left-0 z-20 flex w-14 flex-col gap-2 overflow-hidden border-r border-border bg-background p-3 transition-[width] duration-200 ease-out group-hover/nav:w-56 group-hover/nav:shadow-xl group-focus-within/nav:w-56">
        <Button
          size="sm"
          className="shrink-0 justify-center group-hover/nav:justify-start group-focus-within/nav:justify-start"
          onClick={() => {
            createSession();
            navigate("/");
          }}
        >
          <Plus className="size-4 shrink-0" />
          <span className={expandableLabel}>New site</span>
        </Button>
        <div className="flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden">
          {list.map((session) => (
            <div key={session.id} className="flex items-center">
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
                className="w-0 shrink-0 overflow-hidden px-0 text-xs text-muted-foreground opacity-0 transition-[width,opacity,padding] duration-200 group-hover/nav:w-5 group-hover/nav:px-1.5 group-hover/nav:opacity-100 group-focus-within/nav:w-5 group-focus-within/nav:px-1.5 group-focus-within/nav:opacity-100 hover:text-destructive"
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <Button size="sm" variant="outline" asChild className="shrink-0 justify-center group-hover/nav:justify-start group-focus-within/nav:justify-start">
          <Link to="/brand">
            {logo ? (
              <img src={logo} alt="" className="size-4 shrink-0 rounded-sm object-contain" />
            ) : (
              <Palette className="size-4 shrink-0" />
            )}
            <span className={expandableLabel}>Brand identity</span>
          </Link>
        </Button>
      </div>
    </aside>
  );
}
