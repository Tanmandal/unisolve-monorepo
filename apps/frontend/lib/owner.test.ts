import { describe, expect, it } from "vitest";
import { joinedSummary, normalizeOwner, ownerInitials } from "./owner";

describe("normalizeOwner", () => {
  it("trims text, keeps safe links and fills missing fields with null", () => {
    const owner = normalizeOwner({
      name: "  Ada Lovelace ",
      headline: "Full Stack Developer",
      joined_year: 2024,
      links: { linkedin: "https://linkedin.com/in/ada" },
    });
    expect(owner).toEqual({
      name: "Ada Lovelace",
      username: null,
      headline: "Full Stack Developer",
      bio: null,
      avatar_url: null,
      banner_url: null,
      location: null,
      organization: null,
      joined_year: 2024,
      links: { github: null, linkedin: "https://linkedin.com/in/ada", youtube: null, portfolio: null },
    });
  });

  it("drops non-http(s) links, avatars and banners", () => {
    const owner = normalizeOwner({
      name: "Ada",
      avatar_url: "javascript:alert(1)",
      banner_url: "data:image/svg+xml,<svg/>",
      links: { github: "data:text/html,x", portfolio: "not a url", youtube: "https://youtu.be/x" },
    });
    expect(owner?.avatar_url).toBeNull();
    expect(owner?.banner_url).toBeNull();
    expect(owner?.links).toEqual({ github: null, linkedin: null, youtube: "https://youtu.be/x", portfolio: null });
  });

  it("keeps a safe banner image URL", () => {
    const owner = normalizeOwner({ name: "Ada", banner_url: " https://example.com/banner.jpg " });
    expect(owner?.banner_url).toBe("https://example.com/banner.jpg");
  });

  it("returns null when there is nothing to show or the input is not an object", () => {
    expect(normalizeOwner(null)).toBeNull();
    expect(normalizeOwner(undefined)).toBeNull();
    expect(normalizeOwner([])).toBeNull();
    expect(normalizeOwner("Ada")).toBeNull();
    expect(normalizeOwner({ name: "  ", bio: "", links: {} })).toBeNull();
  });

  it("ignores a non-integer joined year", () => {
    expect(normalizeOwner({ name: "Ada", joined_year: "2024" })?.joined_year).toBeNull();
    expect(normalizeOwner({ name: "Ada", joined_year: 2024.5 })?.joined_year).toBeNull();
  });
});

describe("ownerInitials", () => {
  it("uses the first and last word", () => {
    expect(ownerInitials("Ada Lovelace")).toBe("AL");
    expect(ownerInitials("Ada Byron Lovelace")).toBe("AL");
  });
  it("handles one word and missing names", () => {
    expect(ownerInitials("ada")).toBe("AD");
    expect(ownerInitials(null)).toBe("?");
    expect(ownerInitials("   ")).toBe("?");
  });
});

describe("joinedSummary", () => {
  it("describes how long ago the year was", () => {
    expect(joinedSummary(2024, 2026)).toEqual({ since: "Joined 2024", span: "2+ years" });
    expect(joinedSummary(2025, 2026)).toEqual({ since: "Joined 2025", span: "1+ year" });
    expect(joinedSummary(2026, 2026)).toEqual({ since: "Joined 2026", span: "This year" });
  });
  it("is null for a missing or future year", () => {
    expect(joinedSummary(null, 2026)).toBeNull();
    expect(joinedSummary(2030, 2026)).toBeNull();
  });
});
