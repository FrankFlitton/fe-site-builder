# Persisted Business Onboarding & Marketing Brief

## Shared business profile

The browser keeps one shared business profile under the existing
`fe-site-builder.brand` local-storage key. It is deliberately separate from
site sessions: every new site can use the profile as generation context, but
no session stores a copy of it.

All profile fields are optional. In addition to the existing identity fields,
the profile may include industry verticals, offerings, a differentiator, a
colour preference, and visual-style signals. The persisted brand store also
keeps onboarding status (`not_started`, `in_progress`, or `complete`) and the
current optional step. Versioned migration preserves profiles written by the
previous store version.

The Brand identity route remains the owner-facing editor for every saved
value, including onboarding answers.

## First-run onboarding

An empty chat shows the guided setup until onboarding is complete. It asks one
optional question at a time for business name, industry verticals, offerings,
audience, desired action, differentiator, voice, colour preference, and visual
style. It uses its own persistent form, including supported-browser voice
input, instead of the page-generation composer.

Submitting an answer calls a dedicated cleanup request. The form remains
visible with a saving state while cleanup runs. The request returns the
structured, normalised value for the active profile field and may return
conservative, editable guesses for later fields when the saved context clearly
supports them. The client validates the result before saving it immediately
and advancing to the next step. It never creates a chat message or a page
section. If cleanup fails or is invalid, the original answer is saved instead
and a non-blocking notice explains why. Every step has Skip and Finish setup
controls.

## Marketing prompt builder

After setup, any empty site chat presents nine accessible, icon-led starters:
Promotion, Seasonal campaign, Special offer, Event, Referral program, Brand
story, Launch, Announcement, and Lead magnet.

Choosing one opens a compact campaign brief in the composer and hides the
ordinary text editor while the brief is being authored. Its campaign
type, goal, offer/event/item, audience, and timing/deadline fields are all
optional. Field changes derive a plain-language landing-page instruction in
the ordinary composer for sending. Selecting a card does not generate a page;
only the normal Send action does. Sending dismisses the transient brief. The
selected type remains editable or can be cleared before sending.

## Generation context

Ordinary page generation continues to receive the compact projection of the
shared profile. The expanded profile fields are included in that projection so
campaign pages and normal pages can use the same business context.
