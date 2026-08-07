import { createSiteTheme, type ThemeFamilyId } from "@fe-site-builder/schema";
import { useSessionsStore } from "@/store/sessions";

const THEME_OPTIONS: { id: ThemeFamilyId; label: string }[] = [
  { id: "modern-service", label: "Modern & direct" },
  { id: "editorial-craft", label: "Editorial & warm" },
  { id: "playful-community", label: "Playful & bright" },
  { id: "quiet-luxury", label: "Quiet luxury" },
  { id: "trade-bold", label: "Trade & construction" },
  { id: "workshop-precision", label: "Auto & workshop" },
  { id: "retail-fresh", label: "Retail & boutique" },
  { id: "salon-glow", label: "Salon & beauty" },
];

interface ThemeSelectorProps {
  sessionId: string;
  themeId: ThemeFamilyId;
}

/** Site-level theme family picker — swaps the base theme while keeping every section's content untouched. */
export function ThemeSelector({ sessionId, themeId }: ThemeSelectorProps) {
  const updateSite = useSessionsStore((state) => state.updateSite);

  return (
    <select
      aria-label="Theme"
      value={themeId}
      onChange={(event) => {
        const family = event.target.value as ThemeFamilyId;
        updateSite(sessionId, (site) => ({ ...site, theme: createSiteTheme(family) }));
      }}
      className="rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground"
    >
      {THEME_OPTIONS.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
