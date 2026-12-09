// The live cohort's dates, read from the CRM (Airtable) while the site builds.
//
// Why at build time rather than in the browser: this page is indexed, and its
// Course/CourseInstance structured data carries the start date. Dates fetched
// after load would reach neither a crawler nor the HTML a share preview reads,
// so they are baked in instead. The trade-off is that changing a date in the
// CRM shows up on the next deploy, not instantly — see docs/COHORT-DATES.md.
//
// Nothing here is allowed to break a deploy. A missing token, a CRM outage or a
// schedule string that cannot be parsed all return null, and the page falls
// back to the dates in the CMS frontmatter.

import { parseSchedule, sortSessions, type ParsedSchedule } from './cycle';

/** Table "קורסים" in the Maayan Bashan CRM. */
const COURSES_TABLE = 'tblRs8YPVIGTTfbgj';

// Field IDs rather than names: the columns are Hebrew, and renaming one in the
// Airtable UI must not silently empty the schedule on the live site.
const FIELD = {
  /** "תאריך התחלה" — anchors the years the schedule string leaves out. */
  startDate: 'fldlmDDNAYHqN2sMs',
  /** "מועדי המפגשים" — one line, exactly as it is sent to participants. */
  schedule: 'fld5MzWPXqjktM3yR',
};

export interface Cohort {
  /** Chronological meeting dates. Never empty: null is returned instead. */
  sessions: Date[];
  /** The weekday prefix as typed in the CRM, when it carried one. */
  label?: string;
}

interface FetchOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

const nodeEnv = (): Record<string, string | undefined> =>
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

/**
 * Read one cohort's meeting dates from the CRM.
 *
 * Returns null whenever the dates cannot be established with confidence, which
 * the caller must treat as "use the CMS dates" rather than "no dates".
 */
export async function fetchCohort(
  recordId: string,
  { env = nodeEnv(), fetchImpl = fetch }: FetchOptions = {}
): Promise<Cohort | null> {
  const token = env.AIRTABLE_PAT || env.AIRTABLE_TOKEN;
  const baseId = env.AIRTABLE_BASE_ID || 'appiziy69WzC5SqDK';

  if (!token) {
    // Expected during local development; the CMS dates stand in.
    console.warn(`[cohort] AIRTABLE_PAT is not set — falling back to the CMS dates for ${recordId}`);
    return null;
  }

  const url = `https://api.airtable.com/v0/${baseId}/${COURSES_TABLE}/${recordId}?returnFieldsByFieldId=true`;

  let payload: { fields?: Record<string, unknown> };
  try {
    const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) {
      console.warn(`[cohort] Airtable responded ${response.status} for ${recordId} — falling back to the CMS dates`);
      return null;
    }
    payload = await response.json();
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.warn(`[cohort] Airtable request failed for ${recordId} (${message}) — falling back to the CMS dates`);
    return null;
  }

  const fields = payload.fields ?? {};
  const rawStart = fields[FIELD.startDate];
  const rawSchedule = fields[FIELD.schedule];

  const anchor = typeof rawStart === 'string' ? new Date(`${rawStart}T00:00:00Z`) : null;
  const parsed: ParsedSchedule = parseSchedule(
    typeof rawSchedule === 'string' ? rawSchedule : null,
    anchor && !Number.isNaN(anchor.valueOf()) ? anchor : null
  );

  if (!parsed.sessions.length) {
    console.warn(
      `[cohort] "מועדי המפגשים" is empty or unparseable for ${recordId} (${JSON.stringify(rawSchedule)}) — falling back to the CMS dates`
    );
    return null;
  }

  return { sessions: sortSessions(parsed.sessions), label: parsed.label };
}
