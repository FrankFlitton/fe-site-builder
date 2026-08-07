/** A deliberately curated, broadly useful subset of Lucide's icon catalog. */
export const LUCIDE_ICON_NAMES = [
  "Accessibility", "Airplay", "ArrowRight", "Award", "BadgeCheck", "BookOpen",
  "BriefcaseBusiness", "CalendarDays", "Camera", "ChartNoAxesColumnIncreasing",
  "CircleCheck", "Clock3", "Coffee", "Compass", "CreditCard", "Flower2",
  "Gift", "Globe2", "Heart", "House", "Leaf", "Lightbulb", "MapPin",
  "MessageCircle", "Package", "Rocket", "ShieldCheck", "ShoppingBag", "Sparkles",
  "Star", "Users", "WandSparkles", "Zap",
] as const;

export type LucideIconName = (typeof LUCIDE_ICON_NAMES)[number];

export function isLucideIconName(value: unknown): value is LucideIconName {
  return typeof value === "string" && (LUCIDE_ICON_NAMES as readonly string[]).includes(value);
}
