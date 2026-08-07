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

  /* social-proof */
  .pv-stat-strip { display: flex; flex-wrap: wrap; gap: 40px; justify-content: center; text-align: center; }
  .pv-stat-value { display: block; font-size: 36px; font-weight: 700; letter-spacing: -0.02em; }
  .pv-stat-label { display: block; font-size: 14px; color: var(--color-content-secondary); margin-top: 4px; }

  /* services */
  .pv-services-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 24px; }
  .pv-service-card { padding: 28px 24px; border-radius: var(--pv-radius, 14px); }
  .pv-service-title { margin: 0 0 8px; }

  /* testimonials */
  .pv-testimonials-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 24px; }
  .pv-testimonial { margin: 0; padding: 28px 24px; border-radius: var(--pv-radius, 14px); }
  .pv-testimonial-quote { font-size: 17px; font-style: italic; margin: 0 0 14px; }
  .pv-testimonial-author { font-size: 14px; color: var(--color-content-secondary); }

  /* cta */
  .pv-cta-band {
    text-align: center;
    background: linear-gradient(155deg, var(--color-surface-strong), color-mix(in srgb, var(--color-surface-strong) 80%, black));
    color: var(--color-content-inverse);
    border-radius: var(--pv-radius, 0px);
    padding: 8px;
  }
  .pv-cta-band .pv-heading { font-size: 36px; }
  .pv-cta-band .pv-text { color: var(--color-content-inverse); opacity: 0.8; }
  .pv-cta-band .pv-button { box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25); }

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
  }
`;
