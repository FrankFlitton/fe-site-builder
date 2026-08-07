import {
  getVariantDefinition,
  LUCIDE_ICON_NAMES,
  type ContentImage,
  type ContentListItem,
  type SectionNode,
  type SectionThemeOverride,
  type ThemeSpace,
  type ThemeTypography,
} from "@fe-site-builder/schema";
import { ImagePlus, MessageCircleMore, Type, X } from "lucide-react";
import { useMemo, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { sectionLabel } from "./selection";
import { LucideIcon } from "@/preview/LucideIcon";
import { resizeImageToDataUrl } from "@/lib/image";

// Section art can be larger/more detailed than a brand logo, but still
// bounded — see resizeImageToDataUrl's docstring for why this matters at
// all (base64-in-localStorage, no real asset storage in this demo).
const MAX_SECTION_IMAGE_DIMENSION = 960;

interface ImageTarget {
  path: string;
  label: string;
  image: ContentImage | undefined;
}

interface SectionEditorOverlayProps {
  section: SectionNode;
  rect: { left: number; top: number; width: number; height: number };
  onThemeChange: (patch: Pick<SectionThemeOverride, "typography" | "space" | "color">) => void;
  onContentPathChange: (path: string, value: string) => void;
  onImageChange: (path: string, image: ContentImage | undefined) => void;
  onAskAssistant: () => void;
}

export function toggleMarkdownMark(value: string, start: number, end: number, mark: "bold" | "italic") {
  if (start === end) return value;
  const token = mark === "bold" ? "**" : "_";
  const before = value.slice(0, start);
  const selected = value.slice(start, end);
  const after = value.slice(end);
  if (before.endsWith(token) && after.startsWith(token)) {
    return `${before.slice(0, -token.length)}${selected}${after.slice(token.length)}`;
  }
  return `${before}${token}${selected}${token}${after}`;
}

function imageTargetsFor(section: SectionNode): ImageTarget[] {
  const definition = getVariantDefinition(section.kind, section.variant);
  if (!definition) return [];

  const targets: ImageTarget[] = [];
  for (const field of definition.fields) {
    if (field.type === "image") {
      targets.push({
        path: field.key,
        label: field.description || field.key,
        image: section.content[field.key] as ContentImage | undefined,
      });
    } else if (field.type === "list" && field.itemFields?.includes("image")) {
      const items = (section.content[field.key] as ContentListItem[] | undefined) ?? [];
      items.forEach((item, index) => {
        targets.push({
          path: `${field.key}.${index}.image`,
          label: item.title || item.label || `Item ${index + 1}`,
          image: item.image,
        });
      });
    }
  }
  return targets;
}

export function SectionEditorOverlay({
  section,
  rect,
  onThemeChange,
  onContentPathChange,
  onImageChange,
  onAskAssistant,
}: SectionEditorOverlayProps) {
  const [editing, setEditing] = useState(false);
  const [editingImages, setEditingImages] = useState(false);
  const textFields = useMemo(
    () => Object.entries(section.content).filter(([, value]) => typeof value === "string") as [string, string][],
    [section.content],
  );
  const [field, setField] = useState<string>(textFields[0]?.[0] ?? "");
  const activeValue = textFields.find(([key]) => key === field)?.[1] ?? "";
  const iconItems = section.kind === "services" ? Object.entries(section.content).flatMap(([key, value]) =>
    Array.isArray(value)
      ? (value as ContentListItem[]).map((item, index) => ({
          path: `${key}.${index}.icon`,
          label: item.title || item.label || `Item ${index + 1}`,
          icon: item.icon,
        }))
      : [],
  ) : [];
  const imageTargets = useMemo(() => imageTargetsFor(section), [section]);
  const backgroundColor = section.theme?.color?.surfaceDefault ?? "#ffffff";
  const textColor = section.theme?.color?.contentPrimary ?? "#111827";
  const top = Math.max(8, rect.top - 50);
  const panelsBelowTop = top + 42 + (editing ? 178 : 0) + (iconItems.length > 0 ? 60 + iconItems.length * 32 : 0);

  const handleImageUpload = async (target: ImageTarget, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, MAX_SECTION_IMAGE_DIMENSION);
      onImageChange(target.path, { src: dataUrl, alt: target.label });
    } catch (error) {
      console.error("Failed to process image upload:", error);
    }
  };

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed z-10 rounded-md border-2 border-primary shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-primary)_18%,transparent)]"
        style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
      />
      <div
        className="fixed z-20 flex max-w-[min(34rem,calc(100%-1rem))] items-center gap-1 rounded-lg border border-border bg-background p-1 shadow-lg"
        style={{ left: Math.max(8, rect.left), top }}
        role="toolbar"
        aria-label={`Edit ${sectionLabel(section)}`}
        onPointerDown={(event) => event.stopPropagation()}
        onPointerUp={(event) => event.stopPropagation()}
      >
        <span className="max-w-36 truncate px-1.5 text-xs font-medium capitalize text-muted-foreground">
          {sectionLabel(section)}
        </span>
        <select
          aria-label="Section typography"
          value={section.theme?.typography ?? ""}
          onChange={(event) => onThemeChange({ typography: event.target.value as ThemeTypography || undefined })}
          className="h-7 rounded border border-border bg-background px-1 text-xs"
        >
          <option value="">Type</option>
          <option value="display">Display · Fraunces / DM Sans</option>
          <option value="editorial">Editorial · Fraunces / DM Sans</option>
          <option value="technical">Technical · Geist / DM Sans</option>
        </select>
        <label className="flex h-7 items-center gap-1 rounded border border-border px-1 text-xs text-muted-foreground" title="Section background color">
          Bg
          <input
            aria-label="Section background color"
            type="color"
            value={backgroundColor}
            onChange={(event) => onThemeChange({
              color: {
                ...section.theme?.color,
                // Sections alternate between these two semantic surfaces;
                // set both so a selected section always uses the chosen color.
                surfaceDefault: event.target.value,
                surfaceSubdued: event.target.value,
              },
            })}
            className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
          />
        </label>
        <label className="flex h-7 items-center gap-1 rounded border border-border px-1 text-xs text-muted-foreground" title="Section text color">
          Text
          <input
            aria-label="Section text color"
            type="color"
            value={textColor}
            onChange={(event) => onThemeChange({
              color: {
                ...section.theme?.color,
                contentPrimary: event.target.value,
                contentSecondary: event.target.value,
              },
            })}
            className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
          />
        </label>
        <select
          aria-label="Section spacing"
          value={section.theme?.space ?? ""}
          onChange={(event) => onThemeChange({ space: event.target.value as ThemeSpace || undefined })}
          className="h-7 rounded border border-border bg-background px-1 text-xs"
        >
          <option value="">Spacing</option>
          <option value="compact">Compact</option>
          <option value="comfortable">Comfortable</option>
          <option value="generous">Generous</option>
        </select>
        {textFields.length > 0 && (
          <Button type="button" variant={editing ? "secondary" : "ghost"} size="sm" className="h-7 px-2 text-xs" onClick={() => setEditing((value) => !value)}>
            <Type className="size-3" /> Text
          </Button>
        )}
        {imageTargets.length > 0 && (
          <Button type="button" variant={editingImages ? "secondary" : "ghost"} size="sm" className="h-7 px-2 text-xs" onClick={() => setEditingImages((value) => !value)}>
            <ImagePlus className="size-3" /> Images
          </Button>
        )}
        <Button type="button" variant="default" size="sm" className="h-7 px-2 text-xs" onClick={onAskAssistant}>
          <MessageCircleMore className="size-3" /> Ask AI
        </Button>
      </div>
      {editing && textFields.length > 0 && (
        <div
          className="fixed z-20 w-80 rounded-lg border border-border bg-background p-3 shadow-lg"
          style={{ left: Math.max(8, rect.left), top: top + 42 }}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <select aria-label="Text field" value={field} onChange={(event) => setField(event.target.value)} className="h-7 min-w-0 rounded border border-border bg-background px-1 text-xs">
              {textFields.map(([key]) => <option key={key} value={key}>{key}</option>)}
            </select>
            <span className="flex gap-1">
              {(["bold", "italic"] as const).map((mark) => (
                <Button key={mark} type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => {
                  const input = document.getElementById(`section-field-${section.id}`) as HTMLTextAreaElement | null;
                  if (!input) return;
                  onContentPathChange(field, toggleMarkdownMark(activeValue, input.selectionStart, input.selectionEnd, mark));
                }}>{mark === "bold" ? "B" : "I"}</Button>
              ))}
            </span>
          </div>
          <textarea
            id={`section-field-${section.id}`}
            aria-label={`Edit ${field}`}
            value={activeValue}
            onChange={(event) => onContentPathChange(field, event.target.value)}
            className="min-h-20 w-full resize-y rounded border border-border bg-background p-2 text-sm"
          />
          <p className="mt-1 text-xs text-muted-foreground">Select words, then use B or I for emphasis.</p>
        </div>
      )}
      {iconItems.length > 0 && (
        <div
          className="fixed z-20 w-80 rounded-lg border border-border bg-background p-3 shadow-lg"
          style={{ left: Math.max(8, rect.left), top: top + 42 + (editing ? 178 : 0) }}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
        >
          <div className="mb-2 text-xs font-medium text-muted-foreground">Feature icons</div>
          <div className="space-y-1.5">
            {iconItems.map((item) => (
              <label key={item.path} className="flex items-center gap-2 text-sm">
                <LucideIcon name={item.icon} className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <select
                  aria-label={`Icon for ${item.label}`}
                  value={item.icon ?? ""}
                  onChange={(event) => onContentPathChange(item.path, event.target.value)}
                  className="h-7 max-w-40 rounded border border-border bg-background px-1 text-xs"
                >
                  <option value="">No icon</option>
                  {LUCIDE_ICON_NAMES.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
            ))}
          </div>
        </div>
      )}
      {editingImages && imageTargets.length > 0 && (
        <div
          className="fixed z-20 w-80 max-h-96 overflow-y-auto rounded-lg border border-border bg-background p-3 shadow-lg"
          style={{ left: Math.max(8, rect.left), top: panelsBelowTop }}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
        >
          <div className="mb-2 text-xs font-medium text-muted-foreground">Images</div>
          <div className="space-y-2">
            {imageTargets.map((target) => (
              <div key={target.path} className="flex items-center gap-2">
                <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted">
                  {target.image ? (
                    <img src={target.image.src} alt="" className="size-full object-cover" />
                  ) : (
                    <ImagePlus className="size-4 text-muted-foreground" />
                  )}
                </div>
                <span className="min-w-0 flex-1 truncate text-sm">{target.label}</span>
                <label className="cursor-pointer rounded border border-border px-2 py-1 text-xs hover:bg-accent">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => void handleImageUpload(target, event)}
                  />
                </label>
                {target.image && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${target.label} image`}
                    onClick={() => onImageChange(target.path, undefined)}
                  >
                    <X className="size-3.5" />
                  </Button>
                )}
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Or ask the assistant to find a photo — "Ask AI" can search stock photos for you.
          </p>
        </div>
      )}
    </>
  );
}
