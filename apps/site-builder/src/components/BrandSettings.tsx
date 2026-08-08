import type { ChangeEvent } from "react";
import { Link, useNavigate } from "react-router";
import {
  BRAND_VOICE_SUGGESTIONS,
  deriveBrandColors,
  type BrandNeutralHint,
} from "@fe-site-builder/schema";
import { useBrandStore } from "@/store/brandStore";
import { Button } from "@/components/ui/button";
import { resizeImageToDataUrl } from "@/lib/image";

const NEUTRAL_HINT_OPTIONS: BrandNeutralHint[] = ["warm", "cool", "neutral"];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium text-foreground">{label}</span>
      {children}
    </label>
  );
}

const inputClass =
  "rounded-md border border-border bg-background px-2.5 py-1.5 text-sm text-foreground";

const MAX_LOGO_DIMENSION = 512;

export function BrandSettings() {
  const profile = useBrandStore((state) => state.profile);
  const setField = useBrandStore((state) => state.setField);
  const onboarding = useBrandStore((state) => state.onboarding);
  const restartOnboarding = useBrandStore((state) => state.restartOnboarding);
  const navigate = useNavigate();

  const primaryColor = profile.palette?.primary ?? "#2563eb";
  const preview = deriveBrandColors({ primary: primaryColor, accent: profile.palette?.accent });

  const handleLogoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      setField("logo", await resizeImageToDataUrl(file, MAX_LOGO_DIMENSION));
    } catch (error) {
      console.error("Failed to process logo upload:", error);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 overflow-y-auto p-8">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Brand identity</h1>
        <Button size="sm" variant="outline" asChild>
          <Link to="/">Back to builder</Link>
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Sets the identity every generated page draws on — the assistant can also
        propose these during onboarding, but never overwrites anything you've
        already set here.
      </p>

      <div className="flex items-center justify-between rounded-md border border-border p-3 text-sm">
        <span>Guided setup: <strong className="font-medium">{onboarding.status.replace("_", " ")}</strong></span>
        <Button size="sm" variant="outline" type="button" onClick={() => { restartOnboarding(); navigate("/onboarding"); }}>Run discovery</Button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Business name">
          <input
            className={inputClass}
            value={profile.name ?? ""}
            onChange={(e) => setField("name", e.target.value || undefined)}
            placeholder="Fresh Roast Coffee Co."
          />
        </Field>
        <Field label="Industry">
          <input
            className={inputClass}
            value={profile.industry ?? ""}
            onChange={(e) => setField("industry", e.target.value || undefined)}
            placeholder="Coffee shop"
          />
        </Field>
        <Field label="Industry verticals">
          <input
            className={inputClass}
            value={profile.industryVerticals?.join(", ") ?? ""}
            onChange={(e) => setField("industryVerticals", e.target.value ? e.target.value.split(",").map((value) => value.trim()).filter(Boolean) : undefined)}
            placeholder="Coffee, hospitality"
          />
        </Field>
        <Field label="Offerings / services">
          <input
            className={inputClass}
            value={profile.offerings ?? ""}
            onChange={(e) => setField("offerings", e.target.value || undefined)}
            placeholder="Coffee, pastries, subscriptions"
          />
        </Field>
        <Field label="Audience">
          <input
            className={inputClass}
            value={profile.audience ?? ""}
            onChange={(e) => setField("audience", e.target.value || undefined)}
            placeholder="Local coffee drinkers, remote workers"
          />
        </Field>
        <Field label="Desired action">
          <input
            className={inputClass}
            value={profile.desiredAction ?? ""}
            onChange={(e) => setField("desiredAction", e.target.value || undefined)}
            placeholder="Book a table"
          />
        </Field>
        <Field label="Differentiator">
          <input
            className={inputClass}
            value={profile.differentiator ?? ""}
            onChange={(e) => setField("differentiator", e.target.value || undefined)}
            placeholder="What makes you distinct"
          />
        </Field>
        <Field label="Voice">
          <input
            className={inputClass}
            list="brand-voice-suggestions"
            value={profile.voice ?? ""}
            onChange={(e) => setField("voice", e.target.value || undefined)}
            placeholder="warm, confident, a little playful"
          />
          <datalist id="brand-voice-suggestions">
            {BRAND_VOICE_SUGGESTIONS.map((voice) => (
              <option key={voice} value={voice} />
            ))}
          </datalist>
        </Field>
        <Field label="Color preference">
          <input
            className={inputClass}
            value={profile.colorPreference ?? ""}
            onChange={(e) => setField("colorPreference", e.target.value || undefined)}
            placeholder="Forest green and warm cream"
          />
        </Field>
        <Field label="Neutral tone">
          <select
            className={inputClass}
            value={profile.palette?.neutralHint ?? ""}
            onChange={(e) =>
              setField("palette", {
                primary: primaryColor,
                accent: profile.palette?.accent,
                neutralHint: (e.target.value || undefined) as BrandNeutralHint | undefined,
              })
            }
          >
            <option value="">Unset</option>
            {NEUTRAL_HINT_OPTIONS.map((hint) => (
              <option key={hint} value={hint}>
                {hint}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="Positioning">
        <textarea
          className={inputClass}
          rows={2}
          value={profile.positioning ?? ""}
          onChange={(e) => setField("positioning", e.target.value || undefined)}
          placeholder="Quietly premium, third-wave coffee for people who care where it came from."
        />
      </Field>

      <Field label="Visual style signals">
        <input
          className={inputClass}
          value={profile.styleSignals?.join(", ") ?? ""}
          onChange={(e) => setField("styleSignals", e.target.value ? e.target.value.split(",").map((value) => value.trim()).filter(Boolean) : undefined)}
          placeholder="Editorial, tactile, sunlit"
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Primary color">
          <div className="flex items-center gap-2">
            <input
              type="color"
              className="h-9 w-14 rounded-md border border-border bg-background"
              value={primaryColor}
              onChange={(e) =>
                setField("palette", {
                  primary: e.target.value,
                  accent: profile.palette?.accent,
                  neutralHint: profile.palette?.neutralHint,
                })
              }
            />
            <span className="text-sm text-muted-foreground">{primaryColor}</span>
          </div>
        </Field>
        <Field label="Accent color (optional)">
          <div className="flex items-center gap-2">
            <input
              type="color"
              className="h-9 w-14 rounded-md border border-border bg-background"
              value={profile.palette?.accent ?? primaryColor}
              onChange={(e) =>
                setField("palette", {
                  primary: primaryColor,
                  accent: e.target.value,
                  neutralHint: profile.palette?.neutralHint,
                })
              }
            />
            <span className="text-sm text-muted-foreground">
              {profile.palette?.accent ?? "unset"}
            </span>
          </div>
        </Field>
      </div>

      <div className="flex items-center gap-3 rounded-md border border-border p-3">
        <span className="text-sm text-muted-foreground">Preview:</span>
        <span
          className="rounded-md px-3 py-1.5 text-sm"
          style={{ background: preview.actionPrimary, color: preview.actionPrimaryText }}
        >
          Action button
        </span>
        <span
          className="rounded-md px-3 py-1.5 text-sm"
          style={{ background: preview.surfaceStrong, color: preview.contentInverse }}
        >
          Dark band
        </span>
      </div>

      <Field label="Logo">
        <div className="flex items-center gap-3">
          {profile.logo && (
            <img src={profile.logo} alt="Logo preview" className="h-10 w-10 rounded object-contain" />
          )}
          <input type="file" accept="image/*" onChange={handleLogoChange} className="text-sm" />
        </div>
      </Field>
    </div>
  );
}
