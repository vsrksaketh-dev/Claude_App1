# Changelog

Newest first. One line per change, in plain words. The full detail is in `git log`.

## 2 Jan 2027 (rebuilt from the components up)
- **Every screen is new**, built as components on one new stylesheet (the two old ones are gone). Sections sit straight on the page instead of in white boxes, one thing leads each screen, and there is no orange.
- **Today:** the next item in very large type, the whole day as a band of time, habits as tiles that fill.
- **Plan:** hold a task and carry it to a day on a dock that rises under your thumb. The week is seven squares that fill; tap one to see or add to that day alone. The calendar's week is seven bands on one scale.
- **Notes:** covers as thick as their pages, pages drawn as they are, spaces, an archive, people with @, searches you can keep, on this day, folds, suggestions while typing [[, # or @, a line to a task with its date, a note for each class, dictation, twenty earlier versions, Ask Claude, two new templates. Import from Google Keep and Notion. Optional Markdown copy of each page in your Drive (needs the new `docs/sync/Code.gs`).
- **Life:** month total split by colour, seven-day columns for spends, sleep, water, mood and check-ins. This month is compared with the same days of last month.
- **Learn:** news on shelves, with pictures and how many outlets ran a story once the news job next runs with this version; the lesson in large type; Listen on lessons and pages.
- **Settings, Search, Classes and exams, Weekly review** rebuilt to match.
- Fixed: a ticked day in Habits was unreadable; tapping a row right after typing a task could hit the wrong thing.

## 2 Jan 2027 (first pass)
- **Design rebuild, step one.** A written design spec (`docs/design/SPEC.md`), a layout test for phone screens (48 px hit areas, no overlapping taps, contrast, motion under 300 ms, no sideways scroll, keyboard) and a stylesheet that makes every screen meet it. Today is rebuilt as Preact components: the day's name as the title, the next item as a large live countdown, and each habit as a row with its last seven days. Plan, Notes, Life, Learn, Settings, Search and Classes get the same treatment next.
- **Notes as Markdown.** A page's menu has Export as Markdown; Settings > Notes files exports every note in one file and imports .md or .txt files (headings, lists, checks, quotes) as new pages. Bold, highlight, nesting and tables are kept on export. Photos and files are not included.
- **Lessons and more news.** Learn has a Lessons tab: one short idea a day on change, HR models, metrics, HR tech and consulting method, with a Got it tick, a streak, the last six days and Save to notes. The news script reads more sources (NPR, NDTV, Moneycontrol, Wired) and a new Work category (Harvard Business Review, ET HRWorld, MIT Sloan Management Review, McKinsey Insights). Those feed addresses could not be tried from here; the script skips any that fail.
- **App lock.** Settings > App lock sets a PIN (4 to 8 digits). The app asks for it when it opens and when you come back after every time, 1, 5 or 30 minutes away; five wrong tries wait 30 seconds. It hides the screen only: notes are not encrypted and the home screen widgets still show their contents.
- **Earlier versions of a note.** While you write, a page keeps its previous text (one version per ten minutes, the last eight). The page menu has Earlier versions; restoring one keeps the current text as another version.
- **Notes editor is now Tiptap.** Bold, italic, highlight, headings, bullet, number and check lists (nested), quotes, callouts and tables, Undo and Redo on the format bar, and a `/` menu to insert blocks. Pages keep a `doc` plus plain `blocks` so search, tags, links and checklist-to-tasks still work; old pages open unchanged. The editor loads only when a page opens.
- **Folio redesign, from the ground up.** Grey page, white groups, one teal accent; no lines and no circles anywhere (check boxes and buttons are rounded squares). Tasks: composer at the top in plain words with date and time chips. Today: greeting, an "up next" group with a live countdown, rows instead of tiles.
- **Notes is now a library.** Notebooks are book covers on a shelf (choose a colour), pages are thumbnail cards on their own paper (blank, lined, grid, dots), with grid or list, pinned and recent, and a New page tile inside each notebook.
- **Life** has Habits, Money (this month by category, add a spend, who owes whom) and Health (sleep, water, mood; stays on the phone).
- Notes also got page templates (class, meeting, reading, interview prep, weekly review, journal), #tags with a tag row, [[links]] between pages with a Linked from list, and Today's note. Learn stories have a Listen button that uses the phone's voice. Every check box is now a rounded square.
- **Add by voice.** A mic beside the add fields, in the add sheet and on Today and Tasks, and an "Add by voice" icon shortcut (long-press the app icon) open the phone's speech dialog. The words go through the plain-words parser ("Submit the report friday 5pm important"), a message shows what was understood with Undo, and "note ..." saves a note instead.
- **Weather and clocks on Today**, kept small: one quiet line (temperature, sky, high and low, air quality) and a second only if you keep clocks or watch a rate. City, up to four clocks and the currency are in Settings, and a switch turns the whole line off. Free and keyless (Open-Meteo, Frankfurter).
- **Bank spends from PennyWise.** `docs/sync/Code.gs` now accepts PennyWise's webhook (`docs/sync/PENNYWISE.md` has the steps), maps each expense to a category by its words, keeps every raw post on a Raw tab, and the app shows the unclear ones under "What was this?" in Money for a one-tap category.
- **Polish pass.** Segmented controls lose their outer shadow and use a proper raised thumb in dark mode; buttons lose the glow; the mic sits beside Add; Today hides free gaps under an hour; habit history hides until there is some; the lead story is flat teal with readable actions.
- **Sheet sync** (Settings): tasks, spends and who-owes-whom trade changed rows with your own Google Sheet through an Apps Script link (`docs/sync/Code.gs`), so Claude can see and add them.

## 2 Jan 2027 (first pass)
- **New look and structure ("Drift").** New type (Bricolage Grotesque and Figtree), new palette (lavender page, indigo, coral add button), no lines or dividers anywhere, big rounded tonal cards, spring motion. Five tabs: Today, Plan (Tasks and Calendar together), Notes, Learn, Life (habits). One round add button on every tab opens a plain-words capture sheet.
- Today opens with a card for what is on now or next (with a live countdown) and three stat tiles.
- Screens now update in place (Preact shell plus a DOM merge): scroll, typing and focus survive every redraw. Tab changes and a task opening its sheet use view transitions. One layer scale, keyboard aware; buttons at least 48 dp; haptic tick on complete.
- Storage moved to IndexedDB (Dexie) with a localStorage safety copy; search uses MiniSearch; Capacitor 8.
- Build step added (`scripts/build-www.mjs`); tests serve `www/`. Test fixes: fixed clock, timezone.

## 15 Nov 2026
- Docs tidy: README, roadmap and mail rules now match the new automation; the private brief template and sender lists are gone from the repo.
- **News without Claude.** A GitHub Action (`.github/workflows/news.yml`, script `scripts/news.mjs`) reads public RSS feeds at 6 am and 2 pm IST and writes `data/news.json`. Cards that have no "Why it matters" line now hide that line instead of showing an empty one.
- Smoke test no longer fails on Sundays and Mondays, when the weekly review banner shows above the exam banner.
- Mail and calendar automation moved out of Claude: Google Apps Script handles the class timetable and inbox sorting, and two short Claude sweeps (2 pm and 9 pm IST) handle the mail that needs judgment. These scripts are not in this repo because they hold personal sender rules.

## 12 Nov 2026
- Notes: calmer list and editor, page menu lined up with the page edge.
- Widgets: lists scroll on Android 12 and later (Notes included), instead of tap-and-page arrows.

## 5 Nov 2026
- Widgets rebuilt from the ground up: fixed frames, rows drawn in place, direct taps, fail-safe drawing, calendar widget in all four modes.
- v3 look: Paper and Night themes, Inter type, line icons, flat sections, sheets, swipe and long-press.
- Home became the Today timeline with free-slot planning. Classes and exams with revision targets and attendance. Weekly review.
- Natural-language quick add, problem log, state mirrored to a phone file, 14-day reminders, shared links go to read-later.
- Photos and files on notes, Done and Snooze on reminders, Edit in Google Calendar, Notes widget, saved news stories.
- Robustness pass: notes trash and undo, editable and repeating events, app-wide search, daily automatic backups, minute refresh.
- Links as buttons (join class, open document, mail), task times, repeats and reminders.

## 4 Nov 2026
- Notes app with books, pages and blocks. Tasks and Notes became their own tabs.
- Routine: weekly goals, counters, workout types, streaks, nudges.
- Widget layouts: deadline countdown tiles, Next up card, Quick add tiles.
- Settings opens from the three dots at the top right.
- Native calendar refresh for widgets, share-into-app, smarter nudges, News and a consulting casebook in Learn.

## 23 Oct 2026
- Beige and blue theme, scrollable widgets, a calendar widget and Calendar tab, a habits widget, tasks that sink when ticked.

## 12 to 18 Oct 2026
- First Android home-screen widgets (overview, schedule, tasks, news, everything), interactive and size-aware, with tab deep links.
- Home, Track, Learn and Plan reshuffles, tickable attention items that expire, "Mail:" items for undated important emails.
