import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCounts, type CountsOptions} from '../packages/debrief/src/counts.ts';
import {createErrors, without} from '../packages/debrief/src/errors.ts';
import {createFeedback} from '../packages/debrief/src/feedback.ts';
import {box, fetchOf, game, quiet, settled, setup, TODAY} from './helpers.ts';

function browser(s: ReturnType<typeof setup>, over: Partial<CountsOptions> = {}, first = {}) {
	const storage = box(first);
	const sent: RequestInit[] = [];
	const counts = createCounts({app: game, api: 'https://debrief.example/', build: 'main', storage, fetch: fetchOf(s, sent), now: s.date, off: false, ...over});
	return {counts, storage, sent};
}
const sums = (s: ReturnType<typeof setup>) => Object.fromEntries(s.rows('counts').map((r) => [r.what, r.players]));

test('each thing is told once, and nothing says who', async () => {
	const s = setup();
	const {counts, sent, storage} = browser(s);
	assert.equal(storage.kept.size, 0, 'nothing is kept before');
	for (let i = 0; i < 20; i++) counts.tell('start', 'stage:1', 'who:me');
	await settled();
	counts.tell('stage:1', 'stage:2');
	await settled();
	assert.deepEqual(sums(s), {start: 1, 'stage:1': 1, 'stage:2': 1});
	for (const one of sent) {
		assert.deepEqual(Object.keys(JSON.parse(String(one.body))).sort(), ['build', 'since', 'what']);
		assert.equal(one.credentials, 'omit');
	}
});
test('refused, it stops and forgets; and it can begin again', async () => {
	const s = setup();
	const {counts, storage, sent} = browser(s);
	counts.refuse();
	counts.tell('start');
	await settled();
	assert.equal(sent.length, 0);
	assert.deepEqual([...storage.kept.values()], ['"no"']);
	assert.ok(counts.refused());
	counts.refuse(false);
	counts.tell('start');
	await settled();
	assert.deepEqual(sums(s), {start: 1});
});
test('refused while it is being told, it stays refused', async () => {
	const s = setup();
	const {counts} = browser(s);
	counts.tell('start');
	counts.refuse();
	await settled();
	assert.ok(counts.refused());
});
test('offline it waits, and tells with the next one', async () => {
	const s = setup();
	let down = true;
	const up = fetchOf(s);
	const {counts} = browser(s, {fetch: async (...all) => (down ? Promise.reject(new Error('offline')) : up(...all))});
	counts.tell('start');
	await settled();
	assert.deepEqual(sums(s), {});
	down = false;
	counts.tell();
	await settled();
	assert.deepEqual(sums(s), {start: 1});
});
test('more than one request can hold is told in several', async () => {
	const s = setup();
	const {counts, sent} = browser(s);
	counts.tell(...Array.from({length: 64}, (_, i) => `stage:${i + 1}`));
	await settled();
	assert.equal(Object.keys(sums(s)).length, 64);
	assert.equal(sent.length, 2);
});
test('days are known, and after 13 months it ends without a new player', async () => {
	const s = setup();
	const {counts, storage} = browser(s);
	counts.tell('start');
	await settled();
	s.later(5);
	assert.equal(counts.age(), 5);
	s.later(391);
	counts.tell('stage:1');
	await settled();
	assert.deepEqual([...storage.kept.values()], ['"old"']);
	assert.deepEqual(sums(s), {start: 1});
});
test('what both games keep today is read as it is', async () => {
	const s = setup();
	const key = 'before';
	// Deeply Concerned, and Riposte, which has no `left` and writes its words bare
	for (const kept of [JSON.stringify({since: TODAY - 1, told: ['start'], left: []}), JSON.stringify({since: TODAY - 1, told: ['start']})]) {
		const {counts} = browser(s, {key}, {[key]: kept});
		counts.tell('start', 'stage:3');
		await settled();
	}
	assert.deepEqual(sums(s), {'stage:3': 2});
	for (const kept of ['"no"', 'no']) assert.ok(browser(s, {key}, {[key]: kept}).counts.refused());
	for (const kept of ['"old"', 'old', '{', '{}']) {
		const {counts, sent} = browser(s, {key}, {[key]: kept});
		counts.tell('start');
		await settled();
		assert.equal(sent.length, 0, kept);
	}
});
test('it does nothing without a server, turned off, left out, or where nothing is remembered', async () => {
	const s = setup();
	const forgets = {getItem: () => null, setItem() {}, removeItem() {}};
	const throws = {getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); }, removeItem: () => { throw new Error(); }} as any;
	for (const over of [{api: ''}, {off: true}, {app: {name: 'game'}}, {storage: forgets}, {storage: throws}]) {
		const {counts, sent} = browser(s, over);
		counts.tell('start');
		counts.refuse(false);
		await settled();
		assert.equal(sent.length, 0);
	}
	const {counts, sent} = browser(s);
	counts.leaveOut();
	counts.tell('start');
	await settled();
	assert.equal(sent.length, 0);
});

