import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_MODEL_ID } from "@/llm/models";

interface ModelState {
  selectedModelId: string;
  setSelectedModelId: (id: string) => void;
}

export const useModelStore = create<ModelState>()(
  persist(
    (set) => ({
      selectedModelId: DEFAULT_MODEL_ID,
      setSelectedModelId: (id) => set({ selectedModelId: id }),
    }),
    {
      name: "fe-site-builder.model",
      storage: createJSONStorage(() => localStorage),
      version: 1,
    },
  ),
);
