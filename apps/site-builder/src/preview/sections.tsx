import type {
  ContentImage,
  ContentListItem,
  ContentValue,
  SectionKind,
} from "@fe-site-builder/schema";
import type { ComponentType } from "react";
import { useBrandStore } from "@/store/brandStore";
import { MarkdownLite } from "./MarkdownLite";

type Content = Record<string, ContentValue>;

function text(content: Content, key: string): string {
  const value = content[key];
  return typeof value === "string" ? value : "";
}

function InlineText({ value, path, editable, onTextChange }: { value: string; path: string; editable?: boolean; onTextChange?: (path: string, value: string) => void }) {
  if (!editable) return <MarkdownLite>{value}</MarkdownLite>;
  return (
    <span
      contentEditable
      suppressContentEditableWarning
      data-inline-editor="true"
      className="pv-inline-editor"
      onBlur={(event) => onTextChange?.(path, event.currentTarget.textContent ?? "")}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.preventDefault();
      }}
    >
      {value}
    </span>
  );
}

function richText(content: Content, key: string, editable?: boolean, onTextChange?: (path: string, value: string) => void) {
  return <InlineText value={text(content, key)} path={key} editable={editable} onTextChange={onTextChange} />;
}

function list(content: Content, key: string): ContentListItem[] {
  const value = content[key];
  return Array.isArray(value) ? (value as ContentListItem[]) : [];
}

function image(content: Content, key: string): ContentImage | undefined {
  const value = content[key];
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as ContentImage)
    : undefined;
}

interface CompleteCredit {
  provider: string;
  photographerName: string;
  photographerUrl: string;
  providerUrl: string;
}

// Credit is validated as best-effort (see ContentImage) — a model can get
// the shape slightly wrong without invalidating the whole image, so this
// re-checks every field is actually a string before it's ever rendered.
function completeCredit(credit: ContentImage["credit"]): CompleteCredit | undefined {
  if (
    credit &&
    typeof credit.provider === "string" &&
    typeof credit.photographerName === "string" &&
    typeof credit.photographerUrl === "string" &&
    typeof credit.providerUrl === "string"
  ) {
    return credit as CompleteCredit;
  }
  return undefined;
}

function ImageWithCredit({ image: img, className }: { image: ContentImage; className: string }) {
  const el = <img className={className} src={img.src} alt={img.alt} />;
  const credit = completeCredit(img.credit);
  if (!credit) return el;
  return (
    <figure className="pv-image-figure">
      {el}
      <figcaption className="pv-image-credit">
        Photo by{" "}
        <a href={credit.photographerUrl} target="_blank" rel="noreferrer">
          {credit.photographerName}
        </a>{" "}
        on{" "}
        <a href={credit.providerUrl} target="_blank" rel="noreferrer">
          {credit.provider}
        </a>
      </figcaption>
    </figure>
  );
}

export interface SectionComponentProps {
  content: Content;
  editable?: boolean;
  onTextChange?: (path: string, value: string) => void;
}

function SiteHeaderSimple({ content, editable, onTextChange }: SectionComponentProps) {
  const logo = useBrandStore((state) => state.profile.logo);
  const navLinks = list(content, "navLinks");
  const ctaLabel = text(content, "ctaLabel");
  const brandName = text(content, "brandName");
  return (
    <header className="pv-header">
      <span className="pv-header-brand">
        {logo && (
          <img
            src={logo}
            alt={brandName ? `${brandName} logo` : "Logo"}
            className="pv-header-logo"
          />
        )}
        <InlineText value={brandName} path="brandName" editable={editable} onTextChange={onTextChange} />
      </span>
      {navLinks.length > 0 && (
        <nav className="pv-header-nav">
          {navLinks.map((link, i) => (
            <span key={i} className="pv-header-link">
              <InlineText value={link.label ?? ""} path={`navLinks.${i}.label`} editable={editable} onTextChange={onTextChange} />
            </span>
          ))}
        </nav>
      )}
      {ctaLabel && (
        <button type="button" className="pv-button">
          <InlineText value={ctaLabel} path="ctaLabel" editable={editable} onTextChange={onTextChange} />
        </button>
      )}
    </header>
  );
}

function HeroSplitImage({ content, editable, onTextChange }: SectionComponentProps) {
  const img = image(content, "image");
  const ctaLabel = text(content, "ctaLabel");
  return (
    <div className="pv-hero pv-hero-split">
      <div className="pv-hero-copy">
        <h1 className="pv-heading">{richText(content, "headline", editable, onTextChange)}</h1>
        <p className="pv-text">{richText(content, "subhead", editable, onTextChange)}</p>
        {ctaLabel && (
          <button type="button" className="pv-button">
            <InlineText value={ctaLabel} path="ctaLabel" editable={editable} onTextChange={onTextChange} />
          </button>
        )}
      </div>
      {img && (
        <div className="pv-hero-media">
          <ImageWithCredit image={img} className="pv-hero-image" />
        </div>
      )}
    </div>
  );
}

