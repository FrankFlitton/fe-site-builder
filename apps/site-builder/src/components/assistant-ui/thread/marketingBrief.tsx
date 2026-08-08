import {
  BadgePercentIcon,
  BellIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  CalendarIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  MegaphoneIcon,
  RocketIcon,
  TicketIcon,
  UsersIcon,
} from "lucide-react";
import { unstable_useComposerInput } from "@assistant-ui/react";
import { useEffect, useMemo, useRef, useState, type ComponentType, type FC } from "react";
import { Button } from "@/components/ui/button";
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

const TOP_PICKS = 4;

const StarterChip: FC<{ type: CampaignType; icon: ComponentType<{ className?: string }>; onClick: () => void }> = ({ type, icon: Icon, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
    aria-label={`Start a ${type} campaign brief`}
  >
    <Icon className="size-3.5 text-primary" />
    <span>{type}</span>
  </button>
);

export const MarketingStarters: FC = () => {
  const setBrief = useMarketingBriefStore((state) => state.setBrief);
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? STARTERS : STARTERS.slice(0, TOP_PICKS);

  return (
    <div className="aui-thread-welcome-root flex flex-col gap-2 px-2">
      <div>
        <p className="aui-thread-welcome-message-inner text-xs font-medium text-muted-foreground">What are you promoting?</p>
        <p className="text-xs text-muted-foreground/80">Start with a campaign brief, or describe any landing page below.</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {visible.map(({ type, icon }) => (
          <StarterChip key={type} type={type} icon={icon} onClick={() => setBrief(emptyBrief(type))} />
        ))}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto gap-1 rounded-full px-3 py-1.5 text-xs"
          onClick={() => setExpanded((current) => !current)}
          aria-expanded={expanded}
        >
          {expanded ? "Fewer" : "More"}
          {expanded ? <ChevronUpIcon className="size-3.5" /> : <ChevronDownIcon className="size-3.5" />}
        </Button>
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
