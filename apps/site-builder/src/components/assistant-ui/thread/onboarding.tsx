import { MicIcon } from "lucide-react";
import { useEffect, useRef, useState, type FC, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useBrandStore } from "@/store/brandStore";
import { useModelStore } from "@/store/modelStore";
import { ONBOARDING_STEPS } from "@/chat/onboarding";
import { cleanupOnboardingAnswer } from "@/llm/client";
import { MarketingStarters } from "./marketingBrief";

type BrowserRecognition = {
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const OnboardingForm: FC = () => {
  const profile = useBrandStore((state) => state.profile);
  const onboarding = useBrandStore((state) => state.onboarding);
  const saveOnboardingField = useBrandStore((state) => state.saveOnboardingField);
  const advanceOnboarding = useBrandStore((state) => state.advanceOnboarding);
  const skipOnboardingStep = useBrandStore((state) => state.skipOnboardingStep);
  const finishOnboarding = useBrandStore((state) => state.finishOnboarding);
  const modelId = useModelStore((state) => state.selectedModelId);
  const step = ONBOARDING_STEPS[onboarding.currentStep]!;
  const hasSuggestion = onboarding.suggestions?.[step.field] !== undefined && profile[step.field] === undefined;
  const [answer, setAnswer] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string>();
  const recognition = useRef<BrowserRecognition | null>(null);

  useEffect(() => {
    const suggestion = onboarding.suggestions?.[step.field] ?? profile[step.field];
    setAnswer(Array.isArray(suggestion) ? suggestion.join(", ") : suggestion ?? "");
    setVoiceNotice(undefined);
  }, [step.field, onboarding.suggestions, profile]);

  useEffect(() => () => recognition.current?.stop(), []);

  const startDictation = () => {
    const supported = window as unknown as {
      SpeechRecognition?: new () => BrowserRecognition;
      webkitSpeechRecognition?: new () => BrowserRecognition;
    };
    const Recognition = supported.SpeechRecognition ?? supported.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNotice("Voice input is not supported by this browser.");
      return;
    }
    const next = new Recognition();
    recognition.current = next;
    next.continuous = false;
    next.interimResults = false;
    next.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0]?.transcript ?? "").join(" ").trim();
      if (transcript) setAnswer((current) => [current, transcript].filter(Boolean).join(" "));
    };
    next.onend = () => setIsDictating(false);
    setIsDictating(true);
    next.start();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!answer.trim() || isSaving) return;
    setIsSaving(true);
    try {
      const result = await cleanupOnboardingAnswer(modelId, step.field, answer, profile);
      saveOnboardingField(step.field, result.value, undefined, result.suggestions);
    } catch {
      saveOnboardingField(
        step.field,
        step.field === "industryVerticals" || step.field === "styleSignals" ? [answer] : answer,
        "We saved your original answer because it could not be cleaned right now.",
      );
    } finally {
      advanceOnboarding(ONBOARDING_STEPS.length);
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="aui-thread-welcome-root mb-6 flex w-full flex-col gap-4 px-4">
      <div className="flex flex-col gap-1 text-center">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Optional setup · {onboarding.currentStep + 1} of {ONBOARDING_STEPS.length}</p>
        <h1 className="text-2xl font-semibold">Let’s make this feel like your business.</h1>
        <p className="text-sm text-muted-foreground">{step.question}</p>
      </div>
      <label className="rounded-xl border border-border bg-muted/30 p-3 text-sm">
        <span className="font-medium">{step.label}</span>
        <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} disabled={isSaving} rows={3} placeholder={step.placeholder} className="mt-2 w-full resize-none rounded-md border border-border bg-background px-3 py-2 text-foreground outline-none focus:border-ring" />
      </label>
      {hasSuggestion && <p className="rounded-md bg-muted px-3 py-2 text-center text-sm text-muted-foreground">We prefilled a suggestion from your earlier answers. Edit it or save it as-is.</p>}
      {onboarding.lastSavedField && <p role="status" className="rounded-md bg-primary/10 px-3 py-2 text-center text-sm text-primary">Saved {ONBOARDING_STEPS.find((item) => item.field === onboarding.lastSavedField)?.label ?? "your answer"}. Review the next suggestion or edit it first.</p>}
      {onboarding.cleanupNotice && <p role="status" className="rounded-md bg-muted px-3 py-2 text-center text-sm text-muted-foreground">{onboarding.cleanupNotice}</p>}
      {voiceNotice && <p role="status" className="text-center text-xs text-muted-foreground">{voiceNotice}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={isSaving} onClick={isDictating ? () => recognition.current?.stop() : startDictation}>
          <MicIcon className="size-3.5" /> {isDictating ? "Stop voice input" : "Use voice input"}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={isSaving} onClick={() => skipOnboardingStep(ONBOARDING_STEPS.length)}>Skip</Button>
        <Button type="button" variant="ghost" size="sm" disabled={isSaving} onClick={finishOnboarding}>Finish setup</Button>
        <Button type="submit" size="sm" disabled={isSaving || !answer.trim()}>{isSaving ? "Saving…" : "Save and continue"}</Button>
      </div>
    </form>
  );
};

export const ThreadWelcome: FC = () => {
  const onboarding = useBrandStore((state) => state.onboarding);
  const step = ONBOARDING_STEPS[onboarding.currentStep];

  if (onboarding.status !== "complete" && step) {
    return <OnboardingForm />;
  }

  return <MarketingStarters />;
};
