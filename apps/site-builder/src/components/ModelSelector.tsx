import { MODEL_OPTIONS } from "@/llm/models";
import { useModelStore } from "@/store/modelStore";

export function ModelSelector() {
  const selectedModelId = useModelStore((state) => state.selectedModelId);
  const setSelectedModelId = useModelStore((state) => state.setSelectedModelId);

  return (
    <select
      aria-label="Model"
      value={selectedModelId}
      onChange={(event) => setSelectedModelId(event.target.value)}
      className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground"
    >
      {MODEL_OPTIONS.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
