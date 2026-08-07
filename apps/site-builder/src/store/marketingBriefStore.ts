import { create } from "zustand";

export type CampaignType =
  | "Promotion"
  | "Seasonal campaign"
  | "Special offer"
  | "Event"
  | "Referral program"
  | "Brand story"
  | "Launch"
  | "Announcement"
  | "Lead magnet";

export interface CampaignBrief {
  type: CampaignType;
  goal: string;
  item: string;
  audience: string;
  timing: string;
}

interface MarketingBriefState {
  brief: CampaignBrief | null;
  setBrief: (brief: CampaignBrief | null) => void;
  clearBrief: () => void;
}

/** Ephemeral composer state; it is intentionally not shared with site sessions. */
export const useMarketingBriefStore = create<MarketingBriefState>()((set) => ({
  brief: null,
  setBrief: (brief) => set({ brief }),
  clearBrief: () => set({ brief: null }),
}));
