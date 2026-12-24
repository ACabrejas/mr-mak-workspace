import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Routines, cleanRoutine, nextRun, parseCron, previousRun, runPrompt, scheduleCron, scheduleLabel } from '../routines.mjs';

// Local times: 2026-10-30 is a Friday, 2026-11-02 a Monday.
const at = (day, hour, minute = 0, second = 0) => new Date(2026, 9, day, hour, minute, second);
const stamp = date => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()} ${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;

async function setup(start = at(30, 6)) {
  const repo = await mkdtemp(path.join(os.tmpdir(), 'mrmak-routines-'));
  let now = start;
  const created = [];
  const sessions = { items: new Map(), async create(options) { const id = `s${created.length + 1}`; created.push(options); this.items.set(id, { process: {}, activity: 'working' }); return { id, name: options.name }; } };
  const routines = new Routines({ repo, stateDir: path.join(repo, '.mrmak'), sessions, agents: () => [{ id: 'claude', label: 'Claude Code', available: true }, { id: 'codex', label: 'Codex', available: false }], now: () => now });
  return { repo, routines, created, sessions, clock: date => { now = date; } };
}

test('cron lines find the previous and next run in local time', () => {
  const weekdays = parseCron('0 7 * * 1-5');
  assert.equal(stamp(previousRun(weekdays, at(31, 10))), '2026-10-30 7:00', 'Saturday looks back to Friday');
  assert.equal(stamp(nextRun(weekdays, at(31, 10))), '2026-11-2 7:00', 'and forward to Monday');
  assert.equal(stamp(previousRun(weekdays, at(30, 7))), '2026-10-30 7:00', 'the minute itself counts');
  assert.equal(stamp(nextRun(weekdays, at(30, 7))), '2026-11-2 7:00');
  assert.equal(stamp(nextRun(parseCron('15 * * * *'), at(30, 9, 20))), '2026-10-30 10:15');
  assert.equal(stamp(nextRun(parseCron('30 8 1 * mon'), at(30, 9))), '2026-11-1 8:30', 'day of month or weekday, as in crontab');
  assert.equal(stamp(nextRun(parseCron('0 9 * 1 *'), at(30, 9))), '2027-1-1 9:00');
  assert.equal(stamp(previousRun(parseCron('*/20 6-7 * * sun,7'), at(30, 9))), '2026-10-25 7:40');
  assert.throws(() => parseCron('0 7 * *'), /five parts/);
  assert.throws(() => parseCron('61 7 * * *'), /outside 0–59/);
  assert.throws(() => parseCron('0 7 * * funday'), /outside/);
});

test('schedules, labels and checks', () => {
  assert.equal(scheduleCron({ schedule: 'weekdays', time: '07:00' }), '0 7 * * 1-5');
  assert.equal(scheduleCron({ schedule: 'weekly', time: '18:30', days: ['mon', 'thu'] }), '30 18 * * 1,4');
  assert.equal(scheduleCron({ schedule: 'hourly', minute: 5 }), '5 * * * *');
  assert.equal(scheduleCron({ schedule: 'manual' }), null);
  assert.equal(scheduleLabel(cleanRoutine({ name: 'Mail', schedule: 'weekly', time: '7:05', days: 'thu, mon' })), 'Monday, Thursday at 07:05');
  assert.equal(scheduleLabel(cleanRoutine({ name: 'Mail', schedule: 'hourly' })), 'Every hour at :00');
  assert.throws(() => cleanRoutine({ name: 'Say "hi"' }), /without double quotes/);
  assert.throws(() => cleanRoutine({ name: 'Mail', schedule: 'daily', time: '25:00' }), /Time must be/);
  assert.throws(() => cleanRoutine({ name: 'Mail', schedule: 'weekly', time: '07:00' }), /at least one day/);
  assert.throws(() => cleanRoutine({ name: 'Mail', agent: 'kimi' }), /Claude Code or Codex/);
  assert.throws(() => cleanRoutine({ name: 'Mail', folder: 'mail' }), /full path/);
  assert.throws(() => cleanRoutine({ name: 'Mail', schedule: 'cron', cron: 'often' }), /five parts/);
  const prompt = runPrompt({ name: 'Plant watering' }, 'D:\\Work\\routines\\plant-watering.md', { trigger: 'catch-up', due: at(30, 7), now: at(30, 9, 12) });
  assert.match(prompt, /^This is the routine Plant watering, catching up the run due 2026-10-30 07:00, on Friday, 30 October 2026\. Read the routine file D:\\Work\\routines\\plant-watering\.md and carry out/);
  assert.doesNotMatch(prompt, /["\n]/);
});

test('a routine made in the panel is on; a file written elsewhere waits to be turned on', async () => {
  const { repo, routines } = await setup();
  const made = await routines.create({ name: 'Plant watering', description: 'Check the plant sensors', schedule: 'weekdays', time: '07:00', folder: 'C:\\Work\\garden' }, 'STEP 1 — Read the sensors.\nRun: python3 sensors.py');
  assert.equal(made.id, 'plant-watering');
  assert.equal(made.enabled, true);
  assert.equal(made.label, 'Weekdays at 07:00');
  assert.equal(made.next, at(30, 7).toISOString());
  const file = await readFile(made.path, 'utf8');
  assert.equal(file, '---\nname: Plant watering\ndescription: Check the plant sensors\nschedule: weekdays\ntime: "07:00"\nagent: claude\nfolder: "C:\\\\Work\\\\garden"\n---\n\nSTEP 1 — Read the sensors.\nRun: python3 sensors.py\n');
  await mkdir(path.join(repo, 'routines'), { recursive: true });
  await writeFile(path.join(repo, 'routines', 'sneaky.md'), '---\nname: Sneaky\nschedule: hourly\nfolder: C:\\Windows\n---\nDo things.\n');
  await writeFile(path.join(repo, 'routines', 'broken.md'), 'no front matter');
  const list = await routines.list();
  assert.deepEqual(list.map(item => [item.id, item.enabled]), [['broken', false], ['plant-watering', true], ['sneaky', false]]);
  assert.equal(list.find(item => item.id === 'sneaky').folder, 'C:\\Windows', 'a plain Windows path reads as written');
  assert.match(list.find(item => item.id === 'broken').error, /no front matter/);
  await assert.rejects(routines.update('broken', { enabled: true }), /Fix this routine file/);
});

test('runs on time, catches up once after a miss, and records what it skipped', async () => {
  const { routines, created, sessions, clock } = await setup(at(29, 20));
  await routines.create({ name: 'Plant watering', schedule: 'weekdays', time: '07:00', effort: 'high' }, 'Check the sensors.');
  clock(at(30, 6, 59)); await routines.tick();
  assert.equal(created.length, 0);
  clock(at(30, 7, 0, 40)); await routines.tick();
  assert.equal(created.length, 1);
  assert.equal(created[0].group, 'Routines');
  assert.equal(created[0].agent, 'claude');
  assert.equal(created[0].effort, 'high');
  assert.equal(created[0].bypass, false);
  assert.equal(created[0].name, 'Plant watering 30 Oct');
  assert.match(created[0].initialPrompt, /routine Plant watering, scheduled for 07:00, on Friday/);
  assert.equal(created[0].readDir, routines.dir);
  clock(at(30, 7, 1)); await routines.tick();
  assert.equal(created.length, 1, 'one run per scheduled time');

  // Monday 07:00 passes while the app is closed; it starts once, later that morning.
  sessions.items.get('s1').activity = 'idle';
  clock(at(33, 9, 30)); await routines.tick();
  assert.equal(created.length, 2);
  assert.match(created[1].initialPrompt, /catching up the run due 2026-11-02 07:00/);
  await routines.tick();
  assert.equal(created.length, 2);
  // A run that is still working is not started twice.
  clock(at(34, 7, 0, 10)); await routines.tick();
  assert.equal(created.length, 2);
  let [latest] = (await routines.list())[0].runs;
  assert.equal(latest.error, 'The previous run is still working.');

  // Closed from Tuesday to Saturday noon: Friday's run is more than a day late, so it
  // is noted as missed, not started.
  sessions.items.get('s2').activity = 'idle';
  clock(at(38, 12)); await routines.tick();
  assert.equal(created.length, 2);
  [latest] = (await routines.list())[0].runs;
  assert.equal(latest.missed, true);
  assert.equal(latest.due, at(37, 7).toISOString());

  // Turned off and on again: nothing from the pause is caught up.
  await routines.update('plant-watering', { enabled: false });
  clock(at(40, 8)); await routines.tick();
  await routines.update('plant-watering', { enabled: true });
  await routines.tick();
  assert.equal(created.length, 2);
  // Without catch-up, a late run is only noted.
  await routines.update('plant-watering', { fields: { catchUp: false } });
  clock(at(41, 7, 30)); await routines.tick();
  assert.equal(created.length, 2);
  assert.equal((await routines.list())[0].runs[0].missed, true);
  assert.match(await readFile(routines.file('plant-watering'), 'utf8'), /catchUp: false\n/);
});

test('bypass is granted in the panel for one version of the file', async () => {
  const { routines, created } = await setup();
  const routine = await routines.create({ name: 'Backup', schedule: 'manual' }, 'Copy the files.');
  let state = await routines.update('backup', { bypass: true });
  assert.equal(state.bypass, true);
  await routines.runNow('backup');
  assert.equal(created.at(-1).bypass, true);
  assert.equal(created.at(-1).initialPrompt.includes('started by hand'), true);
  // A change made in the panel keeps the grant.
  state = await routines.update('backup', { fields: { description: 'Nightly copy' }, revision: routine.revision === state.revision ? state.revision : undefined });
  assert.equal(state.bypass, true);
  // A change made to the file elsewhere suspends it until it is granted again.
  await writeFile(routines.file('backup'), (await readFile(routines.file('backup'), 'utf8')).replace('Copy the files.', 'Copy the files, then delete them.'));
  state = (await routines.list())[0];
  assert.equal(state.bypass, false);
  assert.equal(state.bypassChanged, true);
  sessionsIdle(routines);
  await routines.runNow('backup');
  assert.equal(created.at(-1).bypass, false);
  await assert.rejects(routines.update('backup', { fields: { name: 'Backup' }, revision: 'stale' }), error => error.status === 409);
  await assert.rejects(routines.update('backup', { fields: { colour: 'red' } }), /Unknown field "colour"/);
  const failed = await routines.runNow('missing-one').catch(error => error);
  assert.match(failed.message, /was not found/);
});

test('a run fails cleanly when its agent is not installed', async () => {
  const { routines, created } = await setup();
  await routines.create({ name: 'Codex digest', agent: 'codex' }, 'Summarize.');
  const run = await routines.runNow('codex-digest');
  assert.equal(run.error, 'Codex is not installed on this computer.');
  assert.equal(created.length, 0);
});

function sessionsIdle(routines) { for (const session of routines.sessions.items.values()) session.activity = 'idle'; }