test('errors: thrown, refused or said, once each, without what is somebody\'s', async () => {
	const s = setup();
	const page = Object.assign(new EventTarget(), {console: {error() {}}}) as any;
	const errors = createErrors({app: game, api: 'https://debrief.example', build: 'main', fetch: fetchOf(s), about: () => ({page: '/play', from: 'a@b.com'})});
	const stop = errors.listen(page);
	const wrong = new Error(`no 0x${'ab'.repeat(20)} for jo@example.com at https://x.example/a?key=1#t`);
	for (let i = 0; i < 3; i++) page.console.error('it failed', wrong);
	page.dispatchEvent(Object.assign(new Event('unhandledrejection'), {reason: 'gone'}));
	page.dispatchEvent(Object.assign(new Event('error'), {message: 'ResizeObserver loop limit'}));
	stop();
	page.console.error('after');
	await settled();
	const rows = s.rows('errors');
	assert.deepEqual(rows.map((r) => r.message).sort(), ['gone', 'it failed | Error: no 0x(hidden) for (mail) at https://x.example/a']);
	assert.equal(rows[0].about, '{"page":"/play","from":"(mail)"}');
	assert.equal(errors.last().at(-1), 'gone');
});
test('errors: a link keeps its line numbers; and a page says no more than its most', async () => {
	assert.equal(without('at f (https://x.example/a.js?v=1:10:5)'), 'at f (https://x.example/a.js:10:5)');
	const sent: RequestInit[] = [];
	const errors = createErrors({app: game, api: 'https://debrief.example', build: 'main', most: 2, fetch: fetchOf(setup(), sent)});
	for (let i = 0; i < 5; i++) errors.report(`e${i}`);
	assert.equal(sent.length, 2);
});
test('errors go through by default though counting is refused, unless the app says otherwise', () => {
	const {counts} = browser(setup());
	counts.refuse();
	const sent: RequestInit[] = [];
	const to = {app: game, api: 'https://debrief.example', build: 'main', fetch: fetchOf(setup(), sent)};
	createErrors(to).report('by default');
	assert.equal(sent.length, 1);
	const errors = createErrors({...to, allowed: () => !counts.refused()});
	errors.report('refused');
	assert.equal(sent.length, 1);
	assert.deepEqual(errors.last(), ['refused'], 'still there for feedback, which the player sends');
	counts.refuse(false);
	errors.report('refused');
	assert.equal(sent.length, 2);
});
test('feedback is received or not, and an app without it sends nothing', async () => {
	const s = setup();
	const all = {api: 'https://debrief.example', build: 'main', fetch: fetchOf(s)};
	const feedback = createFeedback({app: game, ...all});
	assert.equal(await feedback.send(' Nice ', 'summary'), true);
	assert.equal(await feedback.send('  '), false);
	assert.deepEqual(s.rows('feedback').map((r) => [r.said, r.about]), [['Nice', 'summary']]);
	assert.equal(await createFeedback({app: quiet, ...all}).send('x'), false);
	assert.equal(await createFeedback({app: game, ...all, fetch: () => Promise.reject(new Error('offline'))}).send('x'), false);
});

test('a build that names no commit is told of in the console, once, and works all the same', async (t) => {
	const warn = t.mock.method(console, 'warn', () => {});
	// a module of its own: it says so once in a page
	const fresh = async (n: string) => (await import(`../packages/debrief/src/send.ts?${n}`)).needsCommit as (build: string) => void;
	for (const build of ['1a2b3c4', '1a2b3c4-dirty', 'main-1a2b3c4d', '2027-01-02-1a2b3c4d', '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d']) (await fresh(build))(build);
	assert.equal(warn.mock.callCount(), 0);
	for (const build of ['main', 'v12', '', '2027-01-02', 'release']) {
		const needsCommit = await fresh(`x${build}`);
		needsCommit(build);
		needsCommit(build);
	}
	assert.equal(warn.mock.callCount(), 5);
});
