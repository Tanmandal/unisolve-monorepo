"use client";

import { useState, type ReactNode } from "react";
import { joinedSummary, ownerInitials } from "@/lib/owner";
import type { OwnerLinks, OwnerProfile } from "@/lib/types";

interface ProfileHeaderProps {
  owner: OwnerProfile;

  /** How many platforms are set up. Shown as a small stat; hidden when 0. */
  platformCount?: number;
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="profile-header__icon" viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

const PinIcon = () => (
  <Icon>
    <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Z" />
    <circle cx="12" cy="10" r="2.5" />
  </Icon>
);

const BuildingIcon = () => (
  <Icon>
    <path d="M3 21h18M5 21V9l7-4 7 4v12M9 21v-6h6v6M9 11h.01M15 11h.01" />
  </Icon>
);

const LinkIcon = () => (
  <Icon>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </Icon>
);

const StackIcon = () => (
  <Icon>
    <path d="m12 3 9 5-9 5-9-5 9-5ZM3 13l9 5 9-5M3 17.5l9 5 9-5" />
  </Icon>
);

const CalendarIcon = () => (
  <Icon>
    <rect x="3" y="5" width="18" height="16" rx="3" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </Icon>
);

function GithubIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function YoutubeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8ZM9.6 15.6V8.4l6.2 3.6-6.2 3.6Z" />
    </svg>
  );
}

/** The round icon buttons on the right. The portfolio link is a chip next to the details. */
const SOCIAL_LINKS: Array<{ key: keyof OwnerLinks; label: string; icon: ReactNode }> = [
  { key: "github", label: "GitHub", icon: <GithubIcon /> },
  { key: "linkedin", label: "LinkedIn", icon: <span aria-hidden="true">in</span> },
  { key: "youtube", label: "YouTube", icon: <YoutubeIcon /> },
];

/**
 * The owner's public details, drawn straight on the page (no card around them): picture,
 * name, headline, bio, where they are, and links. Every part is optional, so a profile.json
 * with only a name still looks right.
 */
export default function ProfileHeader({ owner, platformCount = 0 }: ProfileHeaderProps) {
  // A broken avatar URL falls back to initials instead of a broken-image icon.
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [failedBanner, setFailedBanner] = useState<string | null>(null);

  const joined = joinedSummary(owner.joined_year, new Date().getFullYear());
  const socials = SOCIAL_LINKS.flatMap(({ key, label, icon }) => {
    const href = owner.links[key];
    return href ? [{ key, label, icon, href }] : [];
  });
  const hasChips = owner.location || owner.organization || owner.links.portfolio;
  const hasTiles = platformCount > 0 || joined !== null;
  const showAvatar = owner.avatar_url !== null && !avatarFailed;
  // Same idea for the banner: a dead link quietly falls back to the default dark header.
  const showBanner = owner.banner_url !== null && owner.banner_url !== failedBanner;

  return (
    <header className={`profile-header${showBanner ? " profile-header--banner" : ""}`}>
      {showBanner ? (
        // Decorative, so no alt text. Plain <img> for the same reason as the avatar. The dark
        // scrim that keeps the text readable is drawn over it in CSS, whatever the image is.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="profile-header__banner"
          src={owner.banner_url ?? undefined}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => setFailedBanner(owner.banner_url)}
        />
      ) : null}

      <div className="profile-header__avatar" aria-hidden={showAvatar ? undefined : true}>
        {showAvatar ? (
          // Plain <img>: the app is a static export, and the URL is any public https image.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={owner.avatar_url ?? undefined}
            alt={owner.name ? `${owner.name}'s picture` : "Profile picture"}
            referrerPolicy="no-referrer"
            onError={() => setAvatarFailed(true)}
          />
        ) : (
          ownerInitials(owner.name ?? owner.username)
        )}
      </div>

      <div className="profile-header__main">
        {owner.name ? <h1 className="profile-header__name">{owner.name}</h1> : null}
        {owner.username ? <span className="profile-header__username">@{owner.username}</span> : null}
        {owner.headline ? <p className="profile-header__headline">{owner.headline}</p> : null}
        {owner.bio ? <p className="profile-header__bio">{owner.bio}</p> : null}
        {hasChips ? (
          <ul className="profile-header__chips">
            {owner.location ? (
              <li className="profile-header__chip">
                <PinIcon />
                {owner.location}
              </li>
            ) : null}
            {owner.organization ? (
              <li className="profile-header__chip">
                <BuildingIcon />
                {owner.organization}
              </li>
            ) : null}
            {owner.links.portfolio ? (
              <li>
                <a
                  className="profile-header__chip profile-header__chip--link"
                  href={owner.links.portfolio}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <LinkIcon />
                  Portfolio
                </a>
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>

      {hasTiles ? (
        <div className="profile-header__tiles">
          {platformCount > 0 ? (
            <div className="profile-header__tile">
              <span className="profile-header__tile-icon">
                <StackIcon />
              </span>
              <div>
                <strong>
                  {platformCount} {platformCount === 1 ? "Platform" : "Platforms"}
                </strong>
                <span>Connected</span>
              </div>
            </div>
          ) : null}
          {joined ? (
            <div className="profile-header__tile">
              <span className="profile-header__tile-icon">
                <CalendarIcon />
              </span>
              <div>
                <strong>{joined.since}</strong>
                <span>{joined.span}</span>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {socials.length > 0 ? (
        <nav className="profile-header__links" aria-label="Profile links">
          {socials.map(({ key, label, icon, href }) => (
            <a
              key={key}
              className="profile-header__link"
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label}
              title={label}
            >
              {icon}
            </a>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
