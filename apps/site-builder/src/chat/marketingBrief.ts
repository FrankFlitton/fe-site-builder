import type { CampaignBrief, CampaignType } from "@/store/marketingBriefStore";

export function emptyBrief(type: CampaignType): CampaignBrief {
  return { type, goal: "", item: "", audience: "", timing: "" };
}

export function campaignInstruction(brief: CampaignBrief | null): string {
  if (!brief) return "";
  const article = /^[aeiou]/i.test(brief.type) ? "an" : "a";
  const details = [
    brief.goal && `The goal is to ${brief.goal}.`,
    brief.item && `Feature ${brief.item}.`,
    brief.audience && `Speak to ${brief.audience}.`,
    brief.timing && `Timing or deadline: ${brief.timing}.`,
  ].filter(Boolean);
  return `Create ${article} ${brief.type.toLowerCase()} landing page for our business.${details.length ? ` ${details.join(" ")}` : ""} Use the shared business profile for the copy and visual direction.`;
}