function HeroCenteredPoster({ content, editable, onTextChange }: SectionComponentProps) {
  const ctaLabel = text(content, "ctaLabel");
  return (
    <div className="pv-hero pv-hero-centered">
      <h1 className="pv-heading">{richText(content, "headline", editable, onTextChange)}</h1>
      <p className="pv-text">{richText(content, "subhead", editable, onTextChange)}</p>
      {ctaLabel && (
        <button type="button" className="pv-button">
          <InlineText value={ctaLabel} path="ctaLabel" editable={editable} onTextChange={onTextChange} />
        </button>
      )}
    </div>
  );
}

function SocialProofStatStrip({ content, editable, onTextChange }: SectionComponentProps) {
  return (
    <div className="pv-stat-strip">
      {list(content, "stats").map((stat, i) => (
        <div key={i} className="pv-stat">
          <span className="pv-stat-value"><InlineText value={stat.value ?? ""} path={`stats.${i}.value`} editable={editable} onTextChange={onTextChange} /></span>
          <span className="pv-stat-label"><InlineText value={stat.label ?? ""} path={`stats.${i}.label`} editable={editable} onTextChange={onTextChange} /></span>
        </div>
      ))}
    </div>
  );
}

function ServicesIconGrid({ content, editable, onTextChange }: SectionComponentProps) {
  const heading = text(content, "heading");
  return (
    <div className="pv-services">
      {heading && <h2 className="pv-heading"><InlineText value={heading} path="heading" editable={editable} onTextChange={onTextChange} /></h2>}
      <div className="pv-services-grid">
        {list(content, "items").map((item, i) => (
          <div key={i} className="pv-service-card">
            <h3 className="pv-service-title"><InlineText value={item.title ?? ""} path={`items.${i}.title`} editable={editable} onTextChange={onTextChange} /></h3>
            <p className="pv-text"><InlineText value={item.description ?? ""} path={`items.${i}.description`} editable={editable} onTextChange={onTextChange} /></p>
          </div>
        ))}
      </div>
    </div>
  );
}

function TestimonialsQuote({ content, editable, onTextChange }: SectionComponentProps) {
  const heading = text(content, "heading");
  return (
    <div className="pv-testimonials">
      {heading && <h2 className="pv-heading"><InlineText value={heading} path="heading" editable={editable} onTextChange={onTextChange} /></h2>}
      <div className="pv-testimonials-grid">
        {list(content, "items").map((item, i) => (
          <blockquote key={i} className="pv-testimonial">
            <p className="pv-testimonial-quote">"<InlineText value={item.quote ?? ""} path={`items.${i}.quote`} editable={editable} onTextChange={onTextChange} />"</p>
            <footer className="pv-testimonial-author">
              <InlineText value={item.author ?? ""} path={`items.${i}.author`} editable={editable} onTextChange={onTextChange} />
              {item.role && <>, <InlineText value={item.role} path={`items.${i}.role`} editable={editable} onTextChange={onTextChange} /></>}
            </footer>
          </blockquote>
        ))}
      </div>
    </div>
  );
}

function CtaDarkBand({ content, editable, onTextChange }: SectionComponentProps) {
  return (
    <div className="pv-cta-band">
      <h2 className="pv-heading">{richText(content, "headline", editable, onTextChange)}</h2>
      <p className="pv-text">{richText(content, "subhead", editable, onTextChange)}</p>
      <button type="button" className="pv-button">
        {richText(content, "ctaLabel", editable, onTextChange)}
      </button>
    </div>
  );
}

function FooterSimple({ content, editable, onTextChange }: SectionComponentProps) {
  const logo = useBrandStore((state) => state.profile.logo);
  const companyName = text(content, "companyName");
  const links = list(content, "links");
  return (
    <footer className="pv-footer">
      {logo && (
        <img
          src={logo}
          alt={companyName ? `${companyName} logo` : "Logo"}
          className="pv-footer-logo"
        />
      )}
      <div className="pv-footer-brand"><InlineText value={companyName} path="companyName" editable={editable} onTextChange={onTextChange} /></div>
      <div className="pv-footer-tagline">{richText(content, "tagline", editable, onTextChange)}</div>
      {links.length > 0 && (
        <div className="pv-footer-links">
          {links.map((link, i) => (
            <span key={i} className="pv-footer-link">
              <InlineText value={link.label ?? ""} path={`links.${i}.label`} editable={editable} onTextChange={onTextChange} />
            </span>
          ))}
        </div>
      )}
    </footer>
  );
}

const SECTION_COMPONENTS: Record<string, ComponentType<SectionComponentProps>> = {
  "site-header:simple": SiteHeaderSimple,
  "hero:split-image": HeroSplitImage,
  "hero:centered-poster": HeroCenteredPoster,
  "social-proof:stat-strip": SocialProofStatStrip,
  "services:icon-grid": ServicesIconGrid,
  "testimonials:quote": TestimonialsQuote,
  "cta:dark-band": CtaDarkBand,
  "footer:simple": FooterSimple,
};

export function getSectionComponent(
  kind: SectionKind,
  variant: string,
): ComponentType<SectionComponentProps> | undefined {
  return SECTION_COMPONENTS[`${kind}:${variant}`];
}
