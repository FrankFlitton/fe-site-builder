import { beforeEach, describe, expect, it } from "vitest";
import { useBrandStore } from "./brandStore";

beforeEach(() => {
  localStorage.clear();
  useBrandStore.setState({
    profile: {},
    onboarding: { status: "not_started", currentStep: 0 },
  });
});

describe("useBrandStore", () => {
  it("setField replaces a field outright, including overwriting an existing value", () => {
    useBrandStore.getState().setField("name", "Fresh Roast");
    useBrandStore.getState().setField("name", "Renamed Co");
    expect(useBrandStore.getState().profile.name).toBe("Renamed Co");
  });

  it("fillMissing only fills fields that are currently unset", () => {
    useBrandStore.getState().setField("name", "Fresh Roast");

    useBrandStore.getState().fillMissing({ name: "Ignored", industry: "coffee shop" });

    const profile = useBrandStore.getState().profile;
    expect(profile.name).toBe("Fresh Roast");
    expect(profile.industry).toBe("coffee shop");
  });

  it("fillMissing ignores undefined values in the patch", () => {
    useBrandStore.getState().fillMissing({ name: undefined, industry: "coffee shop" });
    const profile = useBrandStore.getState().profile;
    expect(profile.name).toBeUndefined();
    expect(profile.industry).toBe("coffee shop");
  });

  it("persists to localStorage", () => {
    useBrandStore.getState().setField("name", "Fresh Roast");
    const raw = localStorage.getItem("fe-site-builder.brand");
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!).state.profile.name).toBe("Fresh Roast");
  });

  it("immediately saves a normalized onboarding answer and advances independently of sessions", () => {
    useBrandStore.getState().saveOnboardingField("industryVerticals", ["coffee", "hospitality"]);
    useBrandStore.getState().advanceOnboarding(9);

    expect(useBrandStore.getState().profile.industryVerticals).toEqual(["coffee", "hospitality"]);
    expect(useBrandStore.getState().onboarding).toMatchObject({
      status: "in_progress",
      currentStep: 1,
      lastSavedField: "industryVerticals",
    });
    expect(JSON.parse(localStorage.getItem("fe-site-builder.brand")!).state.profile.industryVerticals).toEqual(["coffee", "hospitality"]);
  });

  it("keeps raw input with a non-blocking cleanup notice when cleanup fails", () => {
    useBrandStore.getState().saveOnboardingField(
      "voice",
      "warm but not too polished",
      "We saved your original answer because it could not be cleaned right now.",
    );

    expect(useBrandStore.getState().profile.voice).toBe("warm but not too polished");
    expect(useBrandStore.getState().onboarding.cleanupNotice).toMatch(/original answer/);
  });

  it("supports skip and finish controls", () => {
    useBrandStore.getState().skipOnboardingStep(9);
    expect(useBrandStore.getState().onboarding).toMatchObject({ status: "in_progress", currentStep: 1 });
    useBrandStore.getState().finishOnboarding();
    expect(useBrandStore.getState().onboarding.status).toBe("complete");
  });

  it("moves from discovery to approval before setup is complete", () => {
    for (let index = 0; index < 9; index += 1) useBrandStore.getState().skipOnboardingStep(9);

    expect(useBrandStore.getState().onboarding).toMatchObject({
      status: "in_progress",
      stage: "approval",
      currentStep: 9,
    });
    useBrandStore.getState().finishOnboarding();
    expect(useBrandStore.getState().onboarding.status).toBe("complete");
  });

  it("preserves a profile on re-entry and clears inferred ownership when edited", () => {
    useBrandStore.getState().saveOnboardingField("voice", "warm and direct", undefined, undefined, true);
    useBrandStore.getState().finishOnboarding();
    useBrandStore.getState().restartOnboarding();
    useBrandStore.getState().setField("voice", "quietly confident");

    expect(useBrandStore.getState().profile.voice).toBe("quietly confident");
    expect(useBrandStore.getState().onboarding).toMatchObject({ status: "in_progress", stage: "discovery" });
    expect(useBrandStore.getState().onboarding.inferredFields ?? []).not.toContain("voice");
  });

  it("adopts the server's business profile when this browser has none of its own", () => {
    useBrandStore.getState().hydrateFromServer({ name: "Gild Beauty Studio", industry: "Hair and beauty salon" });

    expect(useBrandStore.getState().profile).toMatchObject({ name: "Gild Beauty Studio", industry: "Hair and beauty salon" });
    expect(useBrandStore.getState().onboarding.status).toBe("complete");
  });

  it("does not overwrite a profile this browser already has, even a partial in-progress one", () => {
    useBrandStore.getState().setField("name", "Local Draft Co");

    useBrandStore.getState().hydrateFromServer({ name: "Server Business", industry: "Server industry" });

    expect(useBrandStore.getState().profile).toEqual({ name: "Local Draft Co" });
  });

  it("ignores an empty server profile", () => {
    useBrandStore.getState().hydrateFromServer({});

    expect(useBrandStore.getState().profile).toEqual({});
    expect(useBrandStore.getState().onboarding.status).toBe("not_started");
  });

  it("migrates the v1 profile while retaining the storage key", async () => {
    useBrandStore.setState({ profile: {}, onboarding: { status: "complete", currentStep: 9 } });
    localStorage.setItem("fe-site-builder.brand", JSON.stringify({
      state: { profile: { name: "Fresh Roast" } },
      version: 1,
    }));

    await useBrandStore.persist.rehydrate();

    expect(useBrandStore.getState().profile.name).toBe("Fresh Roast");
    expect(useBrandStore.getState().onboarding).toMatchObject({ status: "not_started", currentStep: 0 });
  });
});
