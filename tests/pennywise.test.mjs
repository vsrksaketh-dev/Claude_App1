// Runs the PennyWise mapping in docs/sync/Code.gs without Google: the script is loaded with stand-ins for the Apps Script services.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const ctx = { Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) }, Date, JSON, Math, Number, String, Array, Object, isNaN };
vm.createContext(ctx); vm.runInContext(readFileSync(new URL('../docs/sync/Code.gs', import.meta.url), 'utf8'), ctx);
const n = t => ctx.normalizeTx_(t), list = b => ctx.txList_(b);
let r = n({ id: 77, amount: '1,249.50', merchant: 'Swiggy', type: 'EXPENSE', timestamp: 1767312000000 });
assert.equal(r.id, 'pw-77'); assert.equal(r.amt, 1249.5); assert.equal(r.cat, 'food'); assert.equal(r.note, 'Swiggy'); assert.equal(r.source, 'pennywise'); assert.equal(r.date, '2026-01-02');
assert.equal(n({ amount: 500, type: 'INCOME', merchant: 'Salary' }), null, 'income is skipped');
assert.equal(n({ amount: 200, type: 'credit' }), null, 'credits are skipped');
assert.equal(n({ amount: 0, merchant: 'x' }), null, 'zero is skipped');
assert.equal(n({ amount: -350, description: 'Uber India', date: '2027-01-02T10:00:00Z' }).cat, 'travel', 'negative amounts count as spends, words pick the category');
assert.equal(n({ amount: 99, category: 'Entertainment', merchant: 'Netflix' }).cat, 'fun');
assert.equal(n({ amount: 40, merchant: 'Corner shop' }).cat, 'other', 'unclear stays other so the app asks');
assert.equal(n({ amount: 40, merchant: 'Corner shop', date: '2027-01-02' }).id, n({ amount: 40, merchant: 'Corner shop', date: '2027-01-02' }).id, 'no id: a stable one is made, so a repeat post does not double');
assert.equal(list([{ amount: 1 }]).length, 1); assert.equal(list({ transactions: [{ amount: 1 }, { amount: 2 }] }).length, 2);
assert.equal(list({ data: { transactions: [{ amount: 1 }] } }).length, 1); assert.equal(list({ amount: 5 }).length, 1); assert.equal(list({ hello: 1 }).length, 0);
// Notes copies: made once, rewritten in place, renamed with the page, and binned with it.
const files = {}, store = {}; let made = 0;
ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: k => store[k] ?? null, setProperty: (k, v) => { store[k] = v; }, deleteProperty: k => { delete store[k]; } }) };
const file = (id, name, body) => (files[id] = { name, body, trashed: false, getId: () => id, setContent(b) { this.body = b; }, setName(x) { this.name = x; }, setTrashed(t) { this.trashed = t; } });
ctx.DriveApp = { createFolder: () => ({ getId: () => 'dir' }), getFolderById: () => ({ createFile: (a, b) => file('f' + ++made, a, b) }), getFileById: id => files[id] };
ctx.DriveApp.createFolder = () => ({ getId: () => 'dir', createFile: (a, b) => file('f' + ++made, a, b) });
assert.equal(ctx.saveNotes_([{ id: 'a', title: 'Plan: A/B', md: '# one' }]), 1); assert.equal(files.f1.name, 'Plan A B.md');
ctx.saveNotes_([{ id: 'a', title: 'Renamed', md: '# two' }]); assert.equal(made, 1); assert.equal(files.f1.name, 'Renamed.md'); assert.equal(files.f1.body, '# two');
ctx.saveNotes_([{ id: 'a', deleted: '1' }]); assert.equal(files.f1.trashed, true); assert.equal(store.note_a, undefined);
console.log('sheet script tests passed');
