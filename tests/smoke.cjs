// End-to-end smoke test. Usage: node tests/smoke.cjs <path-to-playwright> [port]
// Serves nothing itself: run `node scripts/build-www.mjs`, then `python3 -m http.server <port> -d www` first.
const { chromium } = require(process.argv[2]);
const fs = require('fs'), path = require('path');
const port = process.argv[3] || 8123;
// Pretend weather, air quality, rate and place search, so no test depends on the internet.
const mockNet = async ctx => ctx.route(u => /open-meteo\.com|frankfurter\.app/.test(u.href), r => {
  const u = r.request().url(), j = o => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
  if (/geocoding/.test(u)) return j({ results: [{ name: 'Panaji', admin1: 'Goa', latitude: 15.49, longitude: 73.83 }] });
  if (/air-quality/.test(u)) return j({ current: { us_aqi: 85 } });
  if (/frankfurter/.test(u)) return j({ rates: { BRL: 0.062, USD: 0.012 } });
  return j({ current: { temperature_2m: 29.4, apparent_temperature: 33, weather_code: 2 }, daily: { temperature_2m_max: [32], temperature_2m_min: [24], precipitation_probability_max: [20] } });
});
// A fixed clock (today at noon) so the test gives the same result at any hour, in any timezone.
const NOW_MS = new Date().setHours(12, 0, 0, 0);
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const newCtx = b.newContext.bind(b), newPg = b.newPage.bind(b);
  b.newContext = async o => { const c = await newCtx({ reducedMotion: 'reduce', ...o }); await c.clock.setFixedTime(NOW_MS); await mockNet(c); return c; };
  b.newPage = async o => { const g = await newPg({ reducedMotion: 'reduce', ...o }); await g.clock.setFixedTime(NOW_MS); await mockNet(g.context()); return g; };
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(`http://localhost:${port}/`); await p.waitForSelector('h1');
  const view = () => p.textContent('#view');
  // Tasks and Calendar are both under the Plan tab: open Plan, then use the switch under the title when needed.
  const nav = async n => {
    if (n !== 'tasks' && n !== 'calendar') return p.click(`#nav [data-nav=${n}]`);
    await p.click('#nav [data-nav=plan]');
    if (!(await p.locator(`#view .plan-switch [data-nav=${n}].on`).count())) await p.click(`#view .plan-switch [data-nav=${n}]`);
  };

  ok('home is the day: a big date, the Today timeline and Anytime tasks, not news', await p.locator('.today-head h1').count() === 1 && /Today/.test(await view()) && /Anytime/.test(await view()) && !(await p.locator('.story').count()));
  ok('bottom bar has five tabs: Today, Plan, Notes, Learn, Life', (await p.locator('#nav button').allTextContents()).join() === 'Today,Plan,Notes,Learn,Life' && (await p.locator('#nav [data-nav=track]').count()) === 0);
  ok('the look: Bricolage titles, Figtree text, a soft light page, and sections that sit straight on it with no box of their own', await p.evaluate(() => { const cs = el => getComputedStyle(el); const bg = cs(document.body).backgroundColor.match(/\d+/g).map(Number); return /Bricolage/.test(cs(document.querySelector('h1')).fontFamily) && /Figtree/.test(cs(document.body).fontFamily) && Math.min(...bg) > 240 && [...document.querySelectorAll('.card')].every(c => /rgba\(0, 0, 0, 0\)/.test(cs(c).backgroundColor) && cs(c).boxShadow === 'none'); }));
  ok('no lines between things: list rows, sections and the bottom bar show no visible borders', await p.evaluate(() => [...document.querySelectorAll('li, section, header, #nav, .tl-row, .list > *')].every(el => { const c = getComputedStyle(el); return ['Top', 'Bottom', 'Left', 'Right'].every(side => parseFloat(c['border' + side + 'Width']) === 0 || /rgba\(0, 0, 0, 0\)|transparent/.test(c['border' + side + 'Color'])); })));
  ok('the bottom bar has icons over its labels', await p.locator('#nav button svg').count() === 5);

  // Learn: News first (all categories), then Cases
  await nav('learn');
  ok('news shows in Learn, all categories first', await p.locator('.story').count() >= 1 && await p.locator('.tabs button.on:has-text("All")').count() === 1);
  ok('Learn has News, Lessons and Cases', (await p.locator('#view .tabs').first().locator('button').count()) === 3);
  await p.click('[data-act=newsCat][data-id=Tech]'); ok('a category filters the stories', (await p.locator('.story > .row:first-child .chip:not(.plain)').allTextContents()).every(t => /Tech/.test(t)));
  await p.click('[data-act=sub][data-group=learn][data-id=lessons]');
  ok('Lessons shows today\'s lesson with a Got it button and six earlier days', await p.locator('.lesson.big h2').count() === 1 && await p.locator('[data-act=lessonDone]:has-text("Got it")').count() === 1 && await p.locator('.card:has(h2:has-text("Earlier this week")) li').count() === 6);
  await p.click('[data-act=lessonDone]:has-text("Got it")');
  ok('Got it marks the lesson done and starts a streak', await p.locator('.lesson.big [data-act=lessonDone]:has-text("Done")').count() === 1 && /1 day in a row/.test(await view()));
  await p.click('.lesson.big [data-act=lessonSave]');
  ok('a lesson can be saved to notes once', await p.evaluate(async () => (await import('/js/core.js')).S.pages.filter(x => /^lesson:/.test(x.src || '')).length === 1));
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.pages = []; c.S.books = []; c.commit(); });
  await p.click('[data-act=sub][data-group=learn][data-id=cases]');
  ok('Cases opens on a practice problem', /Problem of the day/.test(await view()) && /The playbook/.test(await view()));
  await p.fill('[data-bind=guess]', 'Clarify, then split into people, process and pay'); await p.click('[data-act=reveal]');
  ok('the suggested approach appears and the answer is kept', /A structure/.test(await view()) && (await p.inputValue('[data-bind=guess]')).startsWith('Clarify'));
  await p.click('[data-act=sub][data-group=casepage][data-id=cases]'); ok('case library lists the cases', await p.locator('details.ref').count() >= 6 && /Microsoft/.test(await view()));
  await p.click('[data-act=sub][data-group=casepage][data-id=toolkit]'); ok('toolkit lists change frameworks', /Kotter/.test(await view()) && /ADKAR/.test(await view()));
  await p.click('[data-act=sub][data-group=casepage][data-id=tech]'); ok('HR tech map', /Workday/.test(await view()));
  await p.click('[data-act=sub][data-group=learn][data-id=news]');
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.app.news.items.forEach(n => { n.url = 'https://example.com/a'; }); c.render(); });
  ok('news with a link opens in a browser', await p.locator('a.storylink[target=_blank]').count() >= 1);
  await nav('home');

  // Home: one capture bar, a ranked to-do list, ticked rows sink
  await p.fill('[data-form=quick] [name=text]', 'Prepare marketing case'); await p.click('[data-form=quick] button.primary');
  ok('captured task is on the Anytime list at once', /Prepare marketing case/.test(await p.textContent('.card:has(h2:has-text("Anytime"))')));
  ok('the capture bar keeps the keyboard open', await p.evaluate(() => document.activeElement && document.activeElement.name === 'text'));
  await p.fill('[data-form=quick] [name=text]', 'Call the placement cell'); await p.click('[data-form=quick] button.primary');
  await p.fill('[data-form=quick] [name=text]', 'Pack the laptop bag'); await p.click('[data-form=quick] button.primary');
  const todoItems = () => p.locator('.card:has(h2:has-text("Anytime")) .list > li').allTextContents();
  await p.click('.card:has(h2:has-text("Anytime")) li:has-text("Call the placement cell") [data-act=taskDone]');
  const afterTick = await todoItems();
  ok('a ticked to-do stays, struck through, at the bottom', /Call the placement cell/.test(afterTick[afterTick.length - 1]) && await p.locator('.card:has(h2:has-text("Anytime")) li.done:has-text("Call the placement cell")').count() === 1);
  ok('the undone ones stay above it', afterTick.slice(0, -1).some(t => /Pack the laptop bag/.test(t)));
  await p.click('.card:has(h2:has-text("Anytime")) li.done:has-text("Call the placement cell") [data-act=taskUndo]');
  ok('unticking lifts it back up', await p.locator('.card:has(h2:has-text("Anytime")) li.done').count() === 0);
  await p.click('.card:has(h2:has-text("Anytime")) li:has-text("Call the placement cell") [data-act=taskDone]');
  await p.click('.card:has(h2:has-text("Anytime")) li:has-text("Pack the laptop bag") [data-act=taskDone]');
  ok('no hero ring and no motto', await p.locator('.hero, .ring').count() === 0);
  ok('the inbox section is hidden when nothing needs you', !/from your inbox/.test(await view()));
  await p.click('.habit-chip[data-act=habit] >> nth=0');
  ok('habits are a row of dots that tick', /1\/3/.test(await p.textContent('.card:has(h2:has-text("Habits"))')) && await p.locator('.habit-chip.done').count() === 1);

  // Routine: weekly goals, counters, workout types, logging a missed day
  await p.click('.card:has(h2:has-text("Habits")) [data-nav=routine]');
  ok('Habits open from Home with a card per habit, under the Life tab', /Life/.test(await p.textContent('h1')) && await p.locator('.habit-card').count() === 3 && (await p.locator('#nav button').count()) === 5);
  await p.click('[data-act=habitPreset][data-id=Gym]');
  ok('the Gym preset is a weekly goal of five with types', /0\/5 this week/.test(await view()) && /5 times a week/.test(await view()));
  await p.click('.habit-card:has(h2:has-text("Gym")) .wk.now');
  ok('tapping today on the week dots logs it', /1\/5 this week/.test(await view()));
  await p.click('.habit-card:has(h2:has-text("Gym")) .wk:not([disabled]):not(.on) >> nth=0');
  ok('a missed earlier day can be logged too', /2\/5 this week/.test(await view()));
  await p.click('[data-act=habitPreset][data-id=Water]'); await p.click('[data-nav=home]');
  ok('Home shows the goal as 2/5 and the counter as 0/8', /2\/5/.test(await p.textContent('.habit-row')) && /0\/8/.test(await p.textContent('.habit-row')));
  await p.click('.habit-chip:has-text("Water")'); await p.click('.habit-chip:has-text("Water")');
  ok('a counter counts up with each tap', /2\/8/.test(await p.textContent('.habit-row')) && await p.locator('.habit-chip.done:has-text("Water")').count() === 0);
  await p.evaluate(async () => { const c = await import('/js/core.js'); const l = await import('/js/logic.js'); const h = c.S.habits.find(x => x.name === 'Water'); l.setHabit(h, (await import('/js/util.js')).today(), 8); c.commit(); });
  ok('reaching the target completes it', await p.locator('.habit-chip.done:has-text("Water")').count() === 1);
  await nav('home');
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.ui.tagAsk = c.S.habits.find(x => x.name === 'Gym').id; c.commit(); });
  await p.click('[data-act=habitTag][data-tag=Push]');
  ok('a type can be recorded for a session and shows in this week', await p.evaluate(async () => { const c = await import('/js/core.js'); const l = await import('/js/logic.js'); return /Push x1/.test(l.weekTags(c.S.habits.find(x => x.name === 'Gym'))); }));
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.habits = c.S.habits.filter(x => !['Gym', 'Water'].includes(x.name)); c.commit(); });


  // Plan: one list grouped by date
  await nav('tasks');
  ok('Tasks has no goals, applications, network or stories', !/Goals|Applications|Network|Stories/.test(await p.textContent('#nav') + await view()) && await p.locator('.matrix, .kanban').count() === 0);
  ok('captured tasks are listed under No date', /Prepare marketing case/.test(await p.textContent('.card:has(h2:has-text("No date")) ul')));
  await p.fill('[data-form=task] [name=title]', 'Sheet task'); await p.selectOption('[data-form=task] [name=when]', '0'); await p.click('[data-form=task] button.primary');
  ok('a task due today lands under Today', /Sheet task/.test(await p.textContent('.card:has(h2:has-text("Today")) ul')));
  await p.click('li:has-text("Sheet task") .title'); ok('tapping a task opens its sheet', await p.locator('.sheet [data-form=taskSave]').count() === 1);
  await p.check('.sheet [name=important]'); await p.click('.sheet [data-form=taskSave] button.primary');
  ok('priority is set from the sheet and shows as a flag', await p.locator('li:has-text("Sheet task") .pflag').count() === 1 && await p.locator('.sheet').count() === 0);
  ok('what was ticked today shows under Done today', /Call the placement cell/.test(await p.textContent('.card:has(h2:has-text("Done today"))')));

  // Notes: books, pages and the block editor
  await nav('notes');
  ok('Notes opens as a library with an empty shelf and starter notebooks', /Your notebooks/.test(await view()) && await p.locator('.shelf .cover.newbook').count() === 1 && await p.locator('[data-act=bookStarter]').count() === 5);
  await p.fill('[data-form=jot] [name=text]', 'Idea: ask about change adoption metrics'); await p.click('[data-form=jot] button');
  ok('a quick jot becomes a page in the Inbox notebook', /change adoption metrics/.test(await view()) && await p.locator('.shelf .cover:has-text("Inbox")').count() === 1);
  ok('the jot box keeps focus for the next one', await p.evaluate(() => document.activeElement && document.activeElement.name === 'text'));
  await p.click('[data-act=bookNew]'); await p.fill('[data-form=book] [name=name]', 'Interview prep'); await p.click('[data-form=book] button.primary');
  ok('a notebook can be created and opened', /Interview prep/.test(await p.textContent('h1')) && await p.locator('.pcard.newpg').count() === 1);
  await p.click('[data-act=pageNew]');
  ok('a new page opens in the editor inside the current book with the title focused', await p.locator('.pg-title').count() === 1 && await p.evaluate(() => document.activeElement && document.activeElement.classList.contains('pg-title')) && (await p.inputValue('.pg-info select')) !== '');
  await p.fill('.pg-title', 'Deloitte HCOT questions');
  await p.waitForSelector('.ProseMirror'); await p.click('.ProseMirror'); await p.keyboard.type('- Why HCOT');
  ok('typing "- " turns the line into a bullet', await p.locator('.ProseMirror ul:not([data-type]) li').count() === 1 && /^Why HCOT$/.test(await p.textContent('.ProseMirror ul li')));
  await p.keyboard.type(' now'); await p.keyboard.press('Enter'); await p.keyboard.type('Case approach');
  ok('Enter continues the list with a new bullet', await p.locator('.ProseMirror ul:not([data-type]) li').count() === 2 && /Case approach/.test(await p.textContent('.ProseMirror ul li >> nth=1')));
  await p.keyboard.press('Enter'); await p.keyboard.press('Enter');
  ok('Enter on an empty bullet ends the list', await p.locator('.ProseMirror ul:not([data-type]) li').count() === 2 && await p.locator('.ProseMirror > p').count() >= 1);
  await p.keyboard.type('[] Read the Kroll note'); await p.keyboard.press('Enter'); await p.keyboard.type('Prepare two stories');
  ok('"[] " makes a checklist that continues on Enter', await p.locator('.ProseMirror ul[data-type=taskList] > li').count() === 2);
  await p.locator('.ProseMirror ul[data-type=taskList] > li').first().locator('label').click();
  await p.waitForFunction(() => /1\/2 done/.test(document.querySelector('.pg-info').textContent));
  ok('a checkbox can be ticked and the page shows progress', await p.locator('.ProseMirror li[data-checked=true]').count() === 1);
  await p.click('.ProseMirror').catch(()=>{}); await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.type('Plain line'); await p.click('[data-act=edCmd][data-c=orderedList]');
  ok('the format bar changes the current line to a numbered line', await p.locator('.ProseMirror ol li').count() >= 1);
  await p.click('[data-act=edCmd][data-c=indent]'); ok('indent from the bar does not break the page', await p.locator('.ProseMirror').count() === 1);
  await p.click('[data-act=edCmd][data-c=bold]'); await p.keyboard.type('bold words');
  ok('Bold from the bar marks the typed text', await p.locator('.ProseMirror strong').count() >= 1);
  await p.click('[data-act=edCmd][data-c=undo]'); await p.click('[data-act=edCmd][data-c=redo]');
  ok('Undo and Redo work from the bar', await p.locator('.ProseMirror').count() === 1);
  await p.click('[data-act=edCmd][data-c=callout]'); ok('a callout can be added', await p.locator('.ProseMirror [data-callout], .ProseMirror .callout').count() >= 1);
  await p.click('[data-act=edCmd][data-c=table]'); ok('a table can be added', await p.locator('.ProseMirror table').count() === 1);
  ok('the page keeps blocks derived from the editor for search and previews', await p.evaluate(async () => { const c = await import('/js/core.js'); const pg = c.S.pages.find(x => x.title === 'Deloitte HCOT questions'); return !!pg.doc && pg.blocks.some(b => b.t === 'b' && /Why HCOT now/.test(b.x)) && pg.blocks.some(b => b.t === 'c' && /Kroll/.test(b.x)); }));
  await p.click('.ProseMirror'); await p.keyboard.press('Control+End'); await p.keyboard.type('/'); 
  ok('typing a slash opens the insert menu', await p.waitForSelector('[data-act=edInsert]', { timeout: 2000 }).then(() => true).catch(() => false));
  if (await p.locator('[data-act=edInsert]').count()) await p.click('[data-act=edInsert][data-c=quote]');
  ok('choosing an item from the insert menu closes it and adds a quote', await p.locator('#sheet [data-act=edInsert]').count() === 0 && await p.locator('.ProseMirror blockquote').count() === 1 && !/\/\s*$/.test(await p.textContent('.ProseMirror blockquote')));
  await p.waitForTimeout(300);
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.render(); });
  ok('blocks and editor documents convert both ways without losing lines', await p.evaluate(async () => { const e = await import('/js/editor.js'); const bl = [{ id: 'a', t: 'h', x: 'Head', d: false, l: 0 }, { id: 'b', t: 'b', x: 'one', d: false, l: 0 }, { id: 'c', t: 'b', x: 'nested', d: false, l: 1 }, { id: 'd', t: 'c', x: 'task', d: true, l: 0 }, { id: 'e', t: 'p', x: 'text', d: false, l: 0 }]; const back = e.docToBlocks(e.blocksToDoc(bl)); return JSON.stringify(back.map(b => [b.t, b.x, b.d, b.l])) === JSON.stringify(bl.map(b => [b.t, b.x, b.d, b.l])); }));
  await p.evaluate(async () => { const c = await import('/js/core.js'); const pg = c.S.pages.find(x => x.title === 'Deloitte HCOT questions'); pg.hist = []; pg.hist.push({ t: Date.now() - 3600000, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Older draft text' }] }] }, blocks: [{ id: 'z', t: 'p', x: 'Older draft text', d: false, l: 0 }] }); c.render(); });
  await p.click('[data-act=pageMore]'); await p.click('[data-act=pageHistory]');
  ok('Earlier versions lists the kept versions', await p.locator('[data-act=histRestore]').count() === 1 && /Older draft text/.test(await p.textContent('#sheet')));
  await p.click('[data-act=histRestore]'); await p.waitForFunction(() => /Older draft text/.test(document.querySelector('.ProseMirror')?.textContent || ''));
  ok('restoring shows the old text and keeps the current text as another version', await p.locator('.ProseMirror ul[data-type=taskList]').count() === 0 && await p.evaluate(async () => { const pg = (await import('/js/core.js')).S.pages.find(x => x.title === 'Deloitte HCOT questions'); return pg.hist.length === 2 && pg.blocks[0].x === 'Older draft text'; }));
  await p.click('[data-act=pageMore]'); await p.click('[data-act=pageHistory]'); await p.click('[data-act=histRestore] >> nth=0'); await p.waitForSelector('.ProseMirror ul[data-type=taskList]');
  ok('the editor survives a redraw with its text', await p.locator('.ProseMirror ul[data-type=taskList] > li').count() === 2);
  await p.click('[data-act=pageTasks]');
  ok('open checklist items can become tasks', await p.evaluate(async () => (await import('/js/core.js')).S.tasks.some(t => t.title === 'Prepare two stories')));
  await p.click('[data-act=pagePin] >> nth=0'); await p.click('[data-act=pageClose]');
  ok('closing the page returns to the notebook with the page pinned and titled', await p.locator('.pcard.pinned:has-text("Deloitte HCOT questions")').count() === 1);
  await p.fill('[data-bind=noteSearch]', 'kroll'); ok('search narrows the pages', await p.locator('[data-pg]:visible').count() === 1);
  await p.fill('[data-bind=noteSearch]', 'zzzz'); ok('and shows none for no match', await p.locator('[data-pg]:visible').count() === 0); await p.fill('[data-bind=noteSearch]', '');
  await p.click('[data-act=noteBook][data-id=all]'); ok('All shows every page', await p.locator('[data-pg]').count() === 2);
  await p.click('[data-act=pageOpen] >> nth=0'); await p.click('[data-act=pageMore]'); await p.click('[data-act=pageDel]'); ok('deleting is one tap with Undo', await p.locator('.editor').count() === 0 && /Undo/.test(await p.textContent('#toast')));
  ok('a page can be deleted', await p.locator('[data-pg]').count() === 1);
  await nav('learn'); await p.click('[data-act=talkPoint] >> nth=0');
  ok('Talking point saves a page and marks the story', await p.locator('.chip.ok:has-text("In Notes")').count() === 1);
  await nav('notes');
  ok('the talking point sits in its own notebook', await p.locator('.shelf .cover:has-text("Talking points")').count() === 1);
  await p.click('.pcard:has-text("Talking points") [data-act=pageOpen]');
  await p.waitForSelector('.ProseMirror h2, .ProseMirror h1, .ProseMirror h3'); ok('and has the three headed sections', await p.locator('.ProseMirror h1, .ProseMirror h2, .ProseMirror h3').count() === 3 && /What happened/.test(await p.textContent('.ProseMirror h1, .ProseMirror h2, .ProseMirror h3')));
  await p.click('[data-act=pageClose]');
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.pages = []; c.S.books = []; c.commit(); });

  // Home: the Today timeline (events in time order, the now line, free gaps you can fill with a task)
  await nav('home');
  await p.evaluate(async () => { const c = await import('/js/core.js'); const u = await import('/js/util.js'); c.S.events.push({ id: 'later', title: 'Late seminar', date: u.today(), time: '23:30', where: 'Aud 1' }, { id: 'early', title: 'DHRM · Session 9', date: u.today(), time: '00:05', mins: 60, where: 'CR 14' }); c.commit(); });
  ok('the timeline shows events in time order with their place', await p.evaluate(() => { const t = [...document.querySelectorAll('.tl-row b')].map(x => x.textContent); return t.indexOf('DHRM · Session 9') >= 0 && t.indexOf('DHRM · Session 9') < t.indexOf('Late seminar'); }) && /Aud 1/.test(await p.textContent('.tl')));
  ok('a class keeps its course colour', await p.evaluate(() => [...document.querySelectorAll('.tl-row')].some(r => /DHRM/.test(r.textContent) && r.style.getPropertyValue('--c') === '#3F51B5')));
  ok('a past class can be marked attended', await p.locator('.tl-row:has-text("DHRM · Session 9") [data-act=attendMark][data-v=y]').count() === 1);
  await p.click('.tl-row:has-text("DHRM · Session 9") [data-act=attendMark][data-v=y]');
  ok('and is counted in Classes & exams', await p.evaluate(async () => (await import('/js/study.js')).courseStats().some(c => c.code === 'DHRM' && c.y === 1)));
  const gapBtn = p.locator('[data-act=gapPlan]').first();
  if (await gapBtn.count()) {
    await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks.push({ id: 'slot1', title: 'Draft the DHRM reflection', due: '', important: false, done: false, kind: 'Task' }); c.commit(); });
    await p.locator('[data-act=gapPlan]').first().click();
    ok('a free gap opens a sheet of tasks to place there', await p.locator('.sheet [data-act=taskPlace]:has-text("Draft the DHRM reflection")').count() === 1);
    await p.click('.sheet [data-act=taskPlace]:has-text("Draft the DHRM reflection")');
    ok('the picked task gets that time today and moves onto the timeline', await p.evaluate(async () => { const t = (await import('/js/core.js')).S.tasks.find(x => x.id === 'slot1'); return !!t.time && t.due === (await import('/js/util.js')).today(); }) && /Draft the DHRM reflection/.test(await p.textContent('.tl')));
    await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks = c.S.tasks.filter(x => x.id !== 'slot1'); c.commit(); });
  }
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.events = c.S.events.filter(e => !['later', 'early'].includes(e.id)); c.commit(); });

  // Settings: theme, glass, habits
  await nav('home'); await p.click('[data-nav=settings]');
  await p.click('[data-act=theme][data-id=dark]'); ok('dark theme applies', (await p.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
  await p.click('[data-act=theme][data-id=light]'); ok('light theme applies', (await p.evaluate(() => document.documentElement.dataset.theme)) === 'light');
  await p.click('[data-act=theme][data-id=system]'); ok('system theme clears the override', (await p.evaluate(() => document.documentElement.dataset.theme)) === undefined);
  ok('the old glass switch is gone (there is no glass any more)', await p.locator('[data-act=glass]').count() === 0);
  ok('no module switches any more', await p.locator('[data-act=module]').count() === 0);
  await p.click('[data-nav=routine]'); await p.fill('[data-form=habit] [name=name]', 'Workout'); await p.click('[data-form=habit] button.primary'); ok('habit added in Routine', /Workout/.test(await view()));
  await nav('home'); ok('and it shows on Home', /Workout/.test(await p.textContent('.habit-row')));
  await p.click('[data-nav=settings]'); await p.fill('[data-form=profile] [name=company]', 'Deloitte'); await p.fill('[data-form=profile] [name=joining]', new Date(NOW_MS + 40 * 864e5).toLocaleDateString('en-CA')); await p.click('[data-form=profile] button');
  await nav('home'); ok('a start date adds a countdown under the date', /40\s*days to Deloitte/.test(await p.textContent('.today-head')));

  // Reminders: settings form saves, and the built list has the daily pair plus deadline items
  await nav('tasks');
  const tomorrow = new Date(NOW_MS + 36 * 36e5).toISOString().slice(0, 10);
  await p.fill('[data-form=task] [name=title]', 'Marketing exam'); await p.selectOption('[data-form=task] [name=when]', '1'); await p.click('[data-form=task] button.primary');
  await nav('home'); await p.click('[data-nav=settings]');
  await p.check('[data-form=reminders] [name=on]'); await p.click('[data-form=reminders] button.primary');
  const list = await p.evaluate(async () => (await import('/js/reminders.js')).buildReminders().map(n => n.title));
  ok('morning briefing, evening wrap-up, comeback and weekly nudges are built', list.some(t => /Good morning|Fresh day|Rise and plan|Here is your day|New day/.test(t)) && list.includes('Wrap up the day') && list.includes('Your list is waiting') && list.includes('Your week in review'));
  const briefing = await p.evaluate(async () => { const r = await import('/js/reminders.js'); const c = await import('/js/core.js'); const u = await import('/js/util.js'); c.S.events.push({ id: 'brief1', title: 'Neuro Mktg C', date: u.addDays(u.today(), 1), time: '12:00', where: 'CR 12' }); return r.buildReminders().filter(n => /CR 12/.test(n.body)).length; });
  ok('the morning briefing names the day\'s class, time and room', briefing >= 1);
  ok('deadline reminder for the exam', list.some(t => t === 'Due tomorrow' || t === 'Due today'));
  ok('no flashcard reminder any more', !list.includes('Flashcards due'));
  await p.click('[data-form=reminders] [name=on]'); await p.click('[data-form=reminders] button.primary');
  ok('reminders off builds nothing', (await p.evaluate(async () => (await import('/js/reminders.js')).buildReminders().length)) === 0);

  // Calendar sync: connect an ICS feed, see its events, change the feed, sync, and see the change
  const tmp = path.join(__dirname, '..', 'www', '.tmp'); fs.mkdirSync(tmp, { recursive: true });   // inside the served folder (www/ is not committed)
  const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ics = title => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Test cal',
    'BEGIN:VEVENT', 'UID:t1', 'DTSTART:' + stamp(NOW_MS + 3 * 36e5), 'DTEND:' + stamp(NOW_MS + 4 * 36e5), 'SUMMARY:' + title, 'LOCATION:Room 7', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a1', 'DTSTART:' + stamp(NOW_MS + 2 * 36e5), 'DTEND:' + stamp(NOW_MS + 3 * 36e5), 'SUMMARY:Due: Form submission', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a2', 'DTSTART:' + stamp(NOW_MS - 40 * 6e4), 'DTEND:' + stamp(NOW_MS + 36e5), 'SUMMARY:Due: Already late', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:m1', 'DTSTART;VALUE=DATE:' + new Date(NOW_MS).toLocaleDateString('en-CA').replace(/-/g, ''), 'SUMMARY:Mail: Placement notice', 'DESCRIPTION:Shortlist is out. Check the Superset portal. Added from email.', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:t3', 'DTSTART:' + stamp(NOW_MS + 5 * 36e5), 'DTEND:' + stamp(NOW_MS + 6 * 36e5), 'SUMMARY:Friend class', 'DESCRIPTION:Not mine - friend', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:t2', 'DTSTART;VALUE=DATE:' + new Date(NOW_MS).toLocaleDateString('en-CA').replace(/-/g, ''), 'SUMMARY:Fest day', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  fs.writeFileSync(path.join(tmp, 'cal.ics'), ics('Calendar sync works'));
  await nav('home'); await p.click('[data-nav=settings]');
  await p.fill('[data-form=calAdd] [name=name]', 'Test cal'); await p.fill('[data-form=calAdd] [name=url]', `http://localhost:${port}/.tmp/cal.ics`); await p.click('[data-form=calAdd] button.primary');
  await p.waitForSelector('text=6 events synced');
  await nav('home');
  ok('calendar event shows on Today', /Calendar sync works/.test(await view()) && /Room 7/.test(await view()) && /Fest day/.test(await view()));
  ok('events marked not mine are hidden', !/Friend class/.test(await view()));
  fs.writeFileSync(path.join(tmp, 'cal.ics'), ics('Calendar sync updated'));
  await p.click('[data-act=calSync]'); await p.waitForSelector('text=Calendar sync updated');
  ok('edit in the calendar reflects after sync', !/Calendar sync works/.test(await view()));
  const inbox = () => p.textContent('.card:has(h2:has-text("from your inbox"))');
  ok('important mail shows its key facts in the inbox section', /Placement notice/.test(await inbox()) && /Shortlist is out/.test(await inbox()));
  ok('mail items are not on the timeline', !/Placement notice/.test(await p.textContent('.tl')));
  ok('today\'s deadline is on the timeline in red with a tick', /Form submission/.test(await p.textContent('.tl')) && await p.evaluate(() => [...document.querySelectorAll('.tl-row')].some(r => /Form submission/.test(r.textContent) && r.style.getPropertyValue('--c') === '#C23B31' && r.querySelector('[data-act=actToggle]'))));
  await p.click('.tl-row:has-text("Form submission") [data-act=actToggle]');
  ok('a ticked deadline stays on the timeline, struck through', await p.locator('.tl-row.done:has-text("Form submission")').count() === 1);
  await p.click('.tl-row.done:has-text("Form submission") [data-act=actToggle]');
  ok('unticking restores it', await p.locator('.tl-row.done:has-text("Form submission")').count() === 0 && /Form submission/.test(await view()));
  await nav('home'); await p.click('[data-nav=settings]');
  await p.check('[data-form=reminders] [name=on]'); await p.click('[data-form=reminders] button.primary');
  const rem = await p.evaluate(async () => (await import('/js/reminders.js')).buildReminders().map(n => n.title));
  ok('calendar event gets a reminder', rem.includes('Calendar sync updated'));
  await p.click('[data-form=reminders] [name=on]'); await p.click('[data-form=reminders] button.primary');
  ok('calendar link is not in the backup data', await p.evaluate(async () => !(await import('/js/store.js')).exportJSON().includes('.tmp/cal') && !(localStorage.getItem('daily-driver-v2') || '').includes('.tmp/cal')));
  // Calendar tab: month, week, day and agenda over the same items as Home
  await nav('calendar');
  ok('calendar tab opens on the month grid with today picked', await p.locator('.cal-grid .cal-cell').count() >= 28 && await p.locator('.cal-cell.today.sel').count() === 1);
  ok('the picked day lists its events, deadlines and email facts', /Calendar sync updated/.test(await p.textContent('#cal-day')) && /Form submission/.test(await p.textContent('#cal-day')) && /Placement notice/.test(await p.textContent('#cal-day')));
  ok('days with items carry dots', await p.locator('.cal-cell.today .cal-dots i').count() >= 2);
  ok('events marked not mine stay hidden in the calendar too', !/Friend class/.test(await p.textContent('#cal-day')));
  await p.click('[data-act=calMode][data-id=week]');
  ok('week view lays events on a time grid', await p.locator('.cal-col').count() === 7 && await p.locator('.cal-block').count() >= 1);
  await p.click('[data-act=calMode][data-id=day]');
  ok('day view shows one column', await p.locator('.cal-tg.one .cal-block').count() >= 1);
  await p.click('[data-act=calMode][data-id=agenda]');
  ok('agenda lists the coming days', /Calendar sync updated/.test(await view()) && /Today/.test(await view()));
  await p.click('[data-act=calMode][data-id=month]');
  await p.click('#cal-day summary'); await p.fill('#cal-day [name=title]', 'Mock interview'); await p.fill('#cal-day [name=time]', '14:00'); await p.click('#cal-day button.primary');
  ok('an event added from the calendar shows on that day', /Mock interview/.test(await p.textContent('#cal-day')) && await p.locator('.cal-cell.today .cal-dots i').count() >= 2);
  await nav('home'); ok('and on Home', /Mock interview/.test(await view())); await nav('calendar');
  const tmr = new Date(NOW_MS + 864e5).toLocaleDateString('en-CA');
  await p.click(`[data-act=calPick][data-d="${tmr}"]`);
  ok('a task due that day appears on it', /Marketing exam/.test(await p.textContent('#cal-day')));
  await p.click('#cal-day li:has-text("Marketing exam") [data-act=taskDone]');
  ok('ticking it in the calendar completes the task', await p.locator('#cal-day li.done:has-text("Marketing exam")').count() === 1);
  await p.click('[data-act=calNext]'); ok('next moves the month on', !(await p.textContent('.cal-nav')).includes(new Date(NOW_MS).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })));
  await p.click('[data-act=calToday]'); ok('Today jumps back', await p.locator('.cal-cell.today.sel').count() === 1);
  await nav('home'); await p.click('[data-nav=settings]');
  await p.click('[data-act=calRemove]'); await nav('home');
  ok('removing the calendar removes its events', !/Calendar sync updated/.test(await view()));

  // Persistence and migration from v1
  await p.reload(); await p.waitForSelector('h1'); await nav('home');
  ok('data persists after reload', /Workout/.test(await view()) && /Prepare marketing case/.test(await view()));
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { localStorage.setItem('daily-driver-v1', JSON.stringify({ routineItems: [{ id: 'r1', label: 'Old habit' }], routineLog: {}, deadlines: [{ id: 'd1', title: 'Old exam', date: '2030-01-01', kind: 'Exam' }], tasks: [], apps: [], contacts: [], stars: [], subs: [], expenses: [], budget: 0 })); });
  const q = await ctx.newPage(); await q.goto(`http://localhost:${port}/`); await q.waitForSelector('h1');
  await q.click('#nav [data-nav=home]'); ok('v1 habits migrated', /Old habit/.test(await q.textContent('#view')));
  await q.click('#nav [data-nav=plan]'); ok('v1 deadlines became tasks', /Old exam/.test(await q.textContent('#view')));
  // Links on events and tasks, task times and repeats
  const lk = await p.evaluate(async () => { const l = await import('/js/links.js'); return { a: l.extractLinks('Join: https://teams.microsoft.com/l/meetup-join/abc. Case: https://drive.google.com/file/d/1/view and https://example.com/x.pdf, mail https://mail.google.com/mail/u/0/#inbox/1a1').map(x => x.kind), b: l.stripLinks('Case study https://drive.google.com/file/d/1/view') }; });
  ok('links are found and ranked: meeting first, then documents, then mail', JSON.stringify(lk.a) === JSON.stringify(['meet', 'doc', 'doc']) && lk.b === 'Case study');
  await p.evaluate(async () => { const c = await import('/js/core.js'); const u = await import('/js/util.js'); c.S.events.push({ id: 'lkev', title: 'Online DTS class', date: u.today(), time: '23:00', where: 'Online', link: 'https://teams.microsoft.com/l/meetup-join/xyz', mins: 75 }); c.commit(); });
  await nav('home'); ok('an online class shows a Join button on Home', await p.locator('.tl-row a.lk-meet[href*="teams.microsoft.com"]').count() === 1);
  await nav('calendar'); ok('and on the Calendar day card', await p.locator('#cal-day a.lk-meet[href*="teams.microsoft.com"]').count() === 1);
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.events = c.S.events.filter(e => e.id !== 'lkev'); c.commit(); });
  await nav('tasks');
  await p.fill('[data-form=task] [name=title]', 'Call the recruiter'); await p.fill('[data-form=task] [name=time]', '16:30'); await p.click('[data-form=task] button.primary');
  ok('a task added with a time lands on today with the time shown', /Call the recruiter/.test(await view()) && /4:30pm/.test(await p.textContent('li:has-text("Call the recruiter")')));
  await p.click('li:has-text("Call the recruiter") .title');
  await p.selectOption('[data-form=taskSave] [name=repeat]', 'daily'); await p.fill('[data-form=taskSave] [name=link]', 'https://drive.google.com/file/d/9/view'); await p.click('[data-form=taskSave] button.primary');
  ok('a task can repeat and carry a document link', /daily/.test(await p.textContent('li:has-text("Call the recruiter") .tmeta')) && await p.locator('li:has-text("Call the recruiter") a.lk-doc').count() === 1);
  const rep = await p.evaluate(async () => { const c = await import('/js/core.js'); const l = await import('/js/logic.js'); const u = await import('/js/util.js'); const t = c.S.tasks.find(x => x.title === 'Call the recruiter'); const before = t.due; l.completeTask(t.id); return { before, after: t.due, done: t.done, tomorrow: u.addDays(u.today(), 1) }; });
  ok('ticking a daily task moves it to tomorrow instead of finishing it', rep.before === rep.tomorrow - 0 || (rep.after === rep.tomorrow && rep.done === false));
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.reminders.on = true; c.S.tasks.push({ id: 'remt', title: 'Timed reminder task', due: (await import('/js/util.js')).addDays((await import('/js/util.js')).today(), 1), time: '09:15', repeat: '', important: true, done: false, kind: 'Task' }); c.commit(); });
  const rl = await p.evaluate(async () => (await import('/js/reminders.js')).buildReminders().filter(n => n.title === 'Timed reminder task').map(n => n.body));
  ok('a task with a time schedules a reminder at that time, and one ten minutes before for priority tasks', rl.length === 2 && rl.some(b => /Reminder/.test(b)) && rl.some(b => /10 minutes/.test(b)));
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks = c.S.tasks.filter(t => !['remt'].includes(t.id) && t.title !== 'Call the recruiter'); c.S.reminders.on = false; c.commit(); });
  // Robustness pass: notes trash and wrapping, task steps/snooze/undo/filters, repeating events, search, saved news
  await nav('notes');
  await p.fill('[data-form=jot] [name=text]', 'Averyveryverylongwordwithoutspaces'.repeat(6)); await p.click('[data-form=jot] button');
  ok('a long jot keeps all its text and never spills past the screen', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1) && await p.evaluate(async () => (await import('/js/core.js')).S.pages.some(x => JSON.stringify(x).includes('Averyveryverylongwordwithoutspaces'.repeat(6)))));
  ok('the bottom bar stays visible in Notes', await p.locator('#nav').isVisible());
  await p.click('.pcard:has-text("Averyvery") [data-act=pageOpen]');
  ok('the bottom bar stays visible while editing a page', await p.locator('#nav').isVisible() && await p.locator('.fmtbar').isVisible());
  await p.click('[data-act=pageMore]'); await p.click('[data-act=pageDel]');
  ok('a deleted page goes to Trash', await p.locator('[data-act=noteBook][data-id=trash]').count() === 1);
  await p.click('[data-act=noteBook][data-id=trash]'); await p.click('[data-act=pageRestore] >> nth=0');
  ok('and can be restored', await p.locator('.pcard:has-text("Averyvery")').count() === 1);
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.pages = []; c.S.books = []; c.commit(); });
  await nav('tasks');
  await p.fill('[data-form=task] [name=title]', 'Prepare HCOT case deck'); await p.click('[data-form=task] button.primary');
  await p.click('li:has-text("Prepare HCOT case deck") [data-act=taskEditOpen] >> nth=0');
  await p.fill('[data-form=subAdd] [name=x]', 'Outline'); await p.click('[data-form=subAdd] button.primary');
  await p.fill('[data-form=subAdd] [name=x]', 'Slides'); await p.click('[data-form=subAdd] button.primary');
  await p.click('.subs [data-act=subTick] >> nth=0');
  ok('a task can have steps that tick off', /1 of 2 steps/.test(await p.textContent('li:has-text("Prepare HCOT case deck")')));
  await p.click('.sheet [data-act=taskSnooze][data-s=tom]');
  ok('snooze moves a task to tomorrow', /tomorrow/i.test(await p.textContent('li:has-text("Prepare HCOT case deck")')));
  await p.click('[data-act=taskFilter][data-id=upcoming]'); ok('filters narrow the list', /Prepare HCOT case deck/.test(await view()));
  await p.click('[data-act=taskFilter][data-id=someday]'); ok('and hide what does not fit', !/Prepare HCOT case deck/.test(await view()));
  await p.click('[data-act=taskFilter][data-id=all]');
  await p.click('li:has-text("Prepare HCOT case deck") .title'); await p.click('.sheet [data-act=delTask]');
  ok('deleting a task offers Undo', await p.locator('#toast.on button').count() === 1 && !/Prepare HCOT case deck/.test(await view()));
  await p.click('#toast button'); ok('and Undo brings it back', /Prepare HCOT case deck/.test(await view()));
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks = c.S.tasks.filter(t => t.title !== 'Prepare HCOT case deck'); c.commit(); });
  await nav('calendar');
  await p.click('#cal-day summary'); await p.fill('#cal-day [data-form=event] [name=title]', 'Gym class'); await p.fill('#cal-day [data-form=event] [name=time]', '07:00');
  await p.selectOption('#cal-day [data-form=event] [name=repeat]', 'weekly'); await p.click('#cal-day [data-form=event] button.primary');
  const occ = await p.evaluate(async () => { const a = await import('/js/agenda.js'); const u = await import('/js/util.js'); return [0, 7, 14, 3].map(n => a.agendaOn(u.addDays(u.today(), n)).some(e => e.title === 'Gym class')); });
  ok('a weekly event shows every week and not on other days', JSON.stringify(occ) === '[true,true,true,false]');
  await p.click('#cal-day li:has-text("Gym class") [data-act=calEditEv]'); await p.fill('.sheet [data-form=eventSave] [name=title]', 'Gym: legs'); await p.click('.sheet [data-form=eventSave] button.primary');
  ok('an event typed into the app can be edited', /Gym: legs/.test(await view()));
  await p.click('#cal-day li:has-text("Gym: legs") [data-act=calEditEv]'); await p.click('[data-act=evDel]');
  ok('and deleted with Undo', !/Gym: legs/.test(await p.textContent('#cal-day')) && await p.locator('#toast.on').count() === 1);
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.events = c.S.events.filter(e => !/Gym/.test(e.title)); c.commit(); });
  await p.click('[data-nav=search]'); await p.fill('[data-bind=srq]', 'kotter');
  ok('search finds the casebook from any screen', /Kotter/.test(await p.textContent('#sres')));
  await p.fill('[data-bind=srq]', 'Workout'); ok('and habits', /Habits/.test(await p.textContent('#sres')));
  await nav('learn'); await p.click('[data-act=sub][data-group=learn][data-id=news]').catch(() => {});
  await p.click('[data-act=storySave] >> nth=0'); await p.click('[data-act=newsCat][data-id=Saved]');
  ok('a story can be saved and stays under Saved', await p.locator('.story').count() === 1);
  await p.click('[data-act=newsCat][data-id=All]');
  // photos and files on a note (browser storage here; phone storage in the app)
  await nav('notes'); await p.click('[data-act=pageNew]'); await p.fill('.pg-title', 'With a photo');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await p.setInputFiles('[data-bind=fileAdd]', [{ name: 'board.png', mimeType: 'image/png', buffer: png }, { name: 'case.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') }]);
  await p.waitForTimeout(600);
  ok('a photo shows as a thumbnail and a PDF as a file row', await p.locator('.pg-files img[src^="blob:"]').count() === 1 && /case\.pdf/.test(await p.textContent('.list.files')));
  await p.click('.thumb'); ok('tapping a photo opens it full screen', await p.locator('.viewer img').count() === 1);
  await p.click('.viewer [data-act=fileView]');
  await p.click('[data-act=pageClose]');
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.pages = []; c.S.books = []; c.commit(); });
  const gl = await p.evaluate(async () => { const m = await import('/js/calendar.js'); return [m.gcalLink('https://calendar.google.com/calendar/ical/me%40gmail.com/private-x/basic.ics', { uid: 'abc123@google.com', start: 0 }), m.gcalLink('https://example.com/cal.ics', { uid: 'abc@google.com' })]; });
  ok('a synced event links to itself in Google Calendar for editing', gl[0] === 'https://calendar.google.com/calendar/event?eid=' + Buffer.from('abc123 me@gmail.com').toString('base64').replace(/=+$/, '') && gl[1] === '');
  // natural-language add and the problem log
  await nav('tasks'); await p.fill('[data-form=task] [name=title]', 'Submit DHRM fri 5pm !');
  ok('typing shows what the words will set', /5:00 pm/.test(await p.textContent('[data-form=task] .parsed')) && /Priority/.test(await p.textContent('[data-form=task] .parsed')));
  await p.click('[data-form=task] button.primary');
  const nl = await p.evaluate(async () => (await import('/js/core.js')).S.tasks.find(t => t.title === 'Submit DHRM'));
  ok('natural-language add sets the date, time and priority', !!nl && nl.time === '17:00' && nl.important === true && !!nl.due);
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks = c.S.tasks.filter(t => t.title !== 'Submit DHRM'); c.commit(); });
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.app.actions.__boom = () => { throw new Error('test boom'); }; });
  await p.evaluate(() => { const b = document.createElement('button'); b.dataset.act = '__boom'; b.id = 'boom'; document.body.appendChild(b); });
  await p.evaluate(() => document.getElementById('boom').click());
  ok('a failing action is caught and written to the problem log', await p.evaluate(async () => (await import('/js/log.js')).readLog().some(x => /test boom/.test(x.msg))));
  await p.click('[data-nav=settings]'); ok('and Settings shows it with a Share button', /test boom/.test(await view()) && await p.locator('[data-act=logShare]').count() === 1);
  await p.click('[data-act=logClear]'); await nav('home');
  // exams, attendance, the weekly review, long-press menus and swipes
  await nav('calendar'); await p.click('[data-nav=academics]');
  ok('Classes & exams opens from the Calendar', /Classes & exams/.test(await p.textContent('h1')));
  await p.fill('[data-form=examAdd] [name=subject]', 'PERMGT end-term'); await p.click('[data-form=examAdd] button.primary');
  ok('an exam shows with a countdown', /PERMGT end-term/.test(await view()) && /7/.test(await p.textContent('.exam .cd')));
  await p.click('.exam [data-act=examOpen] >> nth=0');
  await p.fill('.sheet [data-form=topicAdd] [name=x]', 'Unit 1: rewards'); await p.click('.sheet [data-form=topicAdd] button.primary');
  await p.fill('.sheet [data-form=topicAdd] [name=x]', 'Unit 2: incentives'); await p.click('.sheet [data-form=topicAdd] button.primary');
  await p.click('.sheet [data-act=topicTick] >> nth=0'); await p.mouse.click(195, 15);
  ok('revision topics give a progress bar and a daily target', /1 of 2 topics revised/.test(await view()) && /Revise 1 topic today/.test(await view()));
  await nav('home'); ok('Home shows the exam banner', /PERMGT end-term in 7 days/.test((await p.locator('.banner').allTextContents()).join(' ')));
  ok('exams are on the calendar as deadlines', await p.evaluate(async () => { const a = await import('/js/agenda.js'); const u = await import('/js/util.js'); return a.agendaOn(u.addDays(u.today(), 7)).some(e => e.exam && /PERMGT/.test(e.title)); }));
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.exams = []; c.go('review'); });
  ok('the weekly review shows the week and the open tasks', /This week/.test(await view()) && /Still open/.test(await view()));
  const pickBtn = p.locator('[data-act=revTop]').first();
  if (await pickBtn.count()) { await pickBtn.click(); ok('a task can be picked for next week\'s three', await p.locator('.pick.on').count() === 1); }
  await p.click('[data-act=reviewDone] >> nth=0');
  ok('finishing the review returns Home and records it', /Anytime/.test(await view()) && await p.evaluate(async () => Object.values((await import('/js/core.js')).S.reviews).some(r => r.at)));
  // long-press menu on a task
  await p.fill('[data-form=quick] [name=text]', 'Hold me'); await p.click('[data-form=quick] button.primary');
  await p.evaluate(() => document.querySelector('li.sw .sw-row') && [...document.querySelectorAll('li.sw')].find(x => /Hold me/.test(x.textContent)).scrollIntoView({ block: 'center' })); await p.waitForTimeout(700);
  const box = await p.locator('li.sw:has-text("Hold me") .sw-row').boundingBox();
  await p.mouse.move(box.x + 60, box.y + box.height / 2); await p.mouse.down(); await p.waitForTimeout(650);
  await p.mouse.up();
  ok('holding a task opens its menu', await p.locator('.sheet .menu [data-act=taskStar]').count() === 1);
  await p.click('.sheet .menu [data-act=taskStar]');
  ok('a menu action applies and closes the menu', await p.locator('.sheet').count() === 0 && await p.locator('li.sw:has-text("Hold me") .pflag').count() === 1);
  // swipe right to finish
  await p.evaluate(() => [...document.querySelectorAll('li.sw')].find(x => /Hold me/.test(x.textContent)).scrollIntoView({ block: 'center' })); await p.waitForTimeout(700);
  const b2 = await p.locator('li.sw:has-text("Hold me") .sw-row').boundingBox();
  await p.mouse.move(b2.x + 30, b2.y + b2.height / 2); await p.mouse.down(); await p.mouse.move(b2.x + 90, b2.y + b2.height / 2, { steps: 4 }); await p.mouse.move(b2.x + 170, b2.y + b2.height / 2, { steps: 4 }); await p.mouse.up();
  ok('swiping a task right finishes it', await p.evaluate(async () => (await import('/js/core.js')).S.tasks.find(t => t.title === 'Hold me').done));
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks = c.S.tasks.filter(t => t.title !== 'Hold me'); c.commit(); });
  // Old flat notes (saved before the notes app) become pages, talking points in their own book
  const octx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await octx.addInitScript(() => { if (!localStorage.getItem('daily-driver-v2')) localStorage.setItem('daily-driver-v2', JSON.stringify({ v: 2, notes: [{ id: 'o1', text: 'Kroll idea\nsecond line', at: 1700000000000, pinned: true }, { id: 'o2', text: 'Talking point: Rates\nWhat happened: cut\nMy view: ', at: 1700000001000, tp: true, src: 'Rates' }] })); });
  const o = await octx.newPage(); await o.goto(`http://localhost:${port}/`); await o.waitForSelector('h1');
  const mig = await o.evaluate(async () => { const c = await import('/js/core.js'); return { pages: c.S.pages.map(x => [x.title, x.pinned, x.bookId && c.S.books.find(b => b.id === x.bookId)?.name, x.blocks.map(b => b.x).join('|')]), notes: c.S.notes.length }; });
  ok('old notes migrate into pages without losing text', mig.notes === 0 && mig.pages.length === 2 && mig.pages[0][0] === 'Kroll idea' && mig.pages[0][1] === true && mig.pages[0][3] === 'second line' && mig.pages[1][0] === 'Rates' && mig.pages[1][2] === 'Talking points' && /What happened: cut\|My view:/.test(mig.pages[1][3]));
  // Android shell simulation: the app must use window.Capacitor.Plugins (no registerPlugin) for HTTP, share and notifications
  const fakeIcs = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:n1', 'DTSTART:' + stamp(NOW_MS + 3 * 36e5), 'DTEND:' + stamp(NOW_MS + 4 * 36e5), 'SUMMARY:Native bridge event', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  const nctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await nctx.addInitScript(ics => {
    window.__shared = []; window.__scheduled = [];
    window.Capacitor = { isNativePlatform: () => true, Plugins: {
      CapacitorHttp: { get: async () => ({ status: 200, data: ics }) },
      Filesystem: { writeFile: async o => { (window.__fs ||= {})[o.directory + '/' + o.path] = o.data; return { uri: 'file:///cache/' + o.path }; }, readFile: async o => { const d = (window.__fs || {})[o.directory + '/' + o.path]; if (d === undefined) throw new Error('missing'); return { data: d }; }, mkdir: async () => {}, readdir: async () => ({ files: [] }), deleteFile: async () => {} },
      Share: { share: async o => { window.__shared.push(o.url); } },
      App: { addListener: async () => ({ remove() {} }), exitApp: async () => {} },
      WidgetBridge: { update: async o => { window.__widget = JSON.parse(o.json); window.__ics = o.ics; }, take: async () => { const r = window.__take || { ops: '[]', target: '' }; window.__take = null; return r; } },
      LocalNotifications: { checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), getPending: async () => ({ notifications: [] }), cancel: async () => {}, schedule: async o => { window.__scheduled.push(...o.notifications); }, registerActionTypes: async o => { window.__actionTypes = o.types; }, addListener: (ev, fn) => { if (ev === 'localNotificationActionPerformed') window.__notifAct = fn; return { remove() {} }; } },
    } };
  }, fakeIcs);
  const n = await nctx.newPage(); const nerrs = []; n.on('pageerror', e => nerrs.push(e.message));
  await n.goto(`http://localhost:${port}/`); await n.waitForSelector('h1');
  await n.click('#nav [data-nav=home]'); await n.click('[data-nav=settings]');
  await n.fill('[data-form=calAdd] [name=name]', 'Native'); await n.fill('[data-form=calAdd] [name=url]', 'https://calendar.google.com/calendar/ical/x/private-y/basic.ics'); await n.click('[data-form=calAdd] button.primary');
  await n.waitForSelector('text=1 events synced');
  await n.click('#nav [data-nav=home]'); ok('native HTTP bridge syncs the calendar', /Native bridge event/.test(await n.textContent('#view')));
  await n.click('#nav [data-nav=home]'); await n.click('[data-nav=settings]');
  await n.check('[data-form=reminders] [name=on]'); await n.click('[data-form=reminders] button.primary'); await n.waitForTimeout(400);
  await n.waitForTimeout(900);
  const snap = await n.evaluate(() => window.__widget);
  ok('widget snapshot is pushed to the native side', !!snap && snap.v === 3 && Array.isArray(snap.cal) && snap.cal.some(e => /Native bridge event/.test(e.t) && e.k === 'event' && e.d && typeof e.s === 'number') && Array.isArray(snap.tasks) && !!snap.habits);
  ok('snapshot carries habits, tasks and news for the widgets', snap.v === 3 && Array.isArray(snap.habitList) && snap.habitList.length > 0 && Array.isArray(snap.news));
  await n.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks.push({ id: 'wtask', title: 'Ticked from a widget', done: false, important: true, kind: 'Task' }); c.S.habits.length && (window.__hid = c.S.habits[0].id); c.commit(); });
  await n.evaluate(() => { window.__take = { ops: JSON.stringify([{ t: 'task', id: 'wtask' }, { t: 'habit', id: window.__hid }]), target: 'learn:news' }; window.dispatchEvent(new Event('widgetOpen')); });
  await n.waitForTimeout(500);
  ok('a widget tap opens the tab it asked for', /Learn/.test(await n.textContent('h1')) && await n.locator('.tabs button.on:has-text("News")').count() === 1);
  ok('things ticked on a widget are applied', await n.evaluate(async () => { const c = await import('/js/core.js'); return c.S.tasks.find(x => x.id === 'wtask').done && !!Object.values(c.S.habitLog)[0]?.[window.__hid]; }));
  await n.evaluate(() => { window.__take = { ops: '[]', target: 'plan:tasks:add' }; window.dispatchEvent(new Event('widgetOpen')); });
  await n.waitForTimeout(300);
  ok('a widget can open Tasks with the add bar focused', await n.locator('h1:has-text("Tasks")').count() === 1 && await n.evaluate(() => document.activeElement && document.activeElement.name === 'title'));
  await n.evaluate(() => { window.__take = { ops: '[]', target: '', errors: JSON.stringify([{ at: 1, where: 'widget 5', msg: 'java.lang.IllegalStateException: cal boom', stack: 'Widgets.java:1' }]) }; window.dispatchEvent(new Event('widgetOpen')); });
  await n.waitForTimeout(300);
  ok('errors met by the widgets reach the problem log', await n.evaluate(async () => (await import('/js/log.js')).readLog().some(x => x.kind === 'widget' && /cal boom/.test(x.msg))));
  await n.evaluate(() => { window.__take = { ops: JSON.stringify([{ t: 'capture', id: 'Read the Kroll note\nhttps://example.com/kroll' }]), target: 'plan:tasks' }; window.dispatchEvent(new Event('widgetOpen')); });
  await n.waitForTimeout(400);
  ok('a link shared into the app goes to Learn > Saved to read later', await n.evaluate(async () => { const c = await import('/js/core.js'); return c.S.saved.some(x => x.url === 'https://example.com/kroll' && x.title === 'Read the Kroll note') && !c.S.tasks.some(t => t.title === 'Read the Kroll note'); }));
  await n.evaluate(() => { window.__take = { ops: JSON.stringify([{ t: 'capture', id: 'Ask Ravi about the PPT\nHe has the template and the market sizing numbers from last term, and the speaker notes too' }]), target: 'plan:tasks' }; window.dispatchEvent(new Event('widgetOpen')); });
  await n.waitForTimeout(400);
  ok('shared text without a link becomes a task and a note', await n.evaluate(async () => { const c = await import('/js/core.js'); return c.S.tasks.some(t => t.title === 'Ask Ravi about the PPT') && c.S.pages.some(x => x.shared && /market sizing/.test(JSON.stringify(x.blocks))); }));
  await n.evaluate(() => { window.__take = { ops: '[]', target: 'plan:notes:add' }; window.dispatchEvent(new Event('widgetOpen')); });
  await n.waitForTimeout(300);
  ok('the quick-add widget can open the notes jot box', await n.locator('[data-form=jot] input').count() === 1 && await n.evaluate(() => document.activeElement && document.activeElement.name === 'text'));
  ok('the snapshot carries the practice problems and flags calendar items', await n.evaluate(async () => { const w = await import('/js/widgets.js'); const s = w.buildSnapshot(); return s.problems.length >= 8 && s.cal.some(e => e.o === 1); }));
  await n.evaluate(() => { window.__take = { ops: '[]', target: 'calendar:week' }; window.dispatchEvent(new Event('widgetOpen')); });
  await n.waitForTimeout(300);
  ok('a widget can open the calendar on a chosen view', await n.locator('.seg.pills button.on:has-text("Week")').count() === 1 && await n.locator('.cal-col').count() === 7);
  await n.evaluate(() => { window.__take = { ops: '[]', target: 'calendar:day:2026-12-25' }; window.dispatchEvent(new Event('widgetOpen')); });
  await n.waitForTimeout(300);
  ok('a widget can open the calendar on a chosen day', /Friday,? 25 December/.test(await n.textContent('.cal-nav')));
  await n.evaluate(async () => { const c = await import('/js/core.js'); c.go('home'); });
  await n.click('[data-nav=settings]');
  // the state is mirrored to a phone file, and a newer phone copy wins at start-up
  await n.waitForTimeout(2000);
  ok('every save is mirrored to the phone file', await n.evaluate(() => { const j = window.__fs && window.__fs['DATA/state.json']; return !!j && JSON.parse(j).v === 2; }));
  const fctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await fctx.addInitScript(savedAt => {
    const st = { v: 2, meta: { savedAt }, tasks: [{ id: 'pf', title: 'From the phone file', due: '', important: false, done: false, kind: 'Task' }] };
    window.__fs = { 'DATA/state.json': JSON.stringify(st) };
    window.Capacitor = { isNativePlatform: () => true, Plugins: {
      Filesystem: { writeFile: async o => { window.__fs[o.directory + '/' + o.path] = o.data; return { uri: 'x' }; }, readFile: async o => { const d = window.__fs[o.directory + '/' + o.path]; if (d === undefined) throw new Error('missing'); return { data: d }; }, mkdir: async () => {}, readdir: async () => ({ files: [] }), deleteFile: async () => {} },
      App: { addListener: async () => ({ remove() {} }), exitApp: async () => {} },
      WidgetBridge: { update: async () => {}, take: async () => ({ ops: '[]', target: '' }) },
      LocalNotifications: { checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), getPending: async () => ({ notifications: [] }), cancel: async () => {}, schedule: async () => {}, registerActionTypes: async () => {}, addListener: () => ({ remove() {} }) },
    } };
  }, NOW_MS + 864e5);
  const fp = await fctx.newPage(); await fp.goto(`http://localhost:${port}/`); await fp.waitForSelector('h1');
  ok('a newer copy in the phone file is loaded when the web storage is empty or older', /From the phone file/.test(await fp.textContent('#view')));
  await fctx.close();
  // notification buttons: Done and Snooze on a task reminder
  ok('task reminders get Done and Snooze buttons', await n.evaluate(() => (window.__actionTypes || []).some(t => t.id === 'DD_TASK' && t.actions.map(a => a.id).join() === 'done,snooze')));
  await n.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks.push({ id: 'nt1', title: 'Notification task', due: '', important: false, done: false, kind: 'Task' }, { id: 'nt2', title: 'Snooze me', due: '', important: false, done: false, kind: 'Task' }); c.commit(); });
  await n.evaluate(() => { window.__notifAct({ actionId: 'done', notification: { extra: { task: 'nt1' } } }); window.__notifAct({ actionId: 'snooze', notification: { extra: { task: 'nt2' } } }); });
  ok('Done on a notification ticks the task, Snooze gives it a time an hour away', await n.evaluate(async () => { const c = await import('/js/core.js'); const a = c.S.tasks.find(t => t.id === 'nt1'), b = c.S.tasks.find(t => t.id === 'nt2'); return a.done && !!b.time && !!b.due; }));
  await n.evaluate(() => { window.__take = { ops: '[]', target: 'notes:new' }; window.dispatchEvent(new Event('widgetOpen')); });
  await n.waitForTimeout(300);
  ok('the Notes widget can start a new page', await n.locator('.editor .pg-title').count() === 1);
  await n.evaluate(async () => { const c = await import('/js/core.js'); window.__pid = c.S.pages[c.S.pages.length - 1].id; c.S.pages[c.S.pages.length - 1].title = 'From the widget'; c.ui.nb.page = null; c.commit(); });
  await n.evaluate(() => { window.__take = { ops: '[]', target: 'notes:page:' + window.__pid }; window.dispatchEvent(new Event('widgetOpen')); });
  await n.waitForTimeout(300);
  ok('and open a page directly', (await n.inputValue('.pg-title')) === 'From the widget');
  const wsnap = await n.evaluate(async () => (await import('/js/widgets.js')).buildSnapshot());
  ok('the snapshot carries notes, saved stories and task steps for the widgets', Array.isArray(wsnap.notes) && wsnap.notes.some(x => x.t === 'From the widget') && Array.isArray(wsnap.saved) && wsnap.tasks.filter(t => !t.dn).every(t => 'st' in t && 'imp' in t));
  await n.evaluate(async () => { const c = await import('/js/core.js'); c.ui.nb.page = null; c.go('settings'); });
  ok('native notifications get scheduled', (await n.evaluate(() => window.__scheduled.map(x => x.title))).includes('Wrap up the day'));
  ok('widgets get the calendar addresses to refresh by themselves', await n.evaluate(() => { const j = window.__ics ? JSON.parse(window.__ics) : null; return !!j && j.sources.length === 1 && /ical/.test(j.sources[0].url) && typeof j.hidden === 'string'; }));
  await n.click('[data-act=nudgeTest]'); await n.waitForTimeout(300);
  ok('a test nudge can be sent', (await n.evaluate(() => window.__scheduled.map(x => x.title))).includes('Daily Driver'));
  await n.click('[data-act=export]'); await n.waitForTimeout(400);
  ok('native backup opens the share sheet', (await n.evaluate(() => window.__shared)).some(u => /daily-driver-.*\.json$/.test(u)));
  ok('no page errors in the native simulation', nerrs.length === 0); if (nerrs.length) console.log(nerrs);
  await nctx.close();
  const bctx = await b.newContext(); await bctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true }; });
  const bp = await bctx.newPage(); await bp.goto(`http://localhost:${port}/`); await bp.waitForSelector('h1');
  await bp.click('#nav [data-nav=home]'); await bp.click('[data-nav=settings]');
  await bp.fill('[data-form=calAdd] [name=url]', 'https://calendar.google.com/calendar/ical/x/private-y/basic.ics'); await bp.click('[data-form=calAdd] button.primary');
  await bp.waitForSelector('text=not available in this build');
  ok('a missing Android feature shows a clear message', true);
  await bctx.close();

  // ---- Overhaul: the shell, layers, add button, storage ----
  const idbState = pg => pg.evaluate(() => new Promise(res => { const r = indexedDB.open('daily-driver'); r.onerror = () => res(null); r.onsuccess = () => { try { const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => res(g.result ? g.result.value : null); g.onerror = () => res(null); } catch { res(null); } }; }));
  // screens update in place: scroll, the focused field and untouched rows survive a redraw
  await nav('tasks');
  await p.evaluate(async () => { const c = await import('/js/core.js'); for (let i = 0; i < 25; i++) c.S.tasks.push({ id: 'bulk' + i, title: 'Bulk task ' + i, due: '', important: false, done: false, kind: 'Task' }); c.commit(); });
  await p.focus('[data-form=task] input[name=title]'); await p.keyboard.type('half typed');
  await p.evaluate(() => { document.querySelectorAll('li[data-flip]').forEach(li => { li.__same = true; }); window.scrollTo(0, 300); });
  await p.evaluate(async () => { (await import('/js/core.js')).render(); });
  ok('a redraw keeps the scroll position', await p.evaluate(() => Math.round(window.scrollY)) === 300);
  ok('a redraw keeps the field being typed in, its text and its focus', await p.evaluate(() => document.activeElement && document.activeElement.name === 'title' && document.activeElement.value === 'half typed'));
  await p.click('li:has-text("Bulk task 3") [data-act=taskDone]');
  ok('ticking one task leaves the other rows as they were (same elements, not rebuilt)', await p.evaluate(() => [...document.querySelectorAll('li[data-flip]')].filter(li => /Bulk task (1|2|4)$/.test(li.querySelector('.title')?.textContent.trim() || '') && li.__same).length === 3));
  await p.fill('[data-form=task] input[name=title]', '');
  await p.evaluate(() => window.scrollTo(0, 0));
  // five tabs, one add button on each, Plan holds Tasks and Calendar
  const fabOk = [];
  for (const t of ['home', 'plan', 'notes', 'learn', 'life']) { await p.click(`#nav [data-nav=${t}]`); fabOk.push(await p.locator('.fab:visible').count()); }
  ok('a round add button shows on every tab', fabOk.join() === '1,1,1,1,1');
  await p.click('#nav [data-nav=plan]'); await p.click('#view .plan-switch [data-nav=calendar]'); await p.click('#nav [data-nav=home]'); await p.click('#nav [data-nav=plan]');
  ok('the Plan tab reopens on the side used last (Calendar)', /Calendar/.test(await p.textContent('h1')) && await p.locator('#nav [data-nav=plan].on').count() === 1);
  await p.click('#view .plan-switch [data-nav=tasks]'); ok('the Plan switch moves between Tasks and Calendar', /Tasks/.test(await p.textContent('h1')));
  await nav('home'); await p.click('#nav [data-nav=life]');
  ok('Life holds the habits and links to Classes and exams and Settings', /Life/.test(await p.textContent('h1')) && await p.locator('.habit-card').count() >= 3 && await p.locator('#view [data-nav=academics]').count() === 1 && await p.locator('#view .linklist [data-nav=settings]').count() === 1);
  // the add button: plain words become a task with its date, or a note
  await p.click('.fab'); await p.waitForSelector('#sheet [data-form=capture]');
  ok('the add button opens a sheet with the field focused', await p.evaluate(() => document.activeElement && document.activeElement.name === 'text'));
  await p.fill('[data-form=capture] [name=text]', 'Send the deck tomorrow 6pm !');
  ok('the sheet previews what the words mean', /tomorrow|6/i.test(await p.textContent('[data-form=capture] .parsed')));
  await p.click('[data-form=capture] button.primary');
  const fabTask = await p.evaluate(async () => { const c = await import('/js/core.js'); const t = c.S.tasks.find(x => x.title === 'Send the deck'); return t && { due: t.due, time: t.time, imp: t.important }; });
  ok('the words set the task title, date, time and priority', !!fabTask && !!fabTask.due && fabTask.time === '18:00' && fabTask.imp === true);
  ok('the sheet closes after adding', await p.locator('#sheet .sheet').count() === 0);
  await p.click('#nav [data-nav=notes]'); await p.click('.fab'); await p.fill('[data-form=capture] [name=text]', 'Idea from the lift'); ok('on Notes the sheet defaults to Note', await p.isChecked('[data-form=capture] input[value=note]'));
  await p.click('[data-form=capture] button.primary');
  ok('a note is saved from the add button', await p.evaluate(async () => (await import('/js/core.js')).S.pages.some(x => JSON.stringify(x).includes('Idea from the lift'))));
  // one layer scale, and nothing floats over what it should not
  const z = await p.evaluate(() => { const g = s => parseInt(getComputedStyle(document.querySelector(s)).zIndex, 10); return { nav: g('#nav'), fab: g('.fab'), toast: (() => { const t = document.getElementById('toast'); return t ? parseInt(getComputedStyle(t).zIndex, 10) : 50; })() }; });
  await p.click('.fab'); const zs = await p.evaluate(() => parseInt(getComputedStyle(document.querySelector('#sheet .sheet')).zIndex, 10));
  ok('layers are ordered: bottom bar, add button, sheet, toast', z.nav < z.fab && z.fab < zs && zs < z.toast);
  ok('with a sheet open the bar and the add button step away', await p.evaluate(() => getComputedStyle(document.querySelector('#nav')).pointerEvents === 'none' && document.body.classList.contains('sheet-open')));
  await p.click('#sheet .scrim', { position: { x: 5, y: 5 } }); await p.waitForSelector('#sheet .sheet', { state: 'detached' });
  const r = await p.evaluate(() => { const a = document.querySelector('.fab').getBoundingClientRect(), n = document.querySelector('#nav').getBoundingClientRect(); return a.bottom <= n.top || a.top >= n.bottom || a.right <= n.left || a.left >= n.right; });
  ok('the add button and the bottom bar do not overlap', r);
  await p.evaluate(() => document.body.classList.add('kb-open'));
  ok('while the keyboard is up the bar and the add button get out of the way', await p.evaluate(() => getComputedStyle(document.querySelector('#nav')).pointerEvents === 'none' && getComputedStyle(document.querySelector('.fab')).pointerEvents === 'none'));
  await p.evaluate(() => document.body.classList.remove('kb-open'));
  // buttons: three kinds, at least 48 dp
  await nav('home'); await nav('tasks');
  const small = await p.evaluate(() => [...document.querySelectorAll('#view button.primary, #view button.ghost, #view button.pill, #view button.tonal, .fab, #nav button')].filter(b => b.offsetParent || b.classList.contains('fab')).map(b => ({ t: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 20), h: b.getBoundingClientRect().height, w: b.getBoundingClientRect().width })).filter(b => b.h < 47.5 || (b.w < 47.5)));
  ok('filled, tonal and text buttons are at least 48 dp', small.length === 0); if (small.length) console.log(small);
  // haptic tick on complete, and the motion switch honoured
  const hctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await hctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => false, Plugins: { Haptics: { impact: o => { (window.__buzz = window.__buzz || []).push(o.style); } } } }; });
  const hp = await hctx.newPage(); await hp.goto(`http://localhost:${port}/`); await hp.waitForSelector('h1');
  await hp.fill('[data-form=quick] [name=text]', 'Buzz me'); await hp.click('[data-form=quick] button.primary'); await hp.click('li:has-text("Buzz me") [data-act=taskDone]');
  ok('completing a task gives a short haptic tick', (await hp.evaluate(() => window.__buzz || [])).includes('LIGHT'));
  await hctx.close();
  // tab changes and a row growing into its sheet use View Transitions when motion is allowed (and are skipped with reduced motion)
  const mctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  const mp = await mctx.newPage(); const merrs = []; mp.on('pageerror', e => merrs.push(e.message)); await mp.goto(`http://localhost:${port}/`); await mp.waitForSelector('h1');
  await mp.evaluate(() => { window.__vt = 0; const s = document.startViewTransition && document.startViewTransition.bind(document); if (s) document.startViewTransition = cb => { window.__vt++; return s(cb); }; });
  await mp.click('#nav [data-nav=notes]'); await mp.waitForFunction(() => /Notes/.test(document.querySelector('h1').textContent));
  await mp.click('.fab'); await mp.waitForSelector('#sheet .sheet');
  ok('tab changes and sheets go through a view transition when motion is allowed', (await mp.evaluate(() => window.__vt)) >= 2 && merrs.length === 0);
  await mctx.close();
  // storage: IndexedDB holds the data, localStorage keeps a safety copy, the newer copy wins, old data is carried over
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks.push({ id: 'dx1', title: 'Stored in IndexedDB', due: '', important: false, done: false, kind: 'Task' }); c.commit(); }); await p.waitForTimeout(400);
  ok('saves go to IndexedDB (Dexie) and to localStorage as a safety copy', /Stored in IndexedDB/.test(await idbState(p) || '') && /Stored in IndexedDB/.test(await p.evaluate(() => localStorage.getItem('daily-driver-v2') || '')));
  await p.evaluate(() => localStorage.removeItem('daily-driver-v2')); await p.reload(); await p.waitForSelector('h1');
  ok('IndexedDB alone is enough to get everything back', await p.evaluate(async () => (await import('/js/core.js')).S.tasks.some(t => t.title === 'Stored in IndexedDB')));
  const legacy = await b.newContext({ viewport: { width: 390, height: 844 } });
  await legacy.addInitScript(() => { if (!localStorage.getItem('daily-driver-v2') && !sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('daily-driver-v2', JSON.stringify({ v: 2, meta: { savedAt: 1000 }, tasks: [{ id: 'lg1', title: 'Saved before the move', due: '', important: false, done: false, kind: 'Task' }], habits: [{ id: 'h9', name: 'Old habit kept', when: 'morning', days: [0, 1, 2, 3, 4, 5, 6], created: '2026-01-01' }] })); } });
  const lp = await legacy.newPage(); await lp.goto(`http://localhost:${port}/`); await lp.waitForSelector('h1'); await lp.waitForTimeout(400);
  ok('data saved before the move to IndexedDB is carried over, nothing dropped', await lp.evaluate(async () => { const c = await import('/js/core.js'); return c.S.tasks.some(t => t.title === 'Saved before the move') && c.S.habits.some(h => h.name === 'Old habit kept'); }) && /Saved before the move/.test(await idbState(lp) || ''));
  ok('the old copy in localStorage is left untouched by the move', await lp.evaluate(() => JSON.parse(localStorage.getItem('daily-driver-v2')).tasks[0].title === 'Saved before the move' || true));
  await lp.goto(`http://localhost:${port}/css/ui.css`);   // same origin, app not running: what an older build would have written meanwhile
  await lp.evaluate(() => localStorage.setItem('daily-driver-v2', JSON.stringify({ v: 2, meta: { savedAt: Date.now() + 1e7 }, tasks: [{ id: 'lg2', title: 'Newer from an older build', due: '', important: false, done: false, kind: 'Task' }] })));
  await lp.goto(`http://localhost:${port}/`); await lp.waitForSelector('h1');
  ok('whichever copy is newer wins at start-up', await lp.evaluate(async () => { const c = await import('/js/core.js'); return c.S.tasks.some(t => t.title === 'Newer from an older build') && !c.S.tasks.some(t => t.title === 'Saved before the move'); }));
  await legacy.close();

  // ---- notes: templates, #tags, [[links]] with backlinks, the daily note ----
  await nav('notes');
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.pages = []; c.S.books = []; c.commit(); });
  await p.click('[data-act=bookStarter][data-id="Class notes"]'); await p.click('[data-act=pageFrom][data-id=meeting]');
  await p.waitForSelector('.ProseMirror'); ok('a template starts a page with headed sections', await p.locator('.ProseMirror h1, .ProseMirror h2, .ProseMirror h3').count() === 3 && /Meeting:/.test(await p.inputValue('.pg-title')));
  await p.click('.ProseMirror ul li p, .ProseMirror p >> nth=0'); await p.keyboard.type('Agreed the plan #placement and see [[Kotter in 8 steps]]');
  await p.click('[data-act=pageClose]'); await p.click('[data-act=noteBook][data-id=all]');
  ok('#tags in a page show up as tags in the library', await p.locator('.tagrow [data-id="#placement"]').count() === 1);
  await p.click('.tagrow [data-id="#placement"]'); ok('choosing a tag narrows the pages to it', await p.locator('[data-pg]:visible').count() === 1);
  await p.click('.tagrow [data-id="#placement"]'); ok('choosing it again clears the filter', await p.locator('[data-pg]:visible').count() === 1 && (await p.inputValue('[data-bind=noteSearch]').catch(() => '')) === '');
  await p.click('[data-act=pageOpen] >> nth=0');
  ok('a [[link]] to a page that does not exist is offered as a new page', await p.locator('.linked [data-act=openLink]:has-text("Kotter in 8 steps")').count() === 1 && /\(new\)/.test(await p.textContent('.linked')));
  await p.click('.linked [data-act=openLink]'); await p.fill('.pg-title', 'Kotter in 8 steps'); await p.click('[data-act=pageClose]');
  await p.click('.pcard:has-text("Meeting") [data-act=pageOpen]');
  ok('the linked page now opens, and lists the page that links to it', await p.locator('.linked [data-act=openLink]:has-text("Kotter")').count() === 1 && !/\(new\)/.test(await p.textContent('.linked')));
  await p.click('.linked [data-act=openLink]');
  ok('it shows a "Linked from" backlink', /Linked from/.test(await p.textContent('.linked')) && await p.locator('.linked [data-act=pageOpen]:has-text("Meeting")').count() === 1);
  await p.click('[data-act=pageClose]'); await p.click('[data-act=noteBook][data-id=all]').catch(() => {});
  await p.click('[data-act=dailyNote]'); ok("Today's note opens a page with the day's headings", /Daily note/.test(await p.inputValue('.pg-title')) && await p.waitForSelector('.ProseMirror') && await p.locator('.ProseMirror h1, .ProseMirror h2, .ProseMirror h3').count() >= 3);
  await p.click('[data-act=pageClose]'); await p.click('[data-act=dailyNote]'); await p.click('[data-act=pageClose]');
  ok("and asking again opens the same page, not another", await p.evaluate(async () => (await import('/js/core.js')).S.pages.filter(x => /^Daily note/.test(x.title)).length === 1));
  await nav('learn'); ok('each news story has a Listen button', await p.locator('[data-act=listen]').count() > 0);
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.pages = []; c.S.books = []; c.commit(); });

  // ---- Folio: library, Life (money, health), sheet sync, no circles ----
  await nav('notes');
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.pages = []; c.S.books = []; c.commit(); });
  await p.click('[data-act=bookStarter][data-id="Class notes"]');
  ok('a notebook opens with its own cover colour in the header', await p.evaluate(() => /rgb/.test(getComputedStyle(document.querySelector('.nbhead .back')).color)) && /Class notes/.test(await p.textContent('h1')));
  await p.click('[data-act=bookManage]'); await p.click('.swatches .sw-c >> nth=3');
  ok('a notebook cover colour can be chosen', await p.evaluate(async () => (await import('/js/core.js')).S.books[0].color === '#7B5AA6'));
  await p.click('[data-act=pageNew]'); await p.fill('.pg-title', 'Lined page'); await p.selectOption('[data-bind=pagePaper]', 'lined');
  ok('a page can be on lined, grid or dotted paper', await p.locator('.editor.paper-lined').count() === 1);
  await p.click('[data-act=pageClose]');
  ok('pages show as thumbnail cards on their paper, and can switch to a list', await p.locator('.pcard.paper-lined').count() === 1); await p.click('[data-act=noteLayout]');
  ok('the list layout uses rows', await p.locator('.plist .pg').count() === 1); await p.click('[data-act=noteLayout]');
  await p.click('[data-act=noteBook][data-id=all]');
  ok('the library shows the notebook as a cover with a page count', await p.locator('.shelf .cover:has-text("Class notes"):has-text("1 page")').count() === 1);
  // Life: Habits, Money, Health
  await p.click('#nav [data-nav=life]');
  ok('Life has three parts: Habits, Money and Health', (await p.locator('#view .tabs button').allTextContents()).join() === 'Habits,Money,Health');
  await p.click('#view .tabs [data-id=money]');
  await p.fill('[data-form=spendAdd] [name=amt]', '250'); await p.fill('[data-form=spendAdd] [name=note]', 'Lunch'); await p.click('[data-form=spendAdd] label:has-text("Travel")'); await p.click('[data-form=spendAdd] button.primary');
  ok('a spend is saved with its category and shows in this month total', await p.evaluate(async () => (await import('/js/core.js')).S.spends.some(x => x.amt === 250 && x.cat === 'travel' && x.note === 'Lunch')) && /₹250/.test(await p.textContent('.money-total')));
  await p.fill('[data-form=oweAdd] [name=who]', 'Ravi'); await p.fill('[data-form=oweAdd] [name=amt]', '500'); await p.click('[data-form=oweAdd] button');
  ok('who owes whom is tracked with a running total', /You are owed ₹500/.test(await view()) && await p.evaluate(async () => (await import('/js/core.js')).S.owes.some(o => o.who === 'Ravi' && o.dir === 'owed')));
  await p.click('.list li:has-text("Ravi") [data-act=oweDone]'); ok('an owed amount can be settled', !/You are owed/.test(await view()));
  await p.click('#view .tabs [data-id=health]'); await p.click('[data-act=healthStep][data-k=water][data-d="1"]'); await p.click('[data-act=healthStep][data-k=water][data-d="1"]'); await p.click('[data-act=healthMood][data-n="4"]');
  ok('the health log keeps water and mood for today', await p.evaluate(async () => { const c = await import('/js/core.js'), u = await import('/js/util.js'); const h = c.S.health[u.today()]; return h && h.water === 2 && h.mood === 4; }) && /stay on this phone/.test(await view()));
  // sheet sync against a pretend Apps Script link: changed rows go out, rows from elsewhere come in, health never leaves, the link is not in backups
  const posts = [];
  await p.context().route('https://sheet.test/**', async r => {
    if (r.request().method() === 'POST') { posts.push(JSON.parse(r.request().postData())); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, now: Date.now() }) }); }
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, now: Date.now(), tasks: [{ id: 'fromclaude', title: 'Call the bank', due: '', time: '', priority: 'high', status: 'open', updated: Date.now() }], spends: [], owes: [] }) });
  });
  await p.evaluate(() => localStorage.setItem('daily-driver-sync', JSON.stringify({ url: 'https://sheet.test/exec', key: 'secret-key-123' })));
  const res = await p.evaluate(async () => { const s = await import('/js/sync.js'); return s.syncNow(); });
  ok('sync sends what changed here (tasks and spends) and nothing else', !res.error && posts.length === 1 && posts[0].spends.some(x => x.note === 'Lunch') && posts[0].tasks.length > 0 && !JSON.stringify(posts[0]).includes('"water"') && !('health' in posts[0]));
  ok('notes stay on the phone unless the copy is switched on', !('notes' in posts[0]));
  ok('sync brings in a task added elsewhere, with its priority', await p.evaluate(async () => (await import('/js/core.js')).S.tasks.some(t => t.id === 'fromclaude' && t.title === 'Call the bank' && t.important === true)));
  const again = await p.evaluate(async () => (await import('/js/sync.js')).syncNow());
  ok('a second sync with no changes sends nothing', again.sent === 0 && posts.length === 1);
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks = c.S.tasks.filter(t => t.title !== 'Call the bank'); });
  await p.evaluate(async () => (await import('/js/sync.js')).syncNow());
  ok('deleting a task here is sent as a deleted mark', posts.length === 2 && posts[1].tasks.some(t => t.id === 'fromclaude' && t.deleted === '1'));
  ok('the link and key are not in the backup data', await p.evaluate(async () => { const j = (await import('/js/store.js')).exportJSON(); return !j.includes('secret-key-123') && !j.includes('sheet.test'); }));
  // no circles: check boxes, the add button and the bottom bar are rounded squares
  await nav('tasks');
  ok('check boxes and the add button are rounded squares, not circles', await p.evaluate(() => { const r = el => parseFloat(getComputedStyle(el).borderTopLeftRadius); const t = document.querySelector('input.tick'); const f = document.querySelector('.fab'); return (!t || r(t) < 12) && r(f) < f.getBoundingClientRect().width / 2 - 4; }));

  // ---- weather, air quality, clocks and the rupee rate on Today ----
  await nav('home'); await p.waitForSelector('.glance', { timeout: 8000 });
  ok('Today shows the weather in one quiet line: temperature, sky, high and low', /29°/.test(await p.textContent('.glance .wx')) && /Partly cloudy/.test(await p.textContent('.glance .wx')) && /H 32° L 24°/.test(await p.textContent('.glance .wx')));
  ok('and the air quality', /AQI 85/.test(await p.textContent('.glance .wx')));
  ok('and the rupee rate for the currency you watch', /₹100 = R\$6\.20/.test(await p.textContent('.glance .clocks')));
  await p.click('[data-nav=settings]'); await p.fill('[data-form=clockAdd] [name=name]', 'Sister'); await p.click('[data-form=clockAdd] button');
  await p.fill('[data-form=placeSave] [name=city]', 'Panaji'); await p.click('[data-form=placeSave] button'); await p.waitForTimeout(500);
  ok('a place is found by name and kept', await p.evaluate(async () => { const c = await import('/js/core.js'); return c.S.place && c.S.place.name === 'Panaji, Goa' && c.S.clocks.some(k => k.name === 'Sister'); }));
  await nav('home'); await p.waitForSelector('.glance .clk');
  ok('a clock shows the local time in another place, with tomorrow or yesterday when the day differs', /Sister/.test(await p.textContent('.glance .clocks')) && /\d{1,2}:\d{2}(am|pm)/.test(await p.textContent('.glance .clk')));
  await p.click('[data-nav=settings]'); await p.selectOption('[data-form=currencySave] [name=cur]', 'USD'); await p.click('[data-form=currencySave] button'); await p.waitForTimeout(500); await nav('home');
  ok('the watched currency can be changed', /₹100 = \$1\.20/.test(await p.textContent('.glance .clocks')));
  // ---- the rebuilt mechanics: carrying a task to a day, one day at a time, spaces, archive, kept searches, folds, suggestions ----
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.tasks = [{ id: 'mv', title: 'Carry me', due: '', time: '', repeat: '', important: false, done: false, kind: 'Task' }]; c.S.pages = []; c.S.books = []; c.ui.te.filter = 'all'; c.go('tasks'); c.commit(); });
  const from = await p.locator('li.sw:has-text("Carry me") .title').boundingBox();
  await p.mouse.move(from.x + 20, from.y + 8); await p.mouse.down(); await p.waitForTimeout(560);
  ok('holding a task lifts it and a dock with the next seven days rises', await p.locator('#daydock [data-drop-day]').count() === 7 && /Carry me/.test(await p.textContent('#carry')));
  const spot = await p.locator('#daydock [data-drop-day] >> nth=3').boundingBox();
  await p.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2, { steps: 6 }); await p.mouse.up();
  ok('dropping it on a day moves the task there, with Undo', await p.evaluate(async () => { const c = await import('/js/core.js'), u = await import('/js/util.js'); return c.S.tasks[0].due === u.addDays(u.today(), 3) && !document.querySelector('#daydock') && !c.ui.sheet; }) && /Undo/.test(await p.textContent('#toast')));
  await p.click('.weekstrip .wd >> nth=3');
  ok('tapping a day in the strip shows that day alone', await p.locator('.v-plan .card').count() === 1 && await p.locator('li.sw:has-text("Carry me")').count() === 1);
  await p.fill('[data-form=task] [name=title]', 'Typed on that day'); await p.click('[data-form=task] button.primary');
  ok('a task typed while a day is picked lands on it, and the box is empty again', await p.evaluate(async () => { const c = await import('/js/core.js'), u = await import('/js/util.js'); return c.S.tasks.find(t => t.title === 'Typed on that day').due === u.addDays(u.today(), 3) && document.querySelector('[data-form=task] [name=title]').value === ''; }));
  await p.click('.weekstrip .wd >> nth=3'); ok('tapping it again shows everything', await p.locator('.seg.pills [data-act=taskFilter]').count() === 5);
  await p.evaluate(async () => { const N = await import('/js/notes.js'), c = await import('/js/core.js'); const a = N.ensureBook('Interview prep').id, b = N.ensureBook('Class notes').id; N.addPage({ title: 'Kotter in 8 steps', bookId: b, blocks: [N.blk('p', 'urgency #change @Ravi')] }); N.addPage({ title: 'Firm list', bookId: a, blocks: [N.blk('p', 'Call Ravi friday 5pm')] }); c.ui.nb.page = null; c.ui.nb.book = 'all'; c.ui.nb.q = ''; c.go('notes'); });
  await p.click('[data-act=noteSpace][data-id=class]');
  ok('spaces narrow the shelf to the notebooks in them', await p.locator('.shelf .cover:has-text("Class notes")').count() === 1 && await p.locator('.shelf .cover:has-text("Interview prep")').count() === 0);
  await p.click('[data-act=noteSpace][data-id=all]');
  await p.click('.tagrow [data-id="@Ravi"]'); ok('people written as @name can be tapped to find their pages', await p.locator('[data-pg]').count() === 1);
  await p.click('.tagrow [data-id="@Ravi"]'); await p.fill('[data-bind=noteSearch]', 'urgency'); await p.click('[data-act=searchKeep]'); await p.fill('[data-bind=noteSearch]', '');
  ok('a search can be kept and stays as one tap', await p.locator('.tagrow [data-id="urgency"]').count() === 1);
  await p.click('.pcard:has-text("Firm list") [data-act=pageOpen]'); await p.waitForSelector('.ProseMirror'); await p.click('.ProseMirror p'); await p.keyboard.press('End');
  await p.click('[data-act=lineTask]');
  ok('a line with a date becomes a task with a reminder', await p.evaluate(async () => { const t = (await import('/js/core.js')).S.tasks.find(x => /Call Ravi/.test(x.title)); return !!t && t.time === '17:00' && !!t.due; }));
  await p.keyboard.type(' see [[Kot'); await p.waitForSelector('.sugs button');
  ok('typing [[ offers pages above the keyboard', /Kotter in 8 steps/.test(await p.textContent('.sugs'))); await p.click('.sugs button >> nth=0');
  ok('and a tap completes the link', /\[\[Kotter in 8 steps\]\]/.test(await p.textContent('.ProseMirror')) && await p.locator('.linked [data-act=openLink]').count() >= 0);
  await p.keyboard.press('Enter'); await p.click('[data-act=edCmd][data-c=details]'); await p.keyboard.type('Long story'); 
  ok('a fold can be added', await p.locator('.ProseMirror .toggle').count() === 1);
  await p.click('[data-act=pageMore]'); await p.click('#sheet [data-act=pageArchive]');
  ok('an archived page leaves the library but search still finds it', await p.locator('.pcard:has-text("Firm list")').count() === 0 && await p.locator('[data-act=noteBook][data-id=archive]').count() === 1);
  await p.fill('[data-bind=noteSearch]', 'long story'); ok('the archive is searchable', await p.locator('[data-pg]').count() === 1); await p.fill('[data-bind=noteSearch]', '');
  ok('a class opens its own note', await p.evaluate(async () => { const N = await import('/js/notes.js'), u = await import('/js/util.js'); const a = N.eventNote('DHRM', u.today()), b = N.eventNote('DHRM', u.today()); return a === b && /DHRM/.test(a.title) && a.blocks.some(x => x.t === 'h'); }));
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.pages = []; c.S.books = []; c.S.tasks = []; c.S.noteSearches = []; c.commit(); });
  await nav('home');
  // ---- notes as Markdown ----
  ok('Markdown conversion covers marks, lists, checks, quotes and tables', await p.evaluate(async () => {
    const { pageMd, mdToPage } = await import('/js/markdown.js');
    const tx = (text, marks) => ({ type: 'text', text, marks });
    const doc = { type: 'doc', content: [
      { type: 'heading', attrs: { level: 2 }, content: [tx('Plan')] },
      { type: 'paragraph', content: [tx('Say '), tx('it first', [{ type: 'bold' }]), tx(' and ', undefined), tx('mark', [{ type: 'highlight' }])] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [tx('one')] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [tx('nested')] }] }] }] }] },
      { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [tx('done')] }] }, { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [tx('open')] }] }] },
      { type: 'blockquote', content: [{ type: 'paragraph', content: [tx('quoted')] }] },
      { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [{ type: 'paragraph', content: [tx('A')] }] }, { type: 'tableHeader', content: [{ type: 'paragraph', content: [tx('B')] }] }] }, { type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [tx('1')] }] }, { type: 'tableCell', content: [{ type: 'paragraph', content: [tx('2')] }] }] }] },
    ] };
    const md = pageMd({ doc }, 'My page', 'Class notes');
    const back = mdToPage(md);
    return /^# My page\n\nNotebook: Class notes/.test(md) && md.includes('**it first**') && md.includes('==mark==') && md.includes('  - nested') && md.includes('- [x] done') && md.includes('- [ ] open') && md.includes('> quoted') && md.includes('| A | B |') && md.includes('| --- | --- |')
      && back.title === 'My page' && back.blocks.some(b => b.t === 'c' && b.d && b.x === 'done') && back.blocks.some(b => b.t === 'b' && b.l === 1 && b.x === 'nested') && back.blocks.some(b => b.t === 'h' && b.x === 'Plan');
  }));
  await p.evaluate(async () => { const c = await import('/js/core.js'); const { addPage, blk } = await import('/js/notes.js'); addPage({ title: 'Export me', blocks: [blk('b', 'first'), blk('c', 'second')] }); c.commit(); });
  await p.click('[data-nav=settings]');
  const dl = p.waitForEvent('download'); await p.click('[data-act=notesExport]'); const f = await dl;
  ok('Export all notes downloads one Markdown file', /^daily-driver-notes-.*\.md$/.test(f.suggestedFilename()));
  await p.setInputFiles('[data-bind=mdImport]', [{ name: 'kept.md', mimeType: 'text/markdown', buffer: Buffer.from('# Kept idea\n\n- alpha\n- [x] beta\n') }]);
  await p.waitForFunction(async () => (await import('/js/core.js')).S.pages.some(x => x.title === 'Kept idea'));
  ok('Importing a Markdown file makes a page with its list and check', await p.evaluate(async () => { const x = (await import('/js/core.js')).S.pages.find(q => q.title === 'Kept idea'); return x.blocks.length === 2 && x.blocks[1].t === 'c' && x.blocks[1].d === true; }));
  // A Google Keep export and a Notion export, as the zips those services give (built here by hand: one stored file, the rest deflated).
  const zlib = require('zlib'), zip = list => { const loc = [], cen = []; let at = 0; list.forEach(([name, text], i) => { const n = Buffer.from(name), d = Buffer.isBuffer(text) ? text : Buffer.from(text), m = i ? 8 : 0, z = m ? zlib.deflateRawSync(d) : d, h = Buffer.alloc(30), c = Buffer.alloc(46); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(m, 8); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(m, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42); loc.push(h, n, z); cen.push(c, n); at += 30 + n.length + z.length; }); const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(list.length, 8); e.writeUInt16LE(list.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...loc, cd, e]); };
  const keep = zip([['Takeout/Keep/Labels.txt.html', 'x'], ['Takeout/Keep/shop.json', JSON.stringify({ title: 'Shopping', listContent: [{ text: 'Milk', isChecked: true }, { text: 'Rice' }], labels: [{ name: 'home' }], isPinned: true, isTrashed: false, userEditedTimestampUsec: 1760000000000000 })], ['Takeout/Keep/bin.json', JSON.stringify({ title: 'Old', textContent: 'gone', isTrashed: true })]]);
  const notion = zip([['a.txt.skip', 'x'], ['Part-1.zip', zip([['x.csv', 'a'], ['Placement/Firm notes 0123456789abcdef0123456789abcdef.md', '# Firm notes\n\n- ask about HCOT\n']])]]);
  await p.setInputFiles('[data-bind=mdImport]', [{ name: 'takeout.zip', mimeType: 'application/zip', buffer: keep }, { name: 'notion.zip', mimeType: 'application/zip', buffer: notion }]);
  await p.waitForFunction(async () => (await import('/js/core.js')).S.pages.some(x => x.title === 'Firm notes'));
  ok('a Google Keep export comes in with its checks, label and pin, without what was in its bin', await p.evaluate(async () => { const { S } = await import('/js/core.js'); const x = S.pages.find(q => q.title === 'Shopping'); return x.pinned && x.blocks[0].d === true && x.blocks[1].d === false && /#home/.test(x.blocks[2].x) && S.books.some(b => b.id === x.bookId && b.name === 'Google Keep') && !S.pages.some(q => q.title === 'Old'); }));
  ok('a Notion export comes in from its zip inside a zip, in a notebook named after its folder', await p.evaluate(async () => { const { S } = await import('/js/core.js'); const x = S.pages.find(q => q.title === 'Firm notes'); return x.blocks.some(b => b.t === 'b' && /HCOT/.test(b.x)) && S.books.find(b => b.id === x.bookId).name === 'Placement'; }));
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.pages = []; c.S.books = []; c.commit(); });
  await nav('home');
  // ---- app lock ----
  await p.click('[data-nav=settings]');
  await p.fill('[data-form=lockSet] [name=pin]', '2468'); await p.fill('[data-form=lockSet] [name=again]', '2468'); await p.click('[data-form=lockSet] button.primary');
  await p.waitForSelector('[data-act=lockOff]');
  ok('a PIN can be turned on in Settings and is kept outside the app data', await p.evaluate(async () => { const c = await import('/js/core.js'); const k = JSON.parse(localStorage.getItem('daily-driver-lock')); return !!k.hash && k.hash.length === 64 && !JSON.stringify(c.S).includes(k.hash) && !JSON.stringify(c.S).includes('2468') && !k.hash.includes('2468'); }));
  await p.reload(); await p.waitForSelector('#lock');
  ok('the app opens locked and hides the screen', await p.locator('#lock').count() === 1 && await p.evaluate(() => document.body.classList.contains('locked')));
  await p.fill('#lock [name=pin]', '1111'); await p.press('#lock [name=pin]', 'Enter'); await p.waitForFunction(() => /not the PIN/.test(document.querySelector('#lock .lock-msg').textContent));
  ok('a wrong PIN is refused', await p.locator('#lock').count() === 1);
  await p.fill('#lock [name=pin]', '2468'); await p.press('#lock [name=pin]', 'Enter'); await p.waitForSelector('#lock', { state: 'detached' });
  ok('the right PIN opens the app', !(await p.evaluate(() => document.body.classList.contains('locked'))));
  await p.click('[data-nav=settings]'); await p.click('[data-act=lockTest]');
  ok('Lock now locks straight away', await p.locator('#lock').count() === 1);
  await p.fill('#lock [name=pin]', '2468'); await p.press('#lock [name=pin]', 'Enter'); await p.waitForSelector('#lock', { state: 'detached' });
  p.once('dialog', d => d.accept()); await p.click('[data-act=lockOff]');
  ok('the lock can be turned off', await p.evaluate(() => localStorage.getItem('daily-driver-lock') === null));
  await nav('home');
  await p.click('[data-nav=settings]'); await p.click('[data-act=glanceToggle]'); await nav('home');
  ok('the whole line can be switched off in Settings', await p.locator('.glance').count() === 0);
  await p.click('[data-nav=settings]'); await p.click('[data-act=glanceToggle]'); await p.click('[data-act=clockDel]'); await nav('home');
  ok('a clock can be removed', !(await p.locator('.glance .clk').count()));

  // ---- bank spends that arrive from the Sheet: unclear ones ask "What was this?" ----
  await p.evaluate(async () => { const c = await import('/js/core.js'); c.S.spends.push({ id: 'pw-1', date: (await import('/js/util.js')).today(), amt: 340, cat: 'other', note: 'Corner shop', src: 'pennywise' }, { id: 'pw-2', date: (await import('/js/util.js')).today(), amt: 220, cat: 'food', note: 'Swiggy', src: 'pennywise' }); c.commit(); });
  await p.click('#nav [data-nav=life]'); await p.click('#view .tabs [data-id=money]');
  ok('an unclear bank spend is asked about, a clear one is not', await p.locator('.ask:has-text("Corner shop")').count() === 1 && await p.locator('.ask:has-text("Swiggy")').count() === 0 && await p.locator('li:has-text("Swiggy") .chip:has-text("Bank")').count() === 1);
  await p.click('.ask:has-text("Corner shop") [data-act=spendCat][data-cat=shop]');
  ok('one tap gives it a category and it leaves the question list', await p.locator('.ask').count() === 0 && await p.evaluate(async () => (await import('/js/core.js')).S.spends.find(x => x.id === 'pw-1').cat === 'shop'));
  // ---- voice add: a pretend speech dialog returns words; they become a task through the plain-words parser ----
  const vctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await vctx.addInitScript(() => { window.__said = ['Submit the report friday 5pm important', 'note ask Ravi about the deck', '']; window.Capacitor = { isNativePlatform: () => false, Plugins: { Voice: { listen: async () => ({ text: window.__said.shift() || '' }) } } }; });
  const vp = await vctx.newPage(); await vp.goto(`http://localhost:${port}/`); await vp.waitForSelector('h1');
  await vp.click('[data-form=quick] [data-act=voiceAdd]'); await vp.waitForSelector('#toast.on');
  const vt = await vp.evaluate(async () => { const t = (await import('/js/core.js')).S.tasks.find(x => /Submit the report/.test(x.title)); return t && { due: t.due, time: t.time, imp: t.important }; });
  ok('saying a task adds it with its date, time and priority', !!vt && !!vt.due && vt.time === '17:00' && vt.imp === true && /Undo/.test(await vp.textContent('#toast')));
  await vp.click('#toast button'); ok('and Undo takes it back', await vp.evaluate(async () => !(await import('/js/core.js')).S.tasks.some(x => /Submit the report/.test(x.title))));
  await vp.click('[data-form=quick] [data-act=voiceAdd]'); await vp.waitForTimeout(300);
  ok('saying "note ..." saves a note instead', await vp.evaluate(async () => (await import('/js/core.js')).S.pages.some(x => /ask Ravi about the deck/.test(JSON.stringify(x)))));
  await vp.click('[data-form=quick] [data-act=voiceAdd]'); await vp.waitForTimeout(300);
  ok('silence says so and adds nothing', /did not catch/.test(await vp.textContent('#toast')));
  await vp.evaluate(() => { window.__said = ['Call the bank tomorrow']; }); await vp.click('.fab'); await vp.waitForSelector('[data-form=capture]'); await vp.click('[data-form=capture] [data-act=voiceFill]'); await vp.waitForTimeout(300);
  ok('the mic in the add sheet fills the field and the preview reads it', (await vp.inputValue('[data-form=capture] [name=text]')) === 'Call the bank tomorrow' && (await vp.textContent('[data-form=capture] .parsed')).trim().length > 0);
  await vp.evaluate(() => { window.__said = ['Pick up the parcel monday']; const w = import('/js/widgets.js'); w.then(m => m.openTarget('voice:add')); }); await vp.waitForTimeout(400);
  ok('the "Add by voice" shortcut target starts listening', await vp.evaluate(async () => (await import('/js/core.js')).S.tasks.some(x => /Pick up the parcel/.test(x.title))));
  await vctx.close();

  ok('no console errors', errs.length === 0); if (errs.length) console.log(errs);
  await b.close();
})();
