import { formatNumber } from "@/lib/format";
import type { CountEntry, LanguageShare } from "@/lib/unified-analytics";

/** Same family of hues as the rest of the dashboard (violet, amber, orchid, mint, pink). */
const LANGUAGE_COLORS = ["#6f67f0", "#f2a93b", "#b46df0", "#2bb8a3", "#ff5fa8"];

export interface TopicsCardProps {
  topics: CountEntry[];

  /** How many topics to list. */
  limit?: number;

  /** Which platforms the numbers come from, so the card never implies it covers all of them. */
  source?: string | null;
}

/** The most-solved topics as horizontal bars. Renders nothing when no platform gave topics. */
export function TopicsCard({ topics, limit = 5, source = null }: TopicsCardProps) {
  if (topics.length === 0) return null;
  const rows = topics.slice(0, limit);
  const max = Math.max(...rows.map((row) => row.count), 1);

  return (
    <section className="analytics-card" aria-labelledby="topics-title">
      <div className="analytics-card__header">
        <h2 id="topics-title">Top Topics</h2>
        <span>most solved</span>
      </div>

      <ul className="topic-list">
        {rows.map((row) => (
          <li key={row.label} className="topic-row">
            <span className="topic-row__label">{row.label}</span>
            <span className="topic-row__track" aria-hidden="true">
              <span className="topic-row__fill" style={{ width: `${(row.count / max) * 100}%` }} />
            </span>
            <strong className="topic-row__count">{formatNumber(row.count)}</strong>
          </li>
        ))}
      </ul>

      {source ? <p className="analytics-card__note">{source}</p> : null}
    </section>
  );
}

export interface LanguagesCardProps {
  languages: LanguageShare[];
  source?: string | null;
}

/** Share of solved problems by language, as one stacked bar plus a legend. */
export function LanguagesCard({ languages, source = null }: LanguagesCardProps) {
  if (languages.length === 0) return null;

  return (
    <section className="analytics-card" aria-labelledby="languages-title">
      <div className="analytics-card__header">
        <h2 id="languages-title">Languages Used</h2>
        <span>share of solves</span>
      </div>

      <div
        className="difficulty__bar"
        role="img"
        aria-label={languages.map((row) => `${row.label}: ${row.percent}%`).join(", ")}
      >
        {languages.map((row, index) => (
          <span
            key={row.label}
            className="difficulty__segment"
            style={{
              width: `${row.percent}%`,
              background: LANGUAGE_COLORS[index % LANGUAGE_COLORS.length],
            }}
          />
        ))}
      </div>

      <div className="difficulty__legend">
        {languages.map((row, index) => (
          <div key={row.label} className="difficulty__legend-item">
            <span
              className="difficulty__dot"
              style={{ background: LANGUAGE_COLORS[index % LANGUAGE_COLORS.length] }}
              aria-hidden="true"
            />
            <span>{row.label}</span>
            <strong>{row.percent}%</strong>
          </div>
        ))}
      </div>

      {source ? <p className="analytics-card__note">{source}</p> : null}
    </section>
  );
}
