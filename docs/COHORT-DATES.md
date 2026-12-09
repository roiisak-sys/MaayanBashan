# מועדי המפגשים — where the course dates come from

The advanced course page (`/body-language-advanced-course`) takes its meeting
dates from the CRM, not from the code. This note says which CRM, what happens
when it cannot be reached, and how to tell which of the two the live page used.

## The source of truth

The **מפגשים** editor in the admin — one record per meeting, linked to the
cohort. In Airtable terms, base `appnKmW94PJcSJX6M` (unified Tal Bashan CRM):

| Table | ID | What is read |
| --- | --- | --- |
| מחזורים | `tblsfqLUogFt3AZ5C` | "שיעורים ותוכן" — the cohort's meetings, as links |
| מפגשים | `tblPe5fVi8elvqSnp` | "תאריך שיעור" on each of those meetings |

The advanced cohort is record `recmmoYbDcBkMRAPJ`, named in the course's
frontmatter as `crmRecordId`.

The meetings are followed **by link**, not searched for by cohort name: a
cohort's name is editable and goes stale — this one still reads "ינואר 2027"
for a cohort that starts in February — whereas the links cannot drift.

Reading the actual meeting records, rather than a weekly rule or a typed-out
line, is what makes the gaps come through. The February 2027 cohort skips
24.3 for Purim week, which no "every Wednesday" rule would ever produce.

Everything date-dependent on the page is derived from those dates — the cycle
label ("פברואר–אפריל 2027") in the pill, the OG description, the `/courses`
card and the WhatsApp message; the weekday and the date on each schedule
ticket; the start date in the hero and in the `CourseInstance` structured data.
Moving a meeting means moving it in the מפגשים editor and nothing else.

### Not read by the site

The Maayan base (`appiziy69WzC5SqDK`) has its own `מועדי המפגשים` line on the
course record, and the cohort in `מחזורים` has its own `מתחילה בתאריך`. Neither
is read here. Both are worth keeping correct — the typed line goes out in
payment confirmations — but the meetings are what the page believes.

## The fallback

`src/content/courses/body-language-advanced-course.md` carries the same dates
in its `sessions:` frontmatter. The build uses them whenever the CRM read does
not produce a usable schedule — no `AIRTABLE_PAT`, a non-200 from Airtable, a
cohort with no meetings linked, or a meeting whose date is still blank. A CRM
outage can therefore never fail a deploy or publish a page with no dates on it.

A partial schedule is refused outright: if the cohort has six meetings and only
five carry a date, the page falls back rather than publishing five of them.

**Keep the frontmatter in step with the CRM.** It is only safe as a fallback
for as long as it says the same thing.

## Which one did the live page use?

The page emits an HTML comment near the top of `<body>`:

```html
<!-- cohort dates: crm -->   <!-- read from the meetings in Airtable -->
<!-- cohort dates: cms -->   <!-- fell back to the frontmatter -->
```

```sh
curl -s https://maayanbashan.co.il/body-language-advanced-course/ | grep 'cohort dates'
```

This exists because the fallback renders *identical* dates while it is in step
with the CRM — so a revoked token or a renamed column would otherwise stay
hidden until someone changed a date and the site did not move. If it says `cms`,
the Netlify deploy log carries the reason on a `[cohort]` line.

`AIRTABLE_PAT` must be readable **during the build**, not only by functions (in
Netlify → Environment variables its scope has to include Builds), and it must
reach **both** bases — the unified CRM above, not only the Maayan one.

## Dates change on deploy, not instantly

The read happens while the site builds, because the page is indexed and its
structured data carries the start date — dates fetched in the browser would
reach neither a crawler nor a share preview. The consequence is that editing a
meeting does not change the live page on its own; it takes a new deploy
(Netlify → Deploys → Trigger deploy, or a build hook).

## Code

- `src/lib/cohort.ts` — the build-time read, and the fallback decision.
- `src/lib/cycle.ts` — `cycleLabel`, `weekdayLabel` and the date formatters that
  turn the dates into every string on the page.
