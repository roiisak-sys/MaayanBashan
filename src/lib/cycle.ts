// Cycle copy is derived from a course's session dates, so opening a new cohort
// means changing the dates and nothing else — every label, heading, schema date
// and WhatsApp message follows from them.
//
// All reads use UTC getters. Frontmatter carries bare `YYYY-MM-DD`, which parses
// to midnight UTC; local getters would roll the day back for anyone building
// west of Greenwich and quietly print the wrong date.

const HE_MONTHS = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];

/** Session order in the CMS is whatever the editor typed; the site needs it chronological. */
export const sortSessions = (sessions: Date[] = []): Date[] =>
  [...sessions].sort((a, b) => a.valueOf() - b.valueOf());

const HE_WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

/** "שישי" — derived rather than assumed, so a weekday cohort prints correctly. */
export const heWeekday = (d: Date): string => HE_WEEKDAYS[d.getUTCDay()];

/** "18.12" — the form used on the schedule tickets. */
export const shortDate = (d: Date): string => `${d.getUTCDate()}.${d.getUTCMonth() + 1}`;

/** "18.12.26" — the compact form used in the hero price tag. */
export const shortDateWithYear = (d: Date): string =>
  `${shortDate(d)}.${String(d.getUTCFullYear()).slice(-2)}`;

/** "2026-12-18" — schema.org expects a plain ISO date, not a timestamp. */
export const isoDate = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * A human label for the cohort, widening only as far as the dates require:
 *   crosses a year  → "דצמבר 2026 – ינואר 2027"
 *   spans months    → "אוקטובר–נובמבר 2026"
 *   single month    → "דצמבר 2026"
 */
export function cycleLabel(sessions: Date[] = []): string {
  const sorted = sortSessions(sessions);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first) return '';

  const firstMonth = HE_MONTHS[first.getUTCMonth()];
  const firstYear = first.getUTCFullYear();
  const lastMonth = HE_MONTHS[last.getUTCMonth()];
  const lastYear = last.getUTCFullYear();

  if (firstYear !== lastYear) return `${firstMonth} ${firstYear} – ${lastMonth} ${lastYear}`;
  if (firstMonth !== lastMonth) return `${firstMonth}–${lastMonth} ${firstYear}`;
  return `${firstMonth} ${firstYear}`;
}

/** What `parseSchedule` makes of the CRM's one-line schedule string. */
export interface ParsedSchedule {
  /** The free-text prefix as typed in the CRM ("ימי רביעי"), when present. */
  label?: string;
  /** Chronological, UTC-midnight dates. Empty when the string cannot be trusted. */
  sessions: Date[];
}

/**
 * Parse the CRM's single-line cohort schedule into real dates.
 *
 *   "ימי רביעי, 24.2, 3.3, 10.3, 17.3, 24.3, 31.3"
 *
 * The field is maintained by hand and carries no years — "8.1" could fall on
 * either side of a new year — so `anchor` (the cohort's start date in the CRM)
 * supplies the year and the sequence is required to run forwards from there:
 *
 *   - the first date resolves to the anchor's year, or the next one if that
 *     would place it more than a fortnight before the cohort starts;
 *   - any later date that would land on or before its predecessor rolls over
 *     into the following year, which is what turns "25.12, 8.1" into
 *     December 2026 followed by January 2027.
 *
 * A date may also carry its own year ("24.2.27"), which then re-anchors
 * everything after it.
 *
 * Anything that cannot be resolved this way yields no sessions at all rather
 * than a guess: the caller falls back to the dates in the CMS, which are stale
 * at worst, where a mis-parsed year would publish a wrong one.
 */
export function parseSchedule(text: string | null | undefined, anchor?: Date | null): ParsedSchedule {
  const parts = String(text ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  const sessions: Date[] = [];
  let label: string | undefined;
  let year = anchor ? anchor.getUTCFullYear() : NaN;
  let previous: Date | undefined;

  // A list may legitimately open a little before the recorded start date; more
  // than this and the first entry is taken to belong to the following year.
  const GRACE_MS = 15 * 24 * 60 * 60 * 1000;

  for (const part of parts) {
    const match = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{2}|\d{4}))?$/.exec(part);
    if (!match) {
      // The only non-date entry the field is meant to carry is the weekday
      // prefix. Keep the first one and ignore the rest.
      if (!label) label = part;
      continue;
    }

    const day = Number(match[1]);
    const month = Number(match[2]);

    if (match[3]) {
      year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
    } else if (!Number.isFinite(year)) {
      // No anchor and no explicit year: the date is unknowable.
      return { label, sessions: [] };
    }

    let date = new Date(Date.UTC(year, month - 1, day));

    // Reject 31.2 and friends outright: Date rolls them into the next month.
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      return { label, sessions: [] };
    }

    if (!match[3]) {
      // A month number going backwards is the only thing read as a new year.
      // Any other date that fails to move forwards — a repeat, a transposed
      // pair — is a typo, and rolling that into next year would publish a date
      // twelve months out; it is refused below instead.
      const rollsOver = previous
        ? month < previous.getUTCMonth() + 1
        : anchor != null && date.valueOf() < anchor.valueOf() - GRACE_MS;

      if (rollsOver) {
        year += 1;
        date = new Date(Date.UTC(year, month - 1, day));
      }
    }

    // Out of order: the string is inconsistent and cannot be trusted.
    if (previous && date.valueOf() <= previous.valueOf()) {
      return { label, sessions: [] };
    }

    previous = date;
    sessions.push(date);
  }

  return { label, sessions };
}

/**
 * "ימי רביעי" — the weekday line for a cohort that meets on one weekday.
 * Returns '' when the dates are spread across different weekdays, so the page
 * omits the line rather than claiming a pattern that is not there.
 */
export function weekdayLabel(sessions: Date[] = []): string {
  if (!sessions.length) return '';
  const days = new Set(sessions.map((d) => d.getUTCDay()));
  return days.size === 1 ? `ימי ${heWeekday(sessions[0])}` : '';
}
