import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { BrandProfile } from "@fe-site-builder/schema";

interface BrandState {
  profile: BrandProfile;
  /** Shallow-merges `patch` into the profile, only filling fields that are undefined. */
  fillMissing: (patch: Partial<BrandProfile>) => void;
  /** Replaces a field outright — used by the manual settings editor. */
  setField: <K extends keyof BrandProfile>(key: K, value: BrandProfile[K]) => void;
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
    }),
    {
      name: "fe-site-builder.brand",
      storage: createJSONStorage(() => localStorage),
      version: 1,
    },
  ),
);
