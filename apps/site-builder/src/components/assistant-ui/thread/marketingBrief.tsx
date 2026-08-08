import {
  BadgePercentIcon,
  BellIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  CalendarIcon,
  MegaphoneIcon,
  RocketIcon,
  TicketIcon,
  UsersIcon,
} from "lucide-react";
import { unstable_useComposerInput } from "@assistant-ui/react";
import { useEffect, useMemo, useRef, type ComponentType, type FC } from "react";
import { Button } from "@/components/ui/button";
import { useBrandStore } from "@/store/brandStore";
import { useMarketingBriefStore, type CampaignBrief, type CampaignType } from "@/store/marketingBriefStore";
import { campaignInstruction, emptyBrief } from "@/chat/marketingBrief";

export const STARTERS: { type: CampaignType; icon: ComponentType<{ className?: string }> }[] = [
  { type: "Promotion", icon: MegaphoneIcon },
  { type: "Seasonal campaign", icon: CalendarDaysIcon },
  { type: "Special offer", icon: BadgePercentIcon },
  { type: "Event", icon: CalendarIcon },
  { type: "Referral program", icon: UsersIcon },
  { type: "Brand story", icon: BookOpenIcon },
  { type: "Launch", icon: RocketIcon },
  { type: "Announcement", icon: BellIcon },
  { type: "Lead magnet", icon: TicketIcon },
];

export const MarketingStarters: FC = () => {
  const setBrief = useMarketingBriefStore((state) => state.setBrief);
  const onboarding = useBrandStore((state) => state.onboarding);
  return (
    <div className="aui-thread-welcome-root mb-6 flex flex-col items-center gap-4 px-4 text-center">
      <div>
        <h1 className="aui-thread-welcome-message-inner text-2xl font-semibold">What are you promoting?</h1>
        <p className="mt-1 text-sm text-muted-foreground">Start with a campaign brief, or describe any landing page below.</p>
      </div>
      {onboarding.lastSavedField && (
        <p role="status" className="rounded-md bg-primary/10 px-3 py-2 text-sm text-primary">Setup saved. You can edit these details anytime in Brand identity.</p>
      )}
      <div className="grid w-full grid-cols-3 gap-2">
        {STARTERS.map(({ type, icon: Icon }) => (
          <button
            key={type}
            type="button"
            onClick={() => setBrief(emptyBrief(type))}
            className="flex min-h-22 flex-col items-center justify-center gap-1.5 rounded-lg border border-border px-2 py-2 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            aria-label={`Start a ${type} campaign brief`}
          >
            <Icon className="size-4 text-primary" />
            <span>{type}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export const CampaignBriefInputSync: FC<{ brief: CampaignBrief | null }> = ({ brief }) => {
  const { setText } = unstable_useComposerInput();
  const instruction = useMemo(() => campaignInstruction(brief), [brief]);
  const previousBrief = useRef(brief);

  useEffect(() => {
    if (brief) setText(instruction);
    else if (previousBrief.current) setText("");
    previousBrief.current = brief;
  }, [brief, instruction, setText]);
  return null;
};

export const CampaignBriefEditor: FC<{
  brief: CampaignBrief | null;
  setBrief: (brief: CampaignBrief | null) => void;
}> = ({ brief, setBrief }) => {
  if (!brief) return null;
  const update = <K extends keyof CampaignBrief>(key: K, value: CampaignBrief[K]) => {
    setBrief({ ...brief, [key]: value });
  };
  return (
    <fieldset className="mb-2 grid grid-cols-2 gap-2 rounded-xl border border-border bg-background/70 p-2 text-left">
      <legend className="sr-only">Campaign brief</legend>
      <label className="col-span-2 text-xs font-medium text-muted-foreground">Campaign brief</label>
      <label className="text-xs text-muted-foreground">
        Campaign type
        <select aria-label="Campaign type" value={brief.type} onChange={(e) => e.target.value ? update("type", e.target.value as CampaignType) : setBrief(null)} className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground">
          <option value="">Clear campaign</option>
          {STARTERS.map(({ type }) => <option key={type} value={type}>{type}</option>)}
        </select>
      </label>
      <label className="text-xs text-muted-foreground">
        Goal
        <input aria-label="Campaign goal" value={brief.goal} onChange={(e) => update("goal", e.target.value)} className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground" placeholder="e.g. drive bookings" />
      </label>
      <label className="text-xs text-muted-foreground">
        Offer, event, or item
        <input aria-label="Campaign item" value={brief.item} onChange={(e) => update("item", e.target.value)} className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground" placeholder="Optional" />
      </label>
      <label className="text-xs text-muted-foreground">
        Audience
        <input aria-label="Campaign audience" value={brief.audience} onChange={(e) => update("audience", e.target.value)} className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground" placeholder="Optional" />
      </label>
      <label className="text-xs text-muted-foreground">
        Timing or deadline
        <input aria-label="Campaign timing" value={brief.timing} onChange={(e) => update("timing", e.target.value)} className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground" placeholder="Optional" />
      </label>
      <div className="flex items-end justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={() => setBrief(null)}>Clear brief</Button>
      </div>
    </fieldset>
  );
};
