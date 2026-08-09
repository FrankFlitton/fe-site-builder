import { ArrowLeft, Check, Mic, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import type { BrandProfile } from "@fe-site-builder/schema";
import { Button } from "@/components/ui/button";
import { ONBOARDING_STEPS, isListOnboardingField } from "@/chat/onboarding";
import { cleanupOnboardingAnswer, type OnboardingField } from "@/llm/client";
import { useModelStore } from "@/store/modelStore";
import { useBrandStore } from "@/store/brandStore";
import { useSessionsStore } from "@/store/sessions";
import { sitePath } from "@/routes/sitePath";

type BrowserRecognition = {
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const briefFields: Array<{ field: OnboardingField; label: string; placeholder: string }> = [
  { field: "name", label: "Business name", placeholder: "Your business name" },
  { field: "offerings", label: "What you offer", placeholder: "Services, products, or experiences" },
  { field: "audience", label: "Your audience", placeholder: "Who this is for" },
  { field: "desiredAction", label: "Desired action", placeholder: "What should visitors do?" },
  { field: "voice", label: "Brand voice", placeholder: "How should it sound?" },
  { field: "styleSignals", label: "Visual direction", placeholder: "Editorial, warm, minimal…" },
];

export function initialSitePrompt(profile: BrandProfile) {
  const name = profile.name ? ` for ${profile.name}` : "";
  return `Create a complete, polished first website${name}. Use the approved shared business profile for the copy, visual direction, and calls to action. Make thoughtful choices where details are still open.`;
}

function useActiveSession() {
  return () => {
    const state = useSessionsStore.getState();
    if (state.activeSessionId && state.sessions[state.activeSessionId]) return state.activeSessionId;
    return state.createSession();
  };
}

function AssistantInferred() {
  return <span className="inline-flex items-center gap-1 rounded-full bg-primary/8 px-2 py-0.5 text-[11px] font-medium text-primary"><Sparkles className="size-3" /> Assistant inferred</span>;
}

function Discovery() {
  const profile = useBrandStore((state) => state.profile);
  const onboarding = useBrandStore((state) => state.onboarding);
  const saveOnboardingField = useBrandStore((state) => state.saveOnboardingField);
  const advance = useBrandStore((state) => state.advanceOnboarding);
  const skip = useBrandStore((state) => state.skipOnboardingStep);
  const back = useBrandStore((state) => state.backOnboardingStep);
  const defer = useBrandStore((state) => state.deferOnboarding);
  const modelId = useModelStore((state) => state.selectedModelId);
  const navigate = useNavigate();
  const step = ONBOARDING_STEPS[onboarding.currentStep]!;
  const suggestion = onboarding.suggestions?.[step.field];
  const savedValue = profile[step.field];
  const suggestionText = Array.isArray(suggestion) ? suggestion.join(", ") : suggestion ?? "";
  const savedText = Array.isArray(savedValue) ? savedValue.join(", ") : savedValue ?? "";
  const [answer, setAnswer] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string>();
  const recognition = useRef<BrowserRecognition | null>(null);

  useEffect(() => {
    setAnswer(savedText || suggestionText);
    setVoiceNotice(undefined);
  }, [savedText, step.field, suggestionText]);
  useEffect(() => () => recognition.current?.stop(), []);

  const finishLater = () => {
    defer();
    navigate("/");
  };
  const startDictation = () => {
    const supported = window as unknown as { SpeechRecognition?: new () => BrowserRecognition; webkitSpeechRecognition?: new () => BrowserRecognition };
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
    const inferred = Boolean(suggestionText && !savedText && answer.trim() === suggestionText);
    setIsSaving(true);
    try {
      const result = await cleanupOnboardingAnswer(modelId, step.field, answer, profile);
      saveOnboardingField(step.field, result.value, undefined, result.suggestions, inferred);
    } catch {
      saveOnboardingField(step.field, isListOnboardingField(step.field) ? answer.split(",").map((item) => item.trim()).filter(Boolean) : answer.trim(), "We saved your original answer because it could not be cleaned right now.", undefined, inferred);
    } finally {
      advance(ONBOARDING_STEPS.length);
      setIsSaving(false);
    }
  };

  return (
    <main className="onboarding-shell" aria-labelledby="onboarding-title">
      <div className="onboarding-orb onboarding-orb-left" aria-hidden />
      <div className="onboarding-orb onboarding-orb-right" aria-hidden />
      <section className="onboarding-card">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm font-medium"><span className="flex size-7 items-center justify-center rounded-full bg-foreground text-background"><Sparkles className="size-3.5" /></span> Site builder</div>
          <Button type="button" variant="ghost" size="sm" onClick={finishLater}>Finish later</Button>
        </header>
        <div className="mt-9">
          <div className="mb-6 flex items-center justify-between text-xs font-medium tracking-wide text-muted-foreground uppercase">
            <span>Business discovery</span><span>{onboarding.currentStep + 1} / {ONBOARDING_STEPS.length}</span>
          </div>
          <div className="mb-8 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-foreground transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${((onboarding.currentStep + 1) / ONBOARDING_STEPS.length) * 100}%` }} /></div>
          <p className="text-sm text-muted-foreground">A few details now make every site feel more considered.</p>
          <h1 id="onboarding-title" className="mt-2 text-3xl font-semibold tracking-tight">{step.question}</h1>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="text-sm font-medium" htmlFor="onboarding-answer">{step.label}</label>
          <textarea id="onboarding-answer" value={answer} onChange={(event) => setAnswer(event.target.value)} disabled={isSaving} rows={4} placeholder={step.placeholder} className="min-h-28 w-full resize-none rounded-2xl border border-border bg-background/75 px-4 py-3 text-base shadow-sm outline-none transition focus:border-foreground/40 focus:ring-4 focus:ring-foreground/5 disabled:opacity-60" autoFocus />
          {suggestionText && !savedText && <div className="flex items-start gap-2 rounded-xl bg-muted/65 p-3 text-sm text-muted-foreground"><AssistantInferred /><span>We inferred a starting point from what you’ve already shared. Keep it or make it yours.</span></div>}
          {onboarding.cleanupNotice && <p role="status" className="rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">{onboarding.cleanupNotice}</p>}
          {voiceNotice && <p role="status" className="text-sm text-muted-foreground">{voiceNotice}</p>}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="sm" disabled={onboarding.currentStep === 0 || isSaving} onClick={back}><ArrowLeft className="size-3.5" /> Back</Button>
              <Button type="button" variant="ghost" size="sm" disabled={isSaving} onClick={() => skip(ONBOARDING_STEPS.length)}>Skip</Button>
              <Button type="button" variant="ghost" size="sm" disabled={isSaving} onClick={isDictating ? () => recognition.current?.stop() : startDictation}><Mic className="size-3.5" /> {isDictating ? "Stop" : "Voice"}</Button>
            </div>
            <Button type="submit" disabled={!answer.trim() || isSaving}>{isSaving ? "Saving…" : "Continue"}</Button>
          </div>
        </form>
      </section>
    </main>
  );
}

function Approval() {
  const profile = useBrandStore((state) => state.profile);
  const onboarding = useBrandStore((state) => state.onboarding);
  const setField = useBrandStore((state) => state.setField);
  const finish = useBrandStore((state) => state.finishOnboarding);
  const editField = useBrandStore((state) => state.editOnboardingField);
  const defer = useBrandStore((state) => state.deferOnboarding);
  const ensureSession = useActiveSession();
  const navigate = useNavigate();
  const inferred = new Set(onboarding.inferredFields);

  const continueLater = () => { defer(); navigate("/"); };
  const createSite = () => {
    const sessionId = ensureSession();
    finish();
    useSessionsStore.getState().scheduleInitialGeneration(sessionId, initialSitePrompt(useBrandStore.getState().profile));
    navigate(sitePath(sessionId));
  };

  return (
    <main className="onboarding-shell" aria-labelledby="approval-title">
      <div className="onboarding-orb onboarding-orb-left" aria-hidden />
      <div className="onboarding-orb onboarding-orb-right" aria-hidden />
      <section className="onboarding-card onboarding-approval-card">
        <header className="flex items-center justify-between gap-4"><div className="flex items-center gap-2 text-sm font-medium"><span className="flex size-7 items-center justify-center rounded-full bg-foreground text-background"><Check className="size-3.5" /></span> Your business brief</div><Button type="button" variant="ghost" size="sm" onClick={continueLater}>Continue later</Button></header>
        <div className="mt-8"><p className="text-sm text-muted-foreground">Review what we’ll use as the foundation for your first site.</p><h1 id="approval-title" className="mt-2 text-3xl font-semibold tracking-tight">Does this feel right?</h1></div>
        <div className="mt-7 grid gap-3 sm:grid-cols-2">
          {briefFields.map(({ field, label, placeholder }) => {
            const value = profile[field];
            const text = Array.isArray(value) ? value.join(", ") : value ?? "";
            const stepIndex = ONBOARDING_STEPS.findIndex((step) => step.field === field);
            const inputId = `brief-${field}`;
            return <div key={field} className="rounded-2xl border border-border bg-background/70 p-4 text-sm shadow-sm"><label htmlFor={inputId} className="flex items-center justify-between gap-2 font-medium"><span>{label}</span>{inferred.has(field) && <AssistantInferred />}</label><input id={inputId} value={text} onChange={(event) => setField(field, isListOnboardingField(field) ? event.target.value.split(",").map((item) => item.trim()).filter(Boolean) : event.target.value || undefined)} placeholder={placeholder} className="mt-3 w-full border-0 bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground" /><button type="button" onClick={() => editField(stepIndex)} className="mt-3 text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground">Edit in discovery</button></div>;
          })}
        </div>
        <footer className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5"><Button type="button" variant="ghost" onClick={() => editField(0)}><ArrowLeft className="size-3.5" /> Edit details</Button><Button type="button" onClick={createSite}>Create my site <Sparkles className="size-3.5" /></Button></footer>
      </section>
    </main>
  );
}

export function Onboarding() {
  const onboarding = useBrandStore((state) => state.onboarding);
  if (onboarding.status === "complete") return <Navigate to="/" replace />;
  return onboarding.stage === "approval" ? <Approval /> : <Discovery />;
}
