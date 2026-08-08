import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";
import { ChevronDownIcon } from "lucide-react";
import type { ModelOption } from "@/llm/models";
import { cn } from "@/lib/utils";

type ModelGroup = { heading: string; options: ModelOption[] };

export function ModelSelector({ value, onValueChange, groups }: {
  value: string;
  onValueChange: (id: string) => void;
  groups: ModelGroup[];
}) {
  const selected = groups.flatMap((group) => group.options).find((option) => option.id === value);
  return (
    <DropdownMenuPrimitive.Root>
      <DropdownMenuPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label="Model"
          className="flex h-7 max-w-44 items-center gap-1 rounded-full border border-border bg-background px-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="truncate">{selected?.label ?? "Select model"}</span>
          <ChevronDownIcon className="size-3 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content
          align="start"
          sideOffset={4}
          className="z-50 min-w-48 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          <DropdownMenuPrimitive.RadioGroup value={value} onValueChange={onValueChange}>
            {groups.map((group, index) => (
              <DropdownMenuPrimitive.Group key={group.heading}>
                {index > 0 && <DropdownMenuPrimitive.Separator className="my-1 h-px bg-border" />}
                <DropdownMenuPrimitive.Label className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
                  {group.heading}
                </DropdownMenuPrimitive.Label>
                {group.options.map((option) => (
                  <DropdownMenuPrimitive.RadioItem
                    key={option.id}
                    value={option.id}
                    className={cn(
                      "flex cursor-pointer items-center rounded-md px-2 py-1.5 text-sm outline-none",
                      "data-highlighted:bg-muted",
                    )}
                  >
                    {option.label}
                  </DropdownMenuPrimitive.RadioItem>
                ))}
              </DropdownMenuPrimitive.Group>
            ))}
          </DropdownMenuPrimitive.RadioGroup>
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  );
}
