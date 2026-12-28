'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadCalendar() {
  const map = new Map();
  const localStorage = {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); }
  };
  const win = { localStorage, location: { origin: 'https://carn.si', protocol: 'https:' } };
  win.parent = win;
  const ctx = vm.createContext({ window: win, localStorage });
  const src = fs.readFileSync(path.join(__dirname, '..', 'calendar-data.js'), 'utf8');
  vm.runInContext(src, ctx);
  return win.CarnsiCalendar;
}

test('CarnsiCalendar adds, updates, deletes, and indexes events byDate', () => {
  const cal = loadCalendar();
  assert.equal(cal.loadEvents().length, 0);

  const ev = cal.addEvent({
    date: '2026-12-27',
    allDay: false,
    startMin: 540,
    endMin: 600,
    title: '  Design Review  ',
    location: 'Room A',
    detail: 'Notes'
  });
  assert.ok(ev && ev.id);
  assert.equal(ev.title, 'Design Review');

  const map = cal.byDate();
  assert.equal(map['2026-12-27'].length, 1);
  assert.equal(map['2026-12-27'][0].title, 'Design Review');

  const updated = cal.updateEvent(ev.id, { title: 'Updated Review', allDay: true });
  assert.equal(updated.title, 'Updated Review');
  assert.equal(updated.allDay, true);
  assert.equal(updated.startMin, 0);
  assert.equal(updated.endMin, 1439);

  assert.equal(cal.updateEvent('missing-id', { title: 'Nope' }), null);
  assert.equal(cal.deleteEvent('missing-id'), false);
  assert.equal(cal.deleteEvent(ev.id), true);
  assert.equal(cal.loadEvents().length, 0);
});

test('CarnsiCalendar fmt24 and parse24 validate boundaries cleanly', () => {
  const cal = loadCalendar();
  assert.equal(cal.fmt24(0), '00:00');
  assert.equal(cal.fmt24(1439), '23:59');
  assert.equal(cal.fmt24(9999), '23:59');
  assert.equal(cal.parse24('09:30'), 570);
  assert.equal(cal.parse24('24:00'), null);
  assert.equal(cal.parse24('12:60'), null);
  assert.equal(cal.parse24('bad'), null);
});
