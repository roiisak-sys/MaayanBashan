// The live cohort's meeting dates, read from the CRM while the site builds.
//
// The dates are the ones in the admin's "מפגשים" editor — one record per
// meeting in the unified Tal Bashan CRM, linked to the cohort. That editor is
// where the schedule is actually maintained, gaps included: the advanced course
// skips Purim week, which no weekly rule would produce.
//
// Why at build time rather than in the browser: this page is indexed, and its
// Course/CourseInstance structured data carries the start date. Dates fetched
// after load would reach neither a crawler nor the HTML a share preview reads,
// so they are baked in instead. The trade-off is that changing a meeting in the
// CRM shows up on the next deploy, not instantly — see docs/COHORT-DATES.md.
//
// Nothing here is allowed to break a deploy. A missing token, an outage or a
// cohort with no meetings on it all return null, and the page falls back to the
// dates in the CMS frontmatter.

import { sortSessions } from './cycle';

/** Unified Tal Bashan CRM — the base the Maayan cohorts were migrated into. */
const BASE_ID = 'appnKmW94PJcSJX6M';

const TABLE = {
  /** "מחזורים" — one record per cohort. */
  cycles: 'tblsfqLUogFt3AZ5C',
  /** "מפגשים" — one record per meeting. */
  meetings: 'tblPe5fVi8elvqSnp',
};

// Field IDs rather than names: the columns are Hebrew, and renaming one in the
// Airtable UI must not silently empty the schedule on the live site.
const FIELD = {
  /** "שיעורים ותוכן" on a cohort — its meetings, as linked record IDs. */
  cycleMeetings: 'fldLN6gRts22vGGc8',
  /** "תאריך שיעור" on a meeting. */
  meetingDate: 'fldd5LEMschcNqRe0',
};

export interface Cohort {
  /** Chronological meeting dates. Never empty: null is returned instead. */
  sessions: Date[];
}

interface FetchOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

const nodeEnv = (): Record<string, string | undefined> =>
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

interface AirtableRecord {
  id: string;
  fields?: Record<string, unknown>;
}

/**
 * Read one cohort's meeting dates from the CRM.
 *
 * `cycleRecordId` is a record in "מחזורים". Its meetings are followed by link
 * rather than queried by name, because a cohort's name is editable and goes
 * stale — this one still reads "ינואר 2027" for a cohort that starts in
 * February.
 *
 * Returns null whenever the dates cannot be established, which the caller must
 * treat as "use the CMS dates" rather than "no dates".
 */
export async function fetchCohort(
  cycleRecordId: string,
  { env = nodeEnv(), fetchImpl = fetch }: FetchOptions = {}
): Promise<Cohort | null> {
  const token = env.AIRTABLE_PAT || env.AIRTABLE_TOKEN;

  if (!token) {
    // Expected during local development; the CMS dates stand in.
    console.warn(`[cohort] AIRTABLE_PAT is not set — falling back to the CMS dates for ${cycleRecordId}`);
    return null;
  }

  const get = async (path: string): Promise<unknown | null> => {
    try {
      const response = await fetchImpl(`https://api.airtable.com/v0/${BASE_ID}/${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        console.warn(`[cohort] Airtable responded ${response.status} for ${path}`);
        return null;
      }
      return await response.json();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      console.warn(`[cohort] Airtable request failed for ${path} (${message})`);
      return null;
    }
  };

  const cycle = (await get(`${TABLE.cycles}/${cycleRecordId}?returnFieldsByFieldId=true`)) as AirtableRecord | null;
  if (!cycle) {
    console.warn(`[cohort] could not read cohort ${cycleRecordId} — falling back to the CMS dates`);
    return null;
  }

  const linked = cycle.fields?.[FIELD.cycleMeetings];
  const meetingIds = Array.isArray(linked) ? linked.filter((id): id is string => typeof id === 'string') : [];

  if (!meetingIds.length) {
    console.warn(`[cohort] cohort ${cycleRecordId} has no meetings on it — falling back to the CMS dates`);
    return null;
  }

  // Matching on RECORD_ID() is the only exact way to select linked records:
  // ARRAYJOIN over a link field yields the linked records' display names, not
  // their IDs. The IDs come from Airtable itself, so quoting them is safe.
  const formula = `OR(${meetingIds.map((id) => `RECORD_ID()='${id}'`).join(',')})`;
  const params = new URLSearchParams({ filterByFormula: formula, returnFieldsByFieldId: 'true' });
  params.append('fields[]', FIELD.meetingDate);

  const page = (await get(`${TABLE.meetings}?${params.toString()}`)) as { records?: AirtableRecord[] } | null;
  if (!page?.records) {
    console.warn(`[cohort] could not read the meetings of ${cycleRecordId} — falling back to the CMS dates`);
    return null;
  }

  const sessions: Date[] = [];
  for (const record of page.records) {
    const raw = record.fields?.[FIELD.meetingDate];
    // A meeting with no date yet is a half-filled row, not a schedule.
    if (typeof raw !== 'string') continue;
    // Bare YYYY-MM-DD, read as midnight UTC to match the CMS dates.
    const date = new Date(`${raw}T00:00:00Z`);
    if (!Number.isNaN(date.valueOf())) sessions.push(date);
  }

  if (sessions.length !== meetingIds.length) {
    console.warn(
      `[cohort] ${cycleRecordId} has ${meetingIds.length} meetings but only ${sessions.length} usable dates — falling back to the CMS dates`
    );
    return null;
  }

  // Airtable returns the linked records in whatever order the query produced.
  return { sessions: sortSessions(sessions) };
}
