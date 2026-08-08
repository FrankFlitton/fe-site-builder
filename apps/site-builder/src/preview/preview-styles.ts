/**
 * Base stylesheet for the sandboxed preview. Deliberately not Tailwind —
 * the whole point of the shadow boundary is that the generated site
 * doesn't depend on (or leak into) the builder's utility classes.
 *
 * Colors come from resolved CSS custom properties set inline per section
 * (see themeStyle.ts) — a section's theme override is already merged into
 * real hex values before it reaches here, not looked up from an enum.
 * The remaining theme fields (space/shape/typography/motion/image
 * treatment) stay enum-driven data-attribute selectors below.
 *
 * Typography uses self-hosted variable fonts loaded by the builder shell.
 * Font loading is a document-level browser resource, not scoped by the
 * shadow boundary, so a shadow root can use a font-face registered by the
 * outer document even though it can't see its CSS rules.
 */
/**
 * Duration of the `[data-changed]` flash below, in ms. Exported so the
 * component that sets/clears the attribute (Builder.tsx) can time its
 * cleanup `setTimeout` to match the CSS animation instead of duplicating
 * the number.
 */
export const SECTION_CHANGE_HIGHLIGHT_MS = 1400;

export const previewBaseStyles = `
  :host {
    all: initial;
    display: block;
    font-family: 'Geist Variable', system-ui, -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .shadow-preview-root, .pv-page {
    display: block;
    background: var(--color-canvas, #ffffff);
  }
  .pv-page * {
    box-sizing: border-box;
  }

  .pv-section {
    position: relative;
    background: var(--color-surface-default, #ffffff);
    color: var(--color-content-primary, #111827);
    padding: var(--pv-section-padding, 56px 40px);
  }
  .pv-section:nth-of-type(even) {
    background: var(--color-surface-subdued, #f8fafc);
  }
  /* Header/footer are chrome, not content — they own their own compact
     padding, so the generic section padding would otherwise double up. */
  .pv-section:has(.pv-header),
  .pv-section:has(.pv-footer) {
    padding: 0;
    background: transparent;
  }
  .pv-section[data-space="compact"] { --pv-section-padding: 28px 20px; }
  .pv-section[data-space="comfortable"] { --pv-section-padding: 56px 40px; }
  .pv-section[data-space="generous"] { --pv-section-padding: 96px 48px; }

  .pv-section[data-radius="square"] { --pv-radius: 0px; }
  .pv-section[data-radius="soft"] { --pv-radius: 14px; }
  .pv-section[data-radius="pill"] { --pv-radius: 999px; }

  .pv-service-card, .pv-testimonial {
    background: var(--color-surface-default, #ffffff);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -12px rgba(15, 23, 42, 0.12);
    transition: transform 200ms ease, box-shadow 200ms ease;
  }
  .pv-section[data-border="none"] .pv-service-card,
  .pv-section[data-border="none"] .pv-testimonial { border: none; }
  .pv-section[data-border="subtle"] .pv-service-card,
  .pv-section[data-border="subtle"] .pv-testimonial { border: 1px solid color-mix(in srgb, var(--color-content-primary) 8%, transparent); }
  .pv-section[data-border="strong"] .pv-service-card,
  .pv-section[data-border="strong"] .pv-testimonial { border: 2px solid var(--color-content-primary); }

  .pv-section[data-motion="subtle"] .pv-service-card:hover,
  .pv-section[data-motion="subtle"] .pv-testimonial:hover {
    transform: translateY(-3px);
    box-shadow: 0 4px 8px rgba(15, 23, 42, 0.05), 0 16px 32px -12px rgba(15, 23, 42, 0.18);
  }

  /* Fraunces + DM Sans is the expressive-editorial / quiet-reading pairing
     used for the editorial option. Other modes keep that readable body face
     while changing the display voice, so body copy is never just a fallback. */
  .pv-section { font-family: var(--pv-body-font, 'DM Sans Variable'), system-ui, sans-serif; }
  .pv-section[data-typography="display"] { --pv-heading-font: 'Fraunces Variable'; --pv-body-font: 'DM Sans Variable'; }
  .pv-section[data-typography="editorial"] { --pv-heading-font: 'Fraunces Variable'; --pv-body-font: 'DM Sans Variable'; }
  .pv-section[data-typography="technical"] { --pv-heading-font: 'Geist Variable'; --pv-body-font: 'DM Sans Variable'; }
  .pv-section .pv-heading { font-family: var(--pv-heading-font, 'Geist Variable'), system-ui, sans-serif; }
  .pv-section[data-typography="display"] .pv-heading { font-weight: 720; letter-spacing: -0.04em; font-variation-settings: 'opsz' 72, 'SOFT' 0; }
  .pv-section[data-typography="editorial"] .pv-heading { font-weight: 520; letter-spacing: -0.02em; font-variation-settings: 'opsz' 72, 'SOFT' 40; }
  .pv-section[data-typography="technical"] .pv-heading { font-weight: 700; letter-spacing: -0.02em; }

  .pv-section[data-changed] {
    animation: pv-section-flash ${SECTION_CHANGE_HIGHLIGHT_MS}ms ease-out;
  }
  @keyframes pv-section-flash {
    0% {
      outline: 3px solid #f59e0b;
      outline-offset: 4px;
      box-shadow: 0 0 0 6px color-mix(in srgb, #f59e0b 20%, transparent);
    }
    100% {
      outline-color: transparent;
      box-shadow: 0 0 0 0 transparent;
    }
  }

  .pv-inline-editor {
    cursor: text;
    border-radius: 3px;
    outline: 1px dashed color-mix(in srgb, currentColor 35%, transparent);
    outline-offset: 3px;
  }
  .pv-inline-editor:focus {
    outline: 2px solid var(--color-action-primary, #4b5563);
    background: color-mix(in srgb, var(--color-action-primary, #4b5563) 9%, transparent);
  }

  .pv-section[data-motion="subtle"] .pv-button { transition: transform 150ms ease, box-shadow 150ms ease; }
  .pv-section[data-motion="subtle"] .pv-button:hover { transform: translateY(-2px); }

  .pv-section[data-image-treatment="monochrome"] img { filter: grayscale(1); }
  .pv-section[data-image-treatment="warm"] img { filter: sepia(0.15) saturate(1.1); }
  .pv-section[data-image-treatment="duotone"] img { filter: grayscale(1) sepia(0.4); }

  .pv-heading {
    font-size: 40px;
    font-weight: 650;
    letter-spacing: -0.02em;
    margin: 0 0 16px;
    line-height: 1.1;
  }
  h1.pv-heading { font-size: 52px; }
  h3.pv-heading, .pv-service-title { font-size: 19px; font-weight: 600; letter-spacing: -0.01em; }
  .pv-text {
    font-size: 17px;
    line-height: 1.65;
    margin: 0 0 16px;
    color: var(--color-content-secondary, #4b5563);
  }

  .pv-button {
    font-family: inherit;
    background: var(--color-action-primary, #4b5563);
    color: var(--color-action-primary-text, #fff);
    border: none;
    border-radius: var(--pv-radius, 10px);
    padding: 13px 26px;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
    cursor: pointer;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06), 0 6px 16px -4px color-mix(in srgb, var(--color-action-primary, #4b5563) 45%, transparent);
  }

  .pv-image-figure { margin: 0; }
  .pv-image-credit { color: inherit; font-size: 12px; line-height: 1.4; margin-top: 8px; opacity: 0.65; }
  .pv-image-credit a { color: inherit; }

  /* site-header */
  .pv-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 18px var(--pv-section-padding, 40px);
    background: color-mix(in srgb, var(--color-surface-default, #fff) 92%, transparent);
    backdrop-filter: blur(8px);
    border-bottom: 1px solid color-mix(in srgb, var(--color-content-primary) 8%, transparent);
    position: sticky;
    top: 0;
    z-index: 10;
  }
  .pv-header-brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 19px; letter-spacing: -0.01em; }
  .pv-header-logo { height: 28px; max-width: 160px; width: auto; display: block; object-fit: contain; }
  .pv-header-nav { display: flex; gap: 24px; }
  .pv-header-link { font-size: 14px; font-weight: 500; color: var(--color-content-secondary); }

  /* hero */
  .pv-hero-split {
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
    align-items: center;
    gap: clamp(32px, 5vw, 80px);
    max-width: 1280px;
    min-height: min(640px, 68vh);
    margin: 0 auto;
  }
  .pv-hero-copy { min-width: 0; max-width: 540px; }
  .pv-hero-copy .pv-heading {
    margin-bottom: 24px;
    text-wrap: balance;
  }
  .pv-hero-copy .pv-text {
    max-width: 32rem;
    margin-bottom: 28px;
  }
  .pv-hero-media { min-width: 0; width: 100%; }
  .pv-hero-media .pv-image-figure { width: 100%; }
  .pv-hero-image {
    aspect-ratio: 4 / 3;
    width: 100%;
    border-radius: var(--pv-radius, 14px);
    display: block;
    object-fit: cover;
    box-shadow: 0 8px 16px rgba(15, 23, 42, 0.06), 0 24px 48px -16px rgba(15, 23, 42, 0.22);
  }
  .pv-hero-centered { text-align: center; max-width: 680px; margin: 0 auto; }
  .pv-hero-offset { position: relative; min-height: 560px; max-width: 1280px; margin: 0 auto; display: flex; align-items: flex-end; }
  .pv-hero-offset .pv-image-figure { position: absolute; inset: 0 0 0 14%; margin: 0; }
  .pv-hero-offset-image { width: 100%; height: 100%; display: block; object-fit: cover; border-radius: var(--pv-radius, 14px); }
  .pv-hero-offset-copy { position: relative; z-index: 1; width: min(540px, 92%); margin: 0 0 40px; padding: 40px; background: var(--color-surface-default); border-radius: 0 var(--pv-radius, 14px) var(--pv-radius, 14px) 0; box-shadow: 0 20px 48px -24px rgba(15, 23, 42, 0.35); }
  .pv-hero-offset-copy .pv-heading { font-size: clamp(40px, 5vw, 64px); }
  .pv-hero-backdrop { position: relative; isolation: isolate; min-height: min(680px, 74vh); display: grid; place-items: center; overflow: hidden; border-radius: var(--pv-radius, 14px); color: #fff; text-align: center; }
  .pv-hero-backdrop .pv-image-figure { position: absolute; inset: 0; margin: 0; z-index: -2; }
  .pv-hero-backdrop-image { width: 100%; height: 100%; display: block; object-fit: cover; }
  .pv-hero-backdrop-scrim { position: absolute; inset: 0; z-index: -1; background: linear-gradient(120deg, rgba(9, 12, 18, 0.78), rgba(9, 12, 18, 0.28)); }
  .pv-hero-backdrop-copy { width: min(760px, 90%); padding: 48px 0; }
  .pv-hero-backdrop-copy .pv-heading { color: inherit; font-size: clamp(46px, 7vw, 82px); margin-bottom: 20px; }
  .pv-hero-backdrop-copy .pv-text { color: inherit; opacity: 0.88; max-width: 600px; margin: 0 auto 28px; }

  /* social-proof */
  .pv-stat-strip { display: flex; flex-wrap: wrap; gap: 40px; justify-content: center; text-align: center; }
  .pv-stat-value { display: block; font-size: 36px; font-weight: 700; letter-spacing: -0.02em; }
  .pv-stat-label { display: block; font-size: 14px; color: var(--color-content-secondary); margin-top: 4px; }

  /* services */
  .pv-services-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 24px; }
  .pv-service-card { padding: 28px 24px; border-radius: var(--pv-radius, 14px); }
  .pv-service-title { margin: 0 0 8px; }
  .pv-service-icon { width: 28px; height: 28px; margin-bottom: 18px; color: var(--color-action-primary); }
  .pv-services-list { max-width: 980px; margin: 0 auto; }
  .pv-services-list > .pv-heading { max-width: 560px; margin-bottom: 40px; }
  .pv-service-row { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 24px; padding: 28px 0; border-top: 1px solid color-mix(in srgb, var(--color-content-primary) 16%, transparent); }
  .pv-service-row:last-child { border-bottom: 1px solid color-mix(in srgb, var(--color-content-primary) 16%, transparent); }
  .pv-service-number { font-size: 13px; font-weight: 700; color: var(--color-content-secondary); letter-spacing: 0.08em; }
  .pv-service-row .pv-service-title { font-size: 28px; margin-bottom: 6px; }
  .pv-service-row .pv-text { margin: 0; max-width: 600px; }
  .pv-service-row .pv-service-icon { float: right; margin: 0; width: 30px; height: 30px; }
  .pv-services-bento { max-width: 1180px; margin: 0 auto; }
  .pv-services-bento > .pv-heading { max-width: 680px; margin-bottom: 32px; }
  .pv-bento-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: 190px; gap: 16px; }
  .pv-bento-card { position: relative; isolation: isolate; overflow: hidden; border-radius: var(--pv-radius, 14px); background: var(--color-surface-strong); color: var(--color-content-inverse); }
  .pv-bento-card:nth-child(1) { grid-column: span 2; grid-row: span 2; }
  .pv-bento-card:nth-child(2) { grid-column: span 2; }
  .pv-bento-card:nth-child(3) { grid-column: span 2; }
  .pv-bento-card .pv-image-figure { position: absolute; inset: 0; z-index: -2; margin: 0; }
  .pv-bento-image { width: 100%; height: 100%; display: block; object-fit: cover; }
  .pv-bento-card:has(.pv-bento-image)::after { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(180deg, transparent 18%, rgba(9, 12, 18, 0.86) 100%); }
  .pv-bento-copy { position: absolute; inset: auto 0 0; padding: 24px; }
  .pv-bento-copy .pv-service-title { font-size: 23px; margin: 0 0 4px; color: inherit; }
  .pv-bento-copy .pv-text { margin: 0; color: inherit; font-size: 15px; line-height: 1.45; opacity: 0.86; }
  .pv-bento-copy .pv-service-icon { color: inherit; margin-bottom: 12px; }

  /* testimonials */
  .pv-testimonials-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 24px; }
  .pv-testimonial { margin: 0; padding: 28px 24px; border-radius: var(--pv-radius, 14px); }
  .pv-testimonial-quote { font-size: 17px; font-style: italic; margin: 0 0 14px; }
  .pv-testimonial-author { font-size: 14px; color: var(--color-content-secondary); }
  .pv-testimonial-spotlight { max-width: 940px; margin: 0 auto; text-align: center; padding: 28px 0; }
  .pv-eyebrow { display: inline-block; margin-bottom: 18px; font-size: 13px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--color-content-secondary); }
  .pv-testimonial-spotlight blockquote { margin: 0; }
  .pv-testimonial-spotlight blockquote p { margin: 0 0 22px; font-family: var(--pv-heading-font, 'Geist Variable'), serif; font-size: clamp(28px, 4vw, 48px); line-height: 1.16; letter-spacing: -0.03em; }
  .pv-testimonial-spotlight footer { font-size: 15px; color: var(--color-content-secondary); }

  /* cta */
  .pv-section:has(.pv-cta-band), .pv-section:has(.pv-cta-split) { padding-top: 32px; padding-bottom: 32px; }
  .pv-cta-band {
    display: grid;
    justify-items: center;
    gap: 18px;
    text-align: center;
    background: linear-gradient(155deg, var(--color-surface-strong), color-mix(in srgb, var(--color-surface-strong) 80%, black));
    color: var(--color-content-inverse);
    border-radius: var(--pv-radius, 0px);
    padding: clamp(38px, 5vw, 64px) clamp(24px, 6vw, 88px);
  }
  .pv-cta-band .pv-heading { font-size: 36px; margin: 0; }
  .pv-cta-band .pv-text { color: var(--color-content-inverse); opacity: 0.8; margin: 0; }
  .pv-cta-band .pv-button { box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25); }
  .pv-cta-split { display: flex; align-items: center; justify-content: space-between; gap: 40px; padding: clamp(32px, 5vw, 64px); border-radius: var(--pv-radius, 14px); background: var(--color-surface-subdued); }
  .pv-cta-split > div { max-width: 680px; }
  .pv-cta-split .pv-heading, .pv-cta-split .pv-text { margin: 0; }
  .pv-cta-split .pv-text { margin-top: 10px; }
  .pv-cta-split .pv-button { flex: none; white-space: nowrap; }

  /* footer */
  .pv-footer { text-align: center; border-top: 1px solid color-mix(in srgb, var(--color-content-primary) 8%, transparent); }
  .pv-footer-logo { height: 32px; max-width: 160px; width: auto; display: block; object-fit: contain; margin: 0 auto 8px; }
  .pv-footer-brand { font-weight: 700; margin-bottom: 4px; }
  .pv-footer-tagline { color: var(--color-content-secondary); font-size: 14px; margin-bottom: 12px; }
  .pv-footer-links { display: flex; gap: 20px; justify-content: center; font-size: 14px; color: var(--color-content-secondary); }

  .pv-unknown-section { padding: 16px; border: 1px dashed currentColor; opacity: 0.6; }

  @media (max-width: 720px) {
    .pv-section { padding: 40px 24px; }
    .pv-section[data-space="compact"] { --pv-section-padding: 24px 20px; }
    .pv-section[data-space="comfortable"] { --pv-section-padding: 40px 24px; }
    .pv-section[data-space="generous"] { --pv-section-padding: 56px 24px; }

    .pv-header { padding: 15px var(--pv-section-padding, 24px); }
    .pv-header-nav { display: none; }
    .pv-header-brand { font-size: 17px; }
    .pv-header .pv-button { padding: 10px 16px; font-size: 14px; }

    h1.pv-heading { font-size: clamp(42px, 13vw, 60px); }
    .pv-hero-split {
      grid-template-columns: 1fr;
      gap: 36px;
      min-height: 0;
    }
    .pv-hero-media { max-width: 620px; }
    .pv-hero-image { aspect-ratio: 4 / 3; }
    .pv-hero-offset { min-height: 520px; }
    .pv-hero-offset .pv-image-figure { left: 0; }
    .pv-hero-offset-copy { padding: 28px 24px; margin-bottom: 20px; }
    .pv-service-row { grid-template-columns: 52px minmax(0, 1fr); gap: 16px; }
    .pv-bento-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 190px; }
    .pv-bento-card:nth-child(n) { grid-column: span 1; grid-row: span 1; }
    .pv-bento-card:first-child { grid-column: span 2; }
    .pv-cta-split { align-items: flex-start; flex-direction: column; gap: 24px; }
  }
`;
