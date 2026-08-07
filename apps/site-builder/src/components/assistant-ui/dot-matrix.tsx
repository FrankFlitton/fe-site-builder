"use client";

import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/utils";

const DOTS = Array.from({ length: 25 }, (_, index) => index);

export type DotMatrixState = "thinking" | "streaming" | "syncing" | "success" | "error";

const stateClasses: Record<DotMatrixState, string> = {
  thinking: "text-muted-foreground",
  streaming: "text-primary",
  syncing: "text-primary",
  success: "text-emerald-500",
  error: "text-destructive",
};

const stateAnimation: Record<DotMatrixState, string> = {
  thinking: "[animation-duration:1.2s]",
  streaming: "[animation-duration:0.8s]",
  syncing: "[animation-duration:1.1s]",
  success: "[animation-play-state:paused]",
  error: "[animation-duration:1.1s]",
};

/** A compact, accessible 5×5 progress indicator for generation activity. */
export function DotMatrix({
  state = "thinking",
  label,
  className,
  ...props
}: Omit<ComponentProps<"span">, "children"> & {
  state?: DotMatrixState;
  label?: string;
}) {
  return (
    <span
      data-slot="dot-matrix"
      data-state={state}
      role="status"
      aria-label={label ?? state}
      className={cn("inline-block size-4 shrink-0", stateClasses[state], className)}
      {...props}
    >
      <span className="sr-only">{label ?? state}</span>
      <style>{"@keyframes dot-matrix-blink { 0%, 100% { opacity: var(--dot-opacity, .8); } 50% { opacity: .16; } }"}</style>
      <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="size-full">
        {DOTS.map((index) => {
          const row = Math.floor(index / 5);
          const column = index % 5;
          const delay = state === "thinking"
            ? -(row + column) * 0.09
            : -(row * 0.12 + column * 0.05);
          const opacity = state === "success" ? 0.95 : state === "error" ? 0.85 : 0.75;
          return (
            <circle
              key={index}
              cx={2 + column * 4}
              cy={2 + row * 4}
              r={1.25}
              className={cn(
                "animate-[dot-matrix-blink_1s_ease-in-out_infinite] motion-reduce:animate-none",
                stateAnimation[state],
              )}
              style={{ "--dot-opacity": opacity, animationDelay: `${delay}s` } as CSSProperties}
            />
          );
        })}
      </svg>
    </span>
  );
}
