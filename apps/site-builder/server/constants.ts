export const ONBOARDING_FIELDS = new Set([
  "name", "industryVerticals", "offerings", "audience", "desiredAction",
  "differentiator", "voice", "colorPreference", "styleSignals",
]);

// A single shared search term can't produce visually distinct photos for
// several different slots (e.g. a bento grid's 3-5 cards), so this is a
// bounded multi-round loop, not a single search. Checked only between rounds,
// so a round's tool_calls are always fully answered (never left with an
// unresolved tool_call_id) even if that round pushes slightly past the
// nominal cap.
export const MAX_STOCK_PHOTO_SEARCHES = 6;

export const STOCK_PHOTO_PLANNER_PROMPT = `You are the asset-planning step for a website builder. Decide which image
slots need a real stock photo. Call search_stock_photos once for each distinct
slot, with concrete scene queries and a limit of 3. Never use one generic
query for multiple slots. In particular, if the instruction asks to add or
replace photos in an image bento grid, call the tool once for every bento item
whose image is missing or a placeholder so each cell can receive its own
photo. Do not write a page, prose, or JSON.`;
