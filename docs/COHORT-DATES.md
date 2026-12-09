# מועדי המפגשים — where the course dates come from

The advanced course page (`/body-language-advanced-course`) takes its meeting
dates from the CRM, not from the code. This note says how, what happens when
the CRM cannot be reached, and how to tell which of the two the live page used.

## The source of truth

Airtable base `appiziy69WzC5SqDK`, table **קורסים** (`tblRs8YPVIGTTfbgj`),
record `recqLb5JoZHMR2peH` ("קורס שפת גוף מתקדמים"):

| Column | Field ID | Used for |
| --- | --- | --- |
| מועדי המפגשים | `fld5MzWPXqjktM3yR` | the meeting dates themselves |
| תאריך התחלה | `fldlmDDNAYHqN2sMs` | supplies the year the dates above leave out |

`מועדי המפגשים` is one line, written the way it is sent to participants:

```
ימי רביעי, 24.2, 3.3, 10.3, 17.3, 24.3, 31.3
```

Everything date-dependent on the page is derived from it — the cycle label
("פברואר–מרץ 2027") in the pill, the OG description, the `/courses` card and
the WhatsApp message; the weekday and the date on each schedule ticket; the
start date in the hero and in the `CourseInstance` structured data. Moving the
cohort means editing those two columns and nothing else.

### Writing the field

- Dates are `D.M`, comma separated, in chronological order. A date may carry
  its own year (`24.2.27`), which then anchors the ones after it.
- Anything in the list that is not a date is taken as the weekday prefix.
- The year comes from `תאריך התחלה`, and a month number that goes *backwards*
  is read as crossing into the next year — which is what turns
  `25.12, 8.1` into December and then January. **So `תאריך התחלה` has to be set,
  and it has to be the real first meeting.**
- The parser refuses a list it cannot trust rather than guessing: an impossible
  date (`31.2`), a repeat, or dates out of order yield nothing, and the page
  falls back (see below). A typo therefore shows up as stale dates, never as a
  date a year out.

## The fallback

`src/content/courses/body-language-advanced-course.md` carries the same dates in
its `sessions:` frontmatter. The build uses them whenever the CRM read does not
produce a usable schedule — no `AIRTABLE_PAT`, a non-200 from Airtable, an
empty or unparseable `מועדי המפגשים`. A CRM outage can therefore never fail a
deploy or publish a page with no dates on it.

**Keep the frontmatter in step with the CRM.** It is only safe as a fallback for
as long as it says the same thing.

## Which one did the live page use?

The page emits an HTML comment near the top of `<body>`:

```html
<!-- cohort dates: crm -->   <!-- read from Airtable -->
<!-- cohort dates: cms -->   <!-- fell back to the frontmatter -->
```

```sh
curl -s https://maayanbashan.co.il/body-language-advanced-course/ | grep 'cohort dates'
```

This exists because the fallback renders *identical* dates while it is in step
with the CRM — so a revoked token or a renamed column would otherwise stay
hidden until someone changed a date and the site did not move. If it says `cms`,
the Netlify deploy log carries the reason on a `[cohort]` line.

`AIRTABLE_PAT` must be readable **during the build**, not only by functions: in
Netlify → Environment variables, its scope has to include Builds.

## Dates change on deploy, not instantly

The read happens while the site builds, because the page is indexed and its
structured data carries the start date — dates fetched in the browser would
reach neither a crawler nor a share preview. The consequence is that editing
Airtable does not change the live page on its own; it takes a new deploy
(Netlify → Deploys → Trigger deploy, or a build hook).

## Code

- `src/lib/cohort.ts` — the build-time read, and the fallback decision.
- `src/lib/cycle.ts` — `parseSchedule` (the string above → real dates),
  `cycleLabel`, `weekdayLabel`, and the date formatters.
