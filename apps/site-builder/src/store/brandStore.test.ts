import { beforeEach, describe, expect, it } from "vitest";
import { useBrandStore } from "./brandStore";

beforeEach(() => {
  localStorage.clear();
  useBrandStore.setState({ profile: {} });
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
});
