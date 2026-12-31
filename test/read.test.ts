import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {unknownIn} from '../packages/debrief-server/src/read.ts';
import {DAY, game, TODAY} from './helpers.ts';
import {kept, report} from './kept.ts';

test('new players, those before, and how far they got', async () => {
	const k = kept();
	k.count(0, 'start', 10);
	k.count(6, 'start', 10);
	k.count(6, 'start', 5, 'game', '2026-12-01');
	k.count(7, 'start', 4);
	k.count(13, 'start', 3);
	k.count(14, 'start', 100);
	k.count(0, 'stage:1', 20);
	k.count(8, 'stage:1', 9);
	const {from, until, apps} = await k.get();
	assert.deepEqual([from, until], ['2026-12-24', '2026-12-30']);
	assert.deepEqual(apps[0].players, {began: 25, before: 7, perDay: [15, 0, 0, 0, 0, 0, 10], tooFewToCompare: false});
	assert.deepEqual(apps[0].steps, [
		{what: 'stage:1', label: 'Stage 1', players: 20, of: 25, percent: 80},
		{what: 'stage:2', label: 'Stage 2', players: 0, of: 25, percent: 0},
	]);
});
test('no percentage below 20 players, nor of nobody', async () => {
	for (const [n, percent] of [[0, null], [1, null], [19, null], [20, 5]] as const) {
		const k = kept();
		if (n) k.count(0, 'start', n);
		k.count(0, 'stage:1', 1);
		const [one] = (await k.get()).apps;
		assert.equal(one.steps[0].percent, percent, `${n}`);
		assert.equal(one.players!.tooFewToCompare, n < 20);
	}
});
test('who came back is asked only of those for whom it can be known', async () => {
	const k = kept();
	k.count(7, 'start', 50); // their 7th day is today, and not over
	k.count(7, 'week', 1);
	k.count(8, 'start', 30);
	k.count(8, 'week', 12);
	k.count(14, 'start', 10);
	k.count(15, 'start', 99); // before those 7 days
	const [one] = (await k.get()).apps;
	assert.deepEqual(one.back, [{what: 'week', label: 'Within 7 days', from: '2026-12-16', to: '2026-12-22', players: 12, of: 40, percent: 30}]);
	// yesterday is over: the same players, whichever day is asked for as the last
	assert.deepEqual((await k.get({until: TODAY - 1})).apps[0].back, one.back);
});
test('a day that is over is told once by a daily job', async () => {
	const k = kept();
	for (const ago of [0, 1, 2]) {
		k.count(ago, 'start', ago + 1);
		k.wrote(ago, `${ago} ago`);
		k.error(ago, 0, `${ago} ago`);
	}
	const {apps, from, until} = await k.get({days: 1, until: TODAY - 1});
	assert.deepEqual([from, until, apps[0].players!.began], ['2026-12-29', '2026-12-29', 2]);
	assert.deepEqual(apps[0].feedback!.list.map((one) => one.untrusted.said), ['1 ago']);
	assert.deepEqual(apps[0].errors!.list.map((one) => [one.untrusted.message, one.isNew]), [['1 ago', true], ['2 ago', false]]);
});
test('quiet: nobody for two whole days, where there usually are some', async () => {
	const usual = (n: number, ...more: number[]) => {
		const k = kept();
		for (let ago = 3; ago < 17; ago++) k.count(ago, 'start', n);
		for (const ago of more) k.count(ago, 'start', 1);
		return k.get().then(({apps}) => apps[0].quiet);
	};
	assert.deepEqual(await usual(3), {usualPerDay: 3});
	for (const args of [[1], [3, 0], [3, 1], [3, 2]] as [number, ...number[]][]) assert.equal(await usual(...args), null, `${args}`);
});
test('what is to be hidden is hidden, and what people wrote is marked', async () => {
	const k = kept();
	k.error(0, 0, 'no secret-abc, nor secret-def');
	k.error(0, 0, 'cut off at secret-ab');
	k.wrote(0, 'look at secret-abc');
	const [one] = (await k.get()).apps;
	assert.deepEqual(one.errors!.list[0].untrusted, {message: 'no [hidden], nor [hidden]', stack: 'at [hidden]/x.js', about: ''});
	assert.equal(one.feedback!.list[0].untrusted.said, 'look at [hidden]');
	assert.doesNotMatch(JSON.stringify(one), /secret-/);
});
test('an app without a report is shown, and a noisy one hides no other', async () => {
	const k = kept();
	for (let i = 0; i < 130; i++) k.wrote(0, `${i}`, 'noisy');
	k.wrote(1, 'hello', 'zen');
	k.count(0, 'x', 1, 'noisy');
	k.count(0, 'y', 2, 'noisy');
	const {apps} = await k.get();
	assert.deepEqual(apps.map((one) => [one.app, one.feedback!.total, one.feedback!.list.length]), [['game', 0, 0], ['noisy', 130, 100], ['zen', 1, 1]]);
	assert.equal(apps[1].players, null);
	assert.deepEqual(apps[1].counted, [{what: 'y', players: 2}, {what: 'x', players: 1}]);
	assert.deepEqual((await k.get({app: 'zen'})).apps.map((one) => one.app), ['zen']);
});
test('new errors are counted beyond those listed, and what is not read is null', async () => {
	const k = kept();
	for (let i = 0; i < 130; i++) k.error(0, 0, `${i}`);
	for (let i = 0; i < 5; i++) k.error(9, 0, `old ${i}`);
	const {errors} = (await k.get()).apps[0];
	assert.deepEqual([errors!.total, errors!.fresh, errors!.list.length], [135, 130, 100]);
	const [one] = (await k.get({parts: ['counts']})).apps;
	assert.deepEqual([one.errors, one.feedback], [null, null]);
});
test('a report that names what is not counted is found out', () => {
	assert.deepEqual(unknownIn(report, game), []);
	assert.deepEqual(unknownIn({...report, steps: [['stage:99', 'x']]}, game), ['stage:99']);
});
test('not a period', async () => {
	for (const options of [{days: 0}, {days: 1.5}, {until: TODAY + 1}, {until: NaN}]) await assert.rejects(kept().get(options), /period/);
});
test('the command: for people and as JSON, without what would command a terminal', () => {
	const folder = mkdtempSync(join(tmpdir(), 'debrief-'));
	const [file, reports] = [join(folder, 'x.db'), join(folder, 'reports.json')];
	const k = kept(file);
	const ago = TODAY - Math.floor(Date.now() / DAY);
	k.count(ago, 'start', 3);
	k.wrote(ago, 'too \u001b[31mhard');
	for (let i = 0; i < 100; i++) k.error(ago, ago, `${i}`.padEnd(500, 'x'), 'loud');
	writeFileSync(reports, JSON.stringify([report]));
	const run = (...args: string[]) => spawnSync('node', ['packages/debrief-server/bin/debrief.mjs', ...args, '--file', file], {encoding: 'utf8', cwd: new URL('..', import.meta.url)});
	const people = run('summary', '--reports', reports);
	assert.equal(people.status, 0, people.stderr);
	assert.match(people.stdout, /The Game\n  new players +3, 0 the 7 days before/);
	assert.match(people.stdout, /too \[31mhard/);
	assert.equal(JSON.parse(run('summary', 'game', '--reports', reports, '--json').stdout).apps[0].players.began, 3);
	// all of it, through a pipe that is read slowly
	const slow = spawnSync('sh', ['-c', `node packages/debrief-server/bin/debrief.mjs summary --json --file "${file}" | (sleep 1; cat)`], {encoding: 'utf8', cwd: new URL('..', import.meta.url)});
	assert.equal(JSON.parse(slow.stdout).apps.find((one: {app: string}) => one.app === 'loud').errors.list.length, 100);
	const wrong = join(folder, 'reports.mjs');
	writeFileSync(wrong, 'export const reports = [];');
	assert.match(run('summary', '--reports', wrong).stderr, /default export/);
	assert.match(run('counts', 'game').stdout, /3  start/);
	for (const args of [['summary', 'nobody'], ['summary', '--until', 'x'], ['summary', '--until', '2026-02-30'], ['summary', '--reports='], ['summary', '--days', '0'], ['summary', '--parts', 'x'], ['counts', '--until', 'yesterday'], ['x']]) assert.equal(run(...args).status, 1, `${args}`);
});
test('feedback says whether a game came with it, where that is read', async () => {
	const k = kept();
	k.wrote(0, 'with');
	k.played('{}');
	k.wrote(0, 'without');
	const list = async (parts?: any) => (await k.get({parts})).apps[0].feedback!.list.map(({replay}) => replay);
	assert.deepEqual(await list(['feedback', 'replays']), [false, true]);
	assert.deepEqual(await list(), [false, false]);
});
