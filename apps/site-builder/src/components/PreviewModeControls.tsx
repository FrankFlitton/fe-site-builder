import { Maximize2, MousePointer2 } from "lucide-react";
import type { SelectionMode } from "@/store/selectionStore";
import { Button } from "@/components/ui/button";

type Props = {
  mode: SelectionMode;
  onToggleMode: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
};

export function PreviewModeControls({ mode, onToggleMode, isFullscreen, onToggleFullscreen }: Props) {
  return <>
    <Button type="button" variant={mode === "select" ? "default" : "outline"} size="sm" onClick={onToggleMode}>
      <MousePointer2 className="size-3.5" /> {mode === "select" ? "Editing" : "Preview"}
    </Button>
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onToggleFullscreen}
      aria-label={isFullscreen ? "Exit fullscreen preview" : "View preview fullscreen"}
    >
      <Maximize2 className="size-3.5" /> {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
    </Button>
  </>;
}
