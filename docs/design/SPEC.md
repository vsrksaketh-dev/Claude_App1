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

1. **One memorable thing per screen.** Today: the next item as a large type block. Plan: the week strip. Notes: the shelf. Life: the month number. Learn: the daily lesson. Everything else is quiet.
2. **Numbers and shapes before sentences.** Counts, bars, strips and squares carry information; text only names things.
3. **No decoration.** No pill badges, no boxes inside boxes, no small label above a title, no tinted near-black, no emoji, no em dashes, no orange or coral. Structure comes from space and type size.
4. **Fewest taps.** See the table below; every core job is timed in taps and tested.
5. **Hit areas first.** Every tappable thing is at least 48 by 48 CSS px; nothing tappable overlaps another.
6. **Calm motion.** Only motion that answers a touch: a tick pop, a sheet rise, a row gliding to its place, a view transition between tabs. Nothing animates on its own. All of it under 300 ms and off with reduced motion.

## Tokens

- **Colour (light):** page `#F3F5F7` (mist), surface `#FFFFFF`, ink `#15202B`, muted `#5B6672` (5.9:1 on surface), accent `#0E7C74` (teal, 5.2:1 with white text), accent tint `#DDF1EE`, line-free separation by tone `#E9EDF1`. State: good `#1E8E5A`, warn `#9A6B00` (on a `#FFF3D1` tint, never orange fill), bad `#B3261E`.
- **Colour (dark):** page `#0F1113`, surface `#1A1D20`, ink `#EDF1F4`, muted `#A3ADB7`, accent `#4FD1C5`, accent tint `#173B38`.
- **Data colours** (covers, courses, categories): a fixed set of 8 soft hues in `js/colors.js` and `COVERS`; none orange or coral.
- **Type:** Bricolage Grotesque for titles, numbers and times; Figtree for text and controls. Scale 12 / 14 / 16 / 20 / 28 / 36 / 56 px; line height 1.3 for text, 1.05 for numbers. The hero number on a screen is 56 px.
- **Space:** 4 px base; 8, 12, 16, 24, 32. Screen padding 16. Group gap 16.
- **Radius:** groups 24, controls 14, tick squares 8. No circles and no pills.
- **Elevation:** none on groups; sheets and toasts use one soft shadow `0 10px 30px rgba(21,32,43,.14)`.
- **Motion:** `--ease-spring` for tick, sheet, list glide; 160 ms for fades; views 220 ms; never over 300 ms.
- **Layers:** `--z-page < --z-bar < --z-add < --z-sheet < --z-toast < --z-dialog`.

## Components (Preact, `js/ui/`)

`Screen`, `Group`, `Hero` (big number or time with a one-word caption under it), `Row` (title, optional meta, trailing control), `Tick` (48 px hit area, 24 px square), `Strip` (7 day squares), `Bars` (horizontal), `Columns` (7 day), `Sheet`, `Toast`, `Field`, `IconButton`, `Segmented`, `EmptyState` (one sentence and one action). Each renders real DOM with `data-act` hooks so the existing handlers and tests keep working.

## Screens

| Screen | Layout | Gestures | Core job, taps |
|---|---|---|---|
| Today | Hero: next item as 36 px title with a live countdown in 56 px. Below, the day as rows with a Now line. Then tasks due, then habits as a 7 day strip each. Weather is one line under the date. | Swipe row right to finish, left to snooze. Pull nothing. | Add task: tap add, type or speak, done = **2** (3 with the keyboard). Finish a task = **1**. Tick a habit = **1**. |
| Plan | Week strip of 7 day squares with dots for load; below it the chosen day's list; a switch to the month grid. | Drag a row onto a day square to move it; swipe as on Today. | Reschedule by drag = **1 gesture**; by menu = 3. |
| Notes | Shelf of covers, recent page cards, search. Page: title, editor, format bar above the keyboard. | Long-press a card for the menu. | New page = **1** (the plus in the header), quick jot = **0 extra** (field is always there). |
| Life | Segmented: Habits, Money, Health. Money hero is the month total in 56 px, category bars, 7 day columns. Habits: a strip per habit, streak as a number. Health stays on the phone. | Tap a square in a strip to toggle that day. | Log a spend = **3** (amount, category, done). |
| Learn | News as shelves (one row of story headlines per category, a Listen button per story); Lessons: one lesson in large type, Got it; Cases. | Swipe a shelf sideways. | Hear a story = **1**. Finish the lesson = **1**. |
| Settings, Search, Classes and exams | Plain grouped lists; Search is a full-width field with results grouped by kind. | None. | Find anything = **2** (search icon, type). |

## Tests that enforce this (`tests/layout.cjs`)

At 390 by 844 and 360 by 780, light and dark, reduced motion on and off, on every screen: every visible button, link, input and `[data-act]` is at least 48 by 48 px; no two hit areas overlap; no horizontal scroll; with the keyboard open (simulated through `--kb`) the focused field is inside the viewport; text contrast is at least 4.5 to 1 for every visible text node; screen and sheet transitions take at most 300 ms. The existing smoke, widget and unit tests keep passing throughout.

## Build order

Today, Plan, Notes, Life, Learn, then Settings, Search and Classes and exams. After each: `tests/layout.cjs`, the smoke test, a screenshot in light and dark.
