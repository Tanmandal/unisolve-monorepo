import type { OwnerProfile } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Only http(s) links pass, so a `javascript:` URL can never reach an href or src. */
function httpUrl(value: unknown): string | null {
  const candidate = text(value);
  if (candidate === null) return null;
  try {
    const { protocol } = new URL(candidate);
    return protocol === "https:" || protocol === "http:" ? candidate : null;
  } catch {
    return null;
  }
}

/**
 * Turns whatever came from the backend, the profile cache or the Gist's profile.json into a
 * safe OwnerProfile, or null when there is nothing to show. Never throws.
 */
export function normalizeOwner(value: unknown): OwnerProfile | null {
  if (!isRecord(value)) return null;
  const links = isRecord(value.links) ? value.links : {};
  const year =
    typeof value.joined_year === "number" && Number.isInteger(value.joined_year)
      ? value.joined_year
      : null;

  const owner: OwnerProfile = {
    name: text(value.name),
    username: text(value.username),
    headline: text(value.headline),
    bio: text(value.bio),
    avatar_url: httpUrl(value.avatar_url),
    banner_url: httpUrl(value.banner_url),
    location: text(value.location),
    organization: text(value.organization),
    joined_year: year,
    links: {
      github: httpUrl(links.github),
      linkedin: httpUrl(links.linkedin),
      youtube: httpUrl(links.youtube),
      portfolio: httpUrl(links.portfolio),
    },
  };

  const { links: ownerLinks, ...fields } = owner;
  const hasAnything =
    Object.values(fields).some((field) => field !== null) ||
    Object.values(ownerLinks).some((link) => link !== null);
  return hasAnything ? owner : null;
}

/** Up to two capital letters for the avatar placeholder. */
export function ownerInitials(name: string | null): string {
  const words = (name ?? "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.length === 1 ? [...words[0]].slice(0, 2) : [words[0], words[words.length - 1]].map((w) => [...w][0]);
  return letters.join("").toUpperCase();
}

export interface JoinedSummary {
  /** e.g. "Joined 2024" */
  since: string;
  /** e.g. "2+ years" */
  span: string;
}

/** "Joined 2024 / 2+ years". Null when the year is missing or in the future. */
export function joinedSummary(year: number | null, currentYear: number): JoinedSummary | null {
  if (year === null || year > currentYear) return null;
  const years = currentYear - year;
  const span = years === 0 ? "This year" : years === 1 ? "1+ year" : `${years}+ years`;
  return { since: `Joined ${year}`, span };
}
