# Campus Flow

A semester planner for college students. Drop in a syllabus and it finds the due dates and grading weights, you check them, and your classes, grades and budget end up in one place.

**[Try it live](https://stunning-muffin-b30ee3.netlify.app)**. Choose "See a sample" to look around without an account.

![This week view](docs/week.png)

## What it does

- **Reads a syllabus.** PDF, Word or text. It finds due dates, weekly work and grading weights or points. Nothing is saved until you have checked it.
- **Imports calendars.** Reads `.ics` files from Canvas, Google or Outlook. Importing again moves dates that changed without making copies.
- **Works out grades.** Shows the score you need on what's left to finish with the grade you want.
- **Tracks a monthly budget,** with limits by type.
- **Suggests study days,** spread out before a test and away from your busiest days.
- **Syncs between devices** if you sign in, and opens without a connection.

![Grades view](docs/grades.png)

## How it works

Plain JavaScript modules, HTML and CSS. There is no framework and no build step.

| Part | Where |
| --- | --- |
| Finding dates and weights in a syllabus, using rules rather than AI | `src/lib/syllabus.js` |
| Reading PDF and Word files in the browser | `src/lib/documents.js` |
| Reading and writing calendar files | `src/lib/calendar.js` |
| Grade math | `src/lib/grades.js` |
| Sync between devices | `src/lib/sync-engine.js` |
| Offline copy | `sw.js` |
| Database table and security rules | `db/setup.sql` |

### Sync

Each class, due date and expense is its own small record. To sync, the app compares three copies of each one: what this device has now, what it last agreed on with the server, and what the server has now. That shows which side changed, so edits to different items on two devices are both kept.

If the same item changed in both places, the last device to sync wins. That was a deliberate choice: it is simple to explain, and for a one-person planner it beats asking someone to resolve a conflict.

### Privacy and security

- Syllabus files are read in the browser and never uploaded.
- Database rules (row-level security) let people reach only their own rows. The key in `src/config.js` is Supabase's publishable key, which is meant to be public.
- Text from files is escaped before it is shown, and every field of a pasted backup is checked before it is restored.
- A Content Security Policy in `_headers` allows scripts only from this site.

## Run it

Serve the folder with any static server, then open the address it prints:

```
npx serve
```

Run the tests with Node 22 or later. There is nothing to install:

```
npm test
```

To use your own Supabase project, run `db/setup.sql` in its SQL editor, put your project's address and publishable key in `src/config.js`, and change the Supabase address in `_headers`.

## Known limits

- The syllabus reader works from rules, so unusual layouts can be missed or misread. That is why it always asks you to check. It was tuned on four real syllabi from math, chemistry and statistics classes; the layouts are copied, with made-up content, in `tests/syllabus.test.js`.
- Scanned PDFs have no text to read. Paste the schedule instead.
- Repeating events in calendar files are skipped.
- Very long PDFs can freeze the page for a while.
- Needs a recent browser (Safari 17.5 or later, or a 2024 or newer Chrome, Edge or Firefox).
- There is no password reset yet.
- The font comes from Google Fonts.

## How it was built

I designed and directed this project and built it with AI-assisted development, using Claude. Libraries: [Supabase](https://supabase.com) for accounts and storage, [PDF.js](https://mozilla.github.io/pdf.js/) and [Mammoth](https://github.com/mwilliamson/mammoth.js) for reading files. Hosted on Netlify.

Zachary Wilson, computer science student at Mississippi State University. [LinkedIn](https://www.linkedin.com/in/zachary-wilson-tech/)
