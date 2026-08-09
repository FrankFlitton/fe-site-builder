import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { isBrandCapsuleMeaningful, toBrandCapsule, type BrandProfile, type OnboardingStatus } from "@fe-site-builder/schema";
import type { OnboardingField } from "@/llm/client";

export interface OnboardingState {
  status: OnboardingStatus;
  /** Discovery collects answers; approval is the explicit no-generation-yet review step. */
  stage?: "discovery" | "approval";
  currentStep: number;
  /** Lets someone return to the workspace without claiming setup is complete. */
  deferred?: boolean;
  lastSavedField?: keyof BrandProfile;
  cleanupNotice?: string;
  suggestions?: Partial<Pick<BrandProfile, OnboardingField>>;
  /** Fields accepted from an assistant suggestion rather than entered directly. */
  inferredFields?: OnboardingField[];
}

const INITIAL_ONBOARDING: OnboardingState = {
  status: "not_started",
  stage: "discovery",
  currentStep: 0,
};

interface BrandState {
  profile: BrandProfile;
  onboarding: OnboardingState;
  /** Shallow-merges `patch` into the profile, only filling fields that are undefined. */
  fillMissing: (patch: Partial<BrandProfile>) => void;
  /** Replaces a field outright — used by the manual settings editor. */
  setField: <K extends keyof BrandProfile>(key: K, value: BrandProfile[K]) => void;
  /** Saves an onboarding answer without adding chat or site state. */
  saveOnboardingField: <K extends keyof BrandProfile>(
    key: K,
    value: BrandProfile[K],
    cleanupNotice?: string,
    suggestions?: Partial<Pick<BrandProfile, OnboardingField>>,
    inferred?: boolean,
  ) => void;
  advanceOnboarding: (stepCount: number) => void;
  skipOnboardingStep: (stepCount: number) => void;
  backOnboardingStep: () => void;
  editOnboardingField: (step: number) => void;
  deferOnboarding: () => void;
  finishOnboarding: () => void;
  restartOnboarding: () => void;
  /**
   * Adopts the server's canonical business context (SQLite, via apps/api) —
   * e.g. seeded directly against the API, or approved in a different
   * browser — but only when this browser doesn't already have a profile of
   * its own. Never overwrites local data, including a partially-filled
   * in-progress onboarding draft: unlike chat sessions, there is exactly one
   * profile, so "hydrate" here means "adopt if we have nothing," not merge.
   */
  hydrateFromServer: (profile: BrandProfile) => void;
}

function setIfMissing<K extends keyof BrandProfile>(
  profile: BrandProfile,
  key: K,
  value: BrandProfile[K] | undefined,
): BrandProfile {
  if (value === undefined || profile[key] !== undefined) return profile;
  return { ...profile, [key]: value };
}

export const useBrandStore = create<BrandState>()(
  persist(
    (set) => ({
      profile: {},
      onboarding: INITIAL_ONBOARDING,

      fillMissing: (patch) => {
        set((state) => {
          let next = state.profile;
          (Object.keys(patch) as (keyof BrandProfile)[]).forEach((key) => {
            next = setIfMissing(next, key, patch[key]);
          });
          return { profile: next };
        });
      },

      setField: (key, value) => {
        set((state) => ({
          profile: { ...state.profile, [key]: value },
          onboarding: {
            ...state.onboarding,
            inferredFields: state.onboarding.inferredFields?.filter((field) => field !== key),
          },
        }));
      },

      saveOnboardingField: (key, value, cleanupNotice, suggestions, inferred = false) => {
        set((state) => {
          const inferredFields = new Set(state.onboarding.inferredFields);
          if (inferred) inferredFields.add(key as OnboardingField);
          else inferredFields.delete(key as OnboardingField);
          return {
            profile: { ...state.profile, [key]: value },
            onboarding: {
              ...state.onboarding,
              status: "in_progress",
              stage: "discovery",
              deferred: false,
              inferredFields: [...inferredFields],
              lastSavedField: key,
              cleanupNotice,
              suggestions: { ...state.onboarding.suggestions, ...suggestions },
            },
          };
        });
      },

      advanceOnboarding: (stepCount) => {
        set((state) => {
          const currentStep = Math.min(state.onboarding.currentStep + 1, stepCount);
          return {
            onboarding: {
              ...state.onboarding,
              currentStep,
              status: "in_progress",
              stage: currentStep >= stepCount ? "approval" : "discovery",
              deferred: false,
            },
          };
        });
      },

      skipOnboardingStep: (stepCount) => {
        set((state) => {
          const currentStep = Math.min(state.onboarding.currentStep + 1, stepCount);
          return {
            onboarding: {
              ...state.onboarding,
              currentStep,
              status: "in_progress",
              stage: currentStep >= stepCount ? "approval" : "discovery",
              deferred: false,
              lastSavedField: undefined,
              cleanupNotice: undefined,
            },
          };
        });
      },

      backOnboardingStep: () => set((state) => ({
        onboarding: {
          ...state.onboarding,
          status: "in_progress",
          stage: "discovery",
          deferred: false,
          currentStep: Math.max(0, state.onboarding.currentStep - 1),
          cleanupNotice: undefined,
        },
      })),

      editOnboardingField: (step) => set((state) => ({
        onboarding: {
          ...state.onboarding,
          status: "in_progress",
          stage: "discovery",
          deferred: false,
          currentStep: Math.max(0, step),
          cleanupNotice: undefined,
        },
      })),

      deferOnboarding: () => set((state) => ({
        onboarding: { ...state.onboarding, deferred: true, cleanupNotice: undefined },
      })),

      finishOnboarding: () => {
        set((state) => ({
          onboarding: {
            ...state.onboarding,
            status: "complete",
            stage: "approval",
            deferred: false,
            cleanupNotice: undefined,
          },
        }));
      },

      restartOnboarding: () => set({ onboarding: { ...INITIAL_ONBOARDING, status: "in_progress" } }),

      hydrateFromServer: (profile) => {
        set((state) => {
          const hasLocalProfile = isBrandCapsuleMeaningful(toBrandCapsule(state.profile));
          const hasRemoteProfile = isBrandCapsuleMeaningful(toBrandCapsule(profile));
          if (hasLocalProfile || !hasRemoteProfile) return state;
          return {
            profile,
            onboarding: { ...state.onboarding, status: "complete", stage: "approval", deferred: false },
          };
        });
      },
    }),
    {
      name: "fe-site-builder.brand",
      storage: createJSONStorage(() => localStorage),
      version: 3,
      migrate: (persisted, version) => {
        const state = persisted as Partial<BrandState>;
        if (version < 2) {
          return {
            ...state,
            profile: state.profile ?? {},
            onboarding: INITIAL_ONBOARDING,
          };
        }
        if (version < 3) {
          const onboarding = state.onboarding ?? INITIAL_ONBOARDING;
          return {
            ...state,
            profile: state.profile ?? {},
            onboarding: {
              ...onboarding,
              stage: onboarding.status === "complete" ? "approval" : "discovery",
            },
          };
        }
        return {
          ...state,
          profile: state.profile ?? {},
          onboarding: { ...INITIAL_ONBOARDING, ...state.onboarding },
        };
      },
    },
  ),
);
