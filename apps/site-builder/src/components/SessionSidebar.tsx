import { IdCard, Plus } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { useBrandStore } from "@/store/brandStore";
import { useSessionsStore } from "@/store/sessions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { sitePath } from "@/routes/sitePath";

/**
 * `hidden` (not just `truncate`) so a collapsed label takes no layout
 * space at all — the icon is then the button's only flex child and
 * `justify-center` centers it exactly, instead of leaving a gap for
 * invisible text.
 */
const expandableLabel = "hidden truncate group-hover/nav:inline group-focus-within/nav:inline";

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
    <aside className="group/nav relative z-40 w-14 shrink-0">
      <div className="absolute inset-y-0 left-0 z-40 flex w-14 flex-col gap-2 overflow-hidden border-r border-border bg-background p-3 transition-[width] duration-200 ease-out group-hover/nav:w-56 group-hover/nav:shadow-xl group-focus-within/nav:w-56">
        <Link
          to="/"
          aria-label="Portico home"
          className="flex h-8 shrink-0 items-center justify-center gap-2 rounded-md px-0 transition-colors hover:bg-accent group-hover/nav:justify-start group-hover/nav:px-1 group-focus-within/nav:justify-start group-focus-within/nav:px-1"
        >
          <img
            src="/portico-logo.png"
            alt=""
            className="size-7 shrink-0 rounded-md object-contain"
          />
          <span className={expandableLabel}>portico</span>
        </Link>
        <Button
          size="sm"
          className="shrink-0 justify-center gap-2 group-hover/nav:justify-start group-focus-within/nav:justify-start"
          onClick={() => {
            navigate(sitePath(createSession()));
          }}
        >
          <Plus className="size-4 shrink-0" />
          <span className={expandableLabel}>New site</span>
        </Button>
        {/* `invisible` (not `hidden`) so this keeps reserving its flex-1
            space while collapsed — otherwise Brand identity below would
            jump up to sit right under New site until hovered. */}
        <div className="invisible flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden group-hover/nav:visible group-focus-within/nav:visible">
          {list.map((session) => (
            <div key={session.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setActiveSession(session.id);
                  navigate(sitePath(session.id));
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
        <Button size="sm" variant="outline" asChild className="shrink-0 justify-center gap-2 group-hover/nav:justify-start group-focus-within/nav:justify-start">
          <Link to="/brand">
            {logo ? (
              <img src={logo} alt="" className="size-4 shrink-0 rounded-sm object-contain" />
            ) : (
              <IdCard className="size-4 shrink-0" />
            )}
            <span className={expandableLabel}>Brand identity</span>
          </Link>
        </Button>
      </div>
    </aside>
  );
}
