import type { SectionKind } from "./document";

export type VariantFieldType = "text" | "longtext" | "image" | "list";

export interface VariantFieldSpec {
  key: string;
  type: VariantFieldType;
  required: boolean;
  description: string;
  /** For "list" fields: which ContentListItem sub-fields this list's items use. */
  itemFields?: string[];
}

export interface VariantDefinition {
  kind: SectionKind;
  variant: string;
  label: string;
  fields: VariantFieldSpec[];
}

/**
 * A deliberately small, curated v1 registry (~7 kinds, one or two variants
 * each) rather than the full 20-30 variant library described in
 * docs/agentic-landing-page-builder-technical-design.md. Extend this list
 * incrementally — each new variant needs a matching renderer component in
 * apps/site-builder/src/preview/sections/.
 */
export const VARIANT_REGISTRY: VariantDefinition[] = [
  {
    kind: "site-header",
    variant: "simple",
    label: "Simple header",
    fields: [
      { key: "brandName", type: "text", required: true, description: "Business/site name shown in the header" },
      { key: "navLinks", type: "list", required: false, description: "Nav link labels", itemFields: ["label"] },
      { key: "ctaLabel", type: "text", required: false, description: "Optional header CTA button label" },
    ],
  },
  {
    kind: "hero",
    variant: "split-image",
    label: "Hero with image",
    fields: [
      { key: "headline", type: "text", required: true, description: "Primary headline" },
      { key: "subhead", type: "longtext", required: false, description: "Supporting sentence under the headline" },
      { key: "ctaLabel", type: "text", required: false, description: "Primary call-to-action button label" },
      { key: "image", type: "image", required: false, description: "Hero image" },
    ],
  },
  {
    kind: "hero",
    variant: "centered-poster",
    label: "Centered hero",
    fields: [
      { key: "headline", type: "text", required: true, description: "Primary headline" },
      { key: "subhead", type: "longtext", required: false, description: "Supporting sentence under the headline" },
      { key: "ctaLabel", type: "text", required: false, description: "Primary call-to-action button label" },
    ],
  },
  {
    kind: "hero",
    variant: "offset-card",
    label: "Offset image hero",
    fields: [
      { key: "headline", type: "text", required: true, description: "Primary headline" },
      { key: "subhead", type: "longtext", required: false, description: "Supporting sentence" },
      { key: "ctaLabel", type: "text", required: false, description: "Primary call-to-action button label" },
      { key: "image", type: "image", required: false, description: "Large background image" },
    ],
  },
  {
    kind: "hero",
    variant: "image-backdrop",
    label: "Image backdrop hero",
    fields: [
      { key: "headline", type: "text", required: true, description: "Primary headline" },
      { key: "subhead", type: "longtext", required: false, description: "Supporting sentence" },
      { key: "ctaLabel", type: "text", required: false, description: "Primary call-to-action button label" },
      { key: "image", type: "image", required: true, description: "Full-bleed background image" },
    ],
  },
  {
    kind: "social-proof",
    variant: "stat-strip",
    label: "Stat strip",
    fields: [
      {
        key: "stats",
        type: "list",
        required: true,
        description: "Short list of proof stats",
        itemFields: ["value", "label"],
      },
    ],
  },
  {
    kind: "services",
    variant: "icon-grid",
    label: "Services grid",
    fields: [
      { key: "heading", type: "text", required: false, description: "Section heading" },
      {
        key: "items",
        type: "list",
        required: true,
        description: "Service/feature cards",
        itemFields: ["title", "description", "icon (optional Lucide icon name)"],
      },
    ],
  },
  {
    kind: "services",
    variant: "editorial-list",
    label: "Editorial service list",
    fields: [
      { key: "heading", type: "text", required: false, description: "Section heading" },
      { key: "items", type: "list", required: true, description: "Numbered services/features", itemFields: ["title", "description", "icon (optional Lucide icon name)"] },
    ],
  },
  {
    kind: "services",
    variant: "bento-grid",
    label: "Image bento grid",
    fields: [
      { key: "heading", type: "text", required: false, description: "Section heading" },
      { key: "items", type: "list", required: true, description: "Three to five image-led features; use an icon when no image helps", itemFields: ["title", "description", "image", "icon (optional Lucide icon name)"] },
    ],
  },
  {
    kind: "testimonials",
    variant: "quote",
    label: "Testimonials",
    fields: [
      { key: "heading", type: "text", required: false, description: "Section heading" },
      {
        key: "items",
        type: "list",
        required: true,
        description: "Testimonial quotes",
        itemFields: ["quote", "author", "role"],
      },
    ],
  },
  {
    kind: "testimonials",
    variant: "spotlight",
    label: "Spotlight testimonial",
    fields: [
      { key: "heading", type: "text", required: false, description: "Section heading" },
      { key: "items", type: "list", required: true, description: "One featured testimonial, optionally with supporting quotes", itemFields: ["quote", "author", "role"] },
    ],
  },
  {
    kind: "cta",
    variant: "dark-band",
    label: "Call-to-action band",
    fields: [
      { key: "headline", type: "text", required: true, description: "Call-to-action headline" },
      { key: "subhead", type: "longtext", required: false, description: "Supporting sentence" },
      { key: "ctaLabel", type: "text", required: true, description: "Button label" },
    ],
  },
  {
    kind: "cta",
    variant: "split-action",
    label: "Split call-to-action",
    fields: [
      { key: "headline", type: "text", required: true, description: "Call-to-action headline" },
      { key: "subhead", type: "longtext", required: false, description: "Supporting sentence" },
      { key: "ctaLabel", type: "text", required: true, description: "Button label" },
    ],
  },
  {
    kind: "footer",
    variant: "simple",
    label: "Simple footer",
    fields: [
      { key: "companyName", type: "text", required: true, description: "Company/site name" },
      { key: "tagline", type: "text", required: false, description: "Short tagline" },
      { key: "links", type: "list", required: false, description: "Footer links", itemFields: ["label"] },
    ],
  },
];

export function getVariantDefinition(
  kind: SectionKind,
  variant: string,
): VariantDefinition | undefined {
  return VARIANT_REGISTRY.find((v) => v.kind === kind && v.variant === variant);
}

export function getVariantsForKind(kind: SectionKind): VariantDefinition[] {
  return VARIANT_REGISTRY.filter((v) => v.kind === kind);
}
