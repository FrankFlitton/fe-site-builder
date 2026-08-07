import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { BrandProfile, OnboardingStatus } from "@fe-site-builder/schema";
import type { OnboardingField } from "@/llm/client";

export interface OnboardingState {
  status: OnboardingStatus;
  currentStep: number;
  lastSavedField?: keyof BrandProfile;
  cleanupNotice?: string;
  suggestions?: Partial<Pick<BrandProfile, OnboardingField>>;
}

const INITIAL_ONBOARDING: OnboardingState = { status: "not_started", currentStep: 0 };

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
  ) => void;
  advanceOnboarding: (stepCount: number) => void;
  skipOnboardingStep: (stepCount: number) => void;
  finishOnboarding: () => void;
  restartOnboarding: () => void;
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
        set((state) => ({ profile: { ...state.profile, [key]: value } }));
      },

      saveOnboardingField: (key, value, cleanupNotice, suggestions) => {
        set((state) => ({
          profile: { ...state.profile, [key]: value },
          onboarding: {
            ...state.onboarding,
            status: "in_progress",
            lastSavedField: key,
            cleanupNotice,
            suggestions: { ...state.onboarding.suggestions, ...suggestions },
          },
        }));
      },

      advanceOnboarding: (stepCount) => {
        set((state) => {
          const currentStep = Math.min(state.onboarding.currentStep + 1, stepCount);
          return {
            onboarding: {
              ...state.onboarding,
              currentStep,
              status: currentStep >= stepCount ? "complete" : "in_progress",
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
              status: currentStep >= stepCount ? "complete" : "in_progress",
              lastSavedField: undefined,
              cleanupNotice: undefined,
            },
          };
        });
      },

      finishOnboarding: () => {
        set((state) => ({
          onboarding: { ...state.onboarding, status: "complete", cleanupNotice: undefined },
        }));
      },

      restartOnboarding: () => set({ onboarding: { ...INITIAL_ONBOARDING, status: "in_progress" } }),
    }),
    {
      name: "fe-site-builder.brand",
      storage: createJSONStorage(() => localStorage),
      version: 2,
      migrate: (persisted, version) => {
        const state = persisted as Partial<BrandState>;
        if (version < 2) {
          return {
            ...state,
            profile: state.profile ?? {},
            onboarding: INITIAL_ONBOARDING,
          };
        }
        return {
          ...state,
          profile: state.profile ?? {},
          onboarding: state.onboarding ?? INITIAL_ONBOARDING,
        };
      },
    },
  ),
);
