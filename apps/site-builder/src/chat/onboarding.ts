import type { OnboardingField } from "@/llm/client";

export interface OnboardingStep {
  field: OnboardingField;
  label: string;
  question: string;
  placeholder: string;
}

export const ONBOARDING_STEPS: OnboardingStep[] = [
  { field: "name", label: "Business name", question: "What is your business called?", placeholder: "e.g. Fresh Roast Coffee Co." },
  { field: "industryVerticals", label: "Industry verticals", question: "Which industries or categories describe your business?", placeholder: "e.g. coffee, hospitality, local retail" },
  { field: "offerings", label: "Offerings", question: "What do you offer customers?", placeholder: "e.g. espresso, pastries, and coffee subscriptions" },
  { field: "audience", label: "Audience", question: "Who are you trying to reach?", placeholder: "e.g. neighbourhood regulars and remote workers" },
  { field: "desiredAction", label: "Desired action", question: "What would you like visitors to do?", placeholder: "e.g. visit the café or start a subscription" },
  { field: "differentiator", label: "Differentiator", question: "What makes your business meaningfully different?", placeholder: "e.g. direct-trade beans roasted in small batches" },
  { field: "voice", label: "Voice", question: "How should your business sound?", placeholder: "e.g. warm, expert, and quietly playful" },
  { field: "colorPreference", label: "Color preference", question: "Any colors or color mood you want to use?", placeholder: "e.g. deep forest green with warm cream" },
  { field: "styleSignals", label: "Visual style", question: "What visual styles, references, or signals fit your brand?", placeholder: "e.g. editorial, tactile, sunlit, minimal" },
];

export function isListOnboardingField(field: OnboardingField): boolean {
  return field === "industryVerticals" || field === "styleSignals";
}
