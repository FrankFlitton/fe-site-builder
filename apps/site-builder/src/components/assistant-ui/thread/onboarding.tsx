import { ArrowUpRight, Sparkles } from "lucide-react";
import { Link } from "react-router";
import { type FC } from "react";
import { Button } from "@/components/ui/button";
import { useBrandStore } from "@/store/brandStore";
import { MarketingStarters } from "./marketingBrief";

/** The full discovery flow lives on its own route; this is only the new-site re-entry state. */
export const ThreadWelcome: FC = () => {
  const profile = useBrandStore((state) => state.profile);
  const onboarding = useBrandStore((state) => state.onboarding);
  const incomplete = onboarding.status !== "complete";

  return (
    <div className="aui-thread-welcome-root mb-5 flex flex-col gap-4 px-2 pt-2">
      <div className="text-foreground leading-relaxed">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Sparkles className="size-3.5" /> {incomplete ? "Business setup paused" : "Create from your brand"}</p>
        <p className="mt-1 text-sm font-semibold">{incomplete ? "Pick up your brief whenever you’re ready." : profile.name ? `A new site for ${profile.name}.` : "Your approved brand is ready."}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{incomplete ? "You can still describe a page here, or return to the guided setup." : "Start with a campaign, or tell the assistant what you want to make."}</p>
        <Button variant="ghost" size="sm" className="mt-1 -ml-2" asChild><Link to={incomplete ? "/onboarding" : "/brand"}>{incomplete ? "Resume setup" : "Open brand identity"} <ArrowUpRight className="size-3.5" /></Link></Button>
      </div>
      {!incomplete && <MarketingStarters />}
    </div>
  );
};
