# Daily Driver design spec

Written before the rebuild; the rebuild and `tests/layout.cjs` are measured against it. Reference apps studied for their patterns (from public knowledge, no assets copied): Things 3, TickTick, Todoist (tasks); Bear, Apple Notes, Obsidian, Craft, Google Keep (notes); Axio, PennyWise, Copilot Money (money); Ground News, Particle (news); Duolingo, Imprint, Streaks, Bearable (learning and habits); Material 3 Expressive (Android feel).

## What the reference apps teach, and what we take

| Pattern | Seen in | We do |
|---|---|---|
| One field to add, natural language, a short Undo | Todoist, Things Quick Entry | Add sheet: one field, mic beside it, `js/nlp.js` parses, Undo toast 5 s |
| Swipe right completes, swipe left snoozes | TickTick, Things | Task rows: swipe right done, swipe left snooze (1 h, tomorrow, next week) |
| Today as a timeline with a Now marker | Things 3 Today, Structured | Day list with Now line, next item large |
| Big number, small unit, one chart | Copilot, Axio | Life: month total as the hero, category bars, 7 day columns |
| Library of covers plus recent cards | Apple Notes, Bear, Craft | Notes shelf, already built; pages as thumbnails |
| Streaks that skip unscheduled days | Streaks, Duolingo | Habit row: 7 day strip of squares, streak as a number |
| Headlines grouped by topic, one tap to listen | Particle, Ground News | News shelves by category, Listen on each story |
| Bottom bar of five, one round add | Material 3 Expressive | Kept, with the add button in the accent, never orange |

## Principles

1. **One thing leads each screen.** Today: what is next, as the largest type. Plan: the week, as squares that fill. Notes: the shelf of covers. Life: one number. Learn: one headline or one idea. The rest is quiet.
2. **Numbers and shapes before sentences.** A day is a band of time, a habit is a tile that fills, a month is a bar split by colour. Text names things.
3. **Content sits straight on the page.** No cards around sections, no boxes in boxes, no badges, no small label above a title, no dots joining facts, no emoji, no em dashes, no orange. Only real objects have a surface: a field, a book cover, a page, a tile, a story on a shelf.
4. **Fewest taps.** The table below; the smoke test walks each of these paths.
5. **Hit areas first.** Every tap is at least 48 by 48 px and no two overlap. A tick is a 24 px square inside a 48 px target.
6. **Motion answers a touch.** Nothing moves on its own; nothing takes over 300 ms; all of it stops with reduced motion.

## Tokens (`css/ui.css`, the one stylesheet)

- **Colour, light:** page `#F6F8F9`, surface `#FFFFFF`, tone `#E8EDEF`, ink `#1B2428`, muted `#536067`, accent `#0E7C74`, accent as text `#0A635C`, accent tint `#D3ECE8`. **Dark:** page `#121618`, surface `#1D2326`, tone `#262D31`, ink `#E8EDEF`, muted `#A9B5BA`, accent `#4FD1C5`, tint `#17423E`. The two dark blocks (by phone, by choice) must stay the same.
- **Colour from data:** courses (`js/colors.js`), notebook covers (`COVERS` in `js/notes.js`), spend categories (`CATS` in `js/views/money.jsx`), kinds of calendar item (`--d-*`). None orange, except a course colour that comes from Google Calendar.
- **Type:** Bricolage Grotesque for titles, numbers and times; Figtree for text and controls. 64 (next up), 60 (the number on a screen), 44 (the lesson), 36 (screen title), 21 (section), 16 (text), 14 (details).
- **Space:** 28 between sections, 18 at the sides. **Radius:** 14 controls, 18 tiles, 8 ticks; books are 6 on the spine side and 14 on the other.
- **Motion:** 160 ms for state, 240 ms for movement, 180 ms between tabs, 260 ms for a row growing into its sheet.
- **Layers:** `--z-page < --z-bar < --z-add < --z-sheet < --z-toast < --z-dialog`.

## Components

`js/kit.jsx`: Head, Section, Tabs (which part of a screen), Filters (a quieter row under it), PlanSwitch, Tick, Meta, Links, Field, IconBtn, Empty, and the charts Columns (one per day, today in full colour) and Split (one bar by share). `js/rows.jsx`: TaskRow, DoneRow. Screens are Preact components in `js/views/*.jsx` and `js/sections/settings.jsx`.

## Screens and taps

| Screen | What leads | Mechanics | Core job, taps |
|---|---|---|---|
| Today | The next item and its live countdown, then the day as a band of time | Habit tiles fill on tap; free gaps offer a task; swipe and carry on task rows | Add a task **2** (add, then Add or Enter), by voice **2**, from the icon shortcut **1**. Finish **1**. Habit **1** |
| Plan, tasks | Seven squares that fill with what each day holds | Hold a task and a dock with seven days rises under the thumb: carry it to one. Tap a day to see it alone; what you type then lands on it | Move a task to a day **1 gesture**; tomorrow by swipe **1 swipe and 1 tap** |
| Plan, calendar | Month squares deepen with load; Week is seven bands on one scale; Day is a time grid | Tasks can be carried onto days | See a day **1** |
| Notes, library | Covers with the thickness of their pages, then pages drawn as they are | Spaces, tags, @people, kept searches, on this day, archive, trash | New page **1**. Jot **2** (field, Save) |
| Notes, page | The title on its own paper | `/` for blocks; `[[`, `#` and `@` offer completions above the keyboard; speak; a line becomes a task, with its date | Line to task **1** |
| Life | Check-ins, the month's spend, today's sleep and water | Seven tappable squares a habit; columns for the week; spends split by colour | Log a spend **3** (amount, category, save). Mood **1** |
| Learn | The lead story; today's lesson in large type | Shelves pushed sideways, one per subject; Listen on stories, lessons and pages | Hear a story **1**. Finish the lesson **1** |
| Settings, Search, Classes and exams, Weekly review | State of each setting beside its name; the field; days left; tasks done | Jump row in Settings; results by kind, best first | Find anything **1**, then type |

## Tests that hold this in place

`tests/layout.cjs` builds a full, made-up day and measures 26 screens, tabs and sheets at 390 by 844 and 360 by 780, light and dark, with motion on and off: hit areas, overlaps, sideways scroll, contrast, length of every transition, and the focused field above a 320 px keyboard. `tests/smoke.cjs` walks the paths above.
