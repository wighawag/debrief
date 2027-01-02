import assert from 'node:assert/strict';
import {test} from 'node:test';
import {refOf} from '../packages/debrief/src/app.ts';
import {createCounts} from '../packages/debrief/src/counts.ts';
import {createDashboard} from '../packages/debrief-server/src/dashboard.ts';
import type {Database} from '../packages/debrief-server/src/index.ts';
import {unknownIn} from '../packages/debrief-server/src/read.ts';
import {box, fetchOf, game, NOW, settled, setup, TODAY} from './helpers.ts';
import {kept, report} from './kept.ts';

const listed = {...game, counts: {...game.counts, refs: ['reddit', 'itch', 'reddit/launch']}};
const any = {...game, counts: {...game.counts, refs: 'any' as const}};
const parts = ['counts', 'refs'] as const;
const refs = (s: ReturnType<typeof setup>) => s.rows('refs').map((r) => [r.ref, r.what, r.players]);
function visit(s: ReturnType<typeof setup>, ref: string | null, storage = box(), app: any = listed) {
	const sent: RequestInit[] = [];
	return {storage, sent, counts: createCounts({app, api: 'https://debrief.example', build: 'main', storage, fetch: fetchOf(s, sent), now: s.date, off: false, ref})};
}

test('what a link may be called', () => {
	for (const [ref, closed, open] of [
		['reddit', 'reddit', 'reddit'], ['Reddit', 'reddit', 'reddit'], ['new_post-2', 'other', 'new_post-2'], ['other', 'other', 'other'],
		['a b', 'other', 'other'], ['<b>', 'other', 'other'], ['Reddit/Launch', 'reddit/launch', 'reddit/launch'], ['itch/launch', 'itch', 'itch/launch'],
		['reddit/a b', 'reddit', 'reddit'], ['reddit/', 'reddit', 'reddit'], ['reddit/a/b', 'reddit', 'reddit'], ['/launch', 'other', 'other'], [`reddit/${'x'.repeat(31)}`, 'reddit', 'reddit'], ['me@example.com', 'other', 'other'], ['x'.repeat(31), 'other', 'other'],
		['', undefined, undefined], [null, undefined, undefined],
	] as const) {
		assert.equal(refOf(ref, listed.counts), closed, `${ref}`);
		assert.equal(refOf(ref, any.counts), open, `${ref}`);
		assert.equal(refOf(ref, game.counts), undefined);
	}
});
test('all that a player gets to is told with the first link they came by', async () => {
	const s = setup({apps: [listed]});
	const first = visit(s, 'Reddit');
	assert.equal(first.storage.kept.size, 0, 'nothing is kept before');
	first.counts.tell('start');
	await settled();
	// later, by another link, and by none
	for (const ref of ['itch', null]) {
		visit(s, ref, first.storage).counts.tell('start', ref ? 'stage:1' : 'stage:2');
		await settled();
	}
	visit(s, null).counts.tell('start');
	visit(s, 'my-own-words').counts.tell('start');
	await settled();
	assert.deepEqual(refs(s), [['reddit', 'start', 1], ['reddit', 'stage:1', 1], ['reddit', 'stage:2', 1], ['other', 'start', 1]]);
	assert.equal(s.rows('counts').find((r) => r.what === 'start').players, 3, 'the sums are of everybody');
});
test('who began before, or refused, gets no link', async () => {
	const s = setup({apps: [listed]});
	const old = visit(s, 'itch', box({'debrief:game': JSON.stringify({since: TODAY - 1, told: ['start'], left: []})}));
	old.counts.tell('stage:1');
	const no = visit(s, 'itch');
	no.counts.refuse();
	no.counts.tell('start');
	await settled();
	assert.deepEqual(refs(s), []);
	assert.equal(no.sent.length, 0);
	assert.deepEqual([...no.storage.kept.values()], ['"no"']);
});
test('a link that was kept is not sent once the app lists no links', async () => {
	const s = setup({apps: [listed]});
	const {storage, counts} = visit(s, 'reddit');
	counts.tell('start');
	await settled();
	const later = visit(s, null, storage, game);
	later.counts.tell('stage:1');
	await settled();
	assert.equal(later.sent.length, 1);
	assert.doesNotMatch(String(later.sent[0].body), /reddit/);
});
test('the most that one request can hold is added in one', async () => {
	const s = setup({apps: [listed]});
	const what = Array.from({length: 40}, (_, i) => `stage:${i + 1}`);
	for (let i = 0; i < 2; i++) assert.equal((await s.post('/game/counted', {since: TODAY, build: 'main', what, ref: 'reddit'})).status, 204);
	for (const table of ['counts', 'refs']) assert.deepEqual(s.rows(table).map((r) => [r.what, r.players]), what.map((one) => [one, 2]), table);
});
test('an app that lists no links sends and keeps none', async () => {
	const s = setup();
	const {counts, sent, storage} = visit(s, 'reddit', box(), game);
	counts.tell('start');
	await settled();
	assert.doesNotMatch(String(sent[0].body) + [...storage.kept.values()], /reddit/);
	assert.equal((await s.post('/game/counted', {since: TODAY, build: 'main', what: ['start'], ref: 'reddit'})).status, 204);
	assert.deepEqual(refs(s), []);
});
test('the server takes old pages, and keeps no name of its own making', async () => {
	const s = setup({apps: [listed]});
	const body = {since: TODAY, build: 'main', what: ['start', 'start']};
	assert.equal((await s.post('/game/counted', body)).status, 204);
	assert.deepEqual(refs(s), []);
	assert.equal((await s.post('/game/counted', {...body, ref: 'Jane Doe'})).status, 204);
	assert.deepEqual(refs(s), [['other', 'start', 1]]);
	for (const ref of [5, null, {}, ['reddit']]) assert.equal((await s.post('/game/counted', {...body, ref})).status, 400);
	assert.equal(s.rows('counts')[0].players, 2);
});
test('read: by link, how many came and how far they got', async () => {
	const k = kept();
	k.count(0, 'start', 50);
	k.came(0, 'reddit', 'start', 20);
	k.came(6, 'reddit', 'start', 10);
	k.came(6, 'reddit', 'stage:1', 15);
	k.came(0, 'itch', 'start', 3);
	k.came(-1, 'itch', 'start', 1); // tomorrow, east of us
	k.came(0, 'itch', 'stage:1', 2);
	k.came(7, 'old', 'start', 9);
	const reports = [{...report, refs: {reddit: 'The post on Reddit'}}];
	const {refs} = (await k.get({reports, parts: [...parts]})).apps[0];
	assert.deepEqual([refs!.total, refs!.players], [2, 34]);
	assert.deepEqual(refs!.list.map(({ref, label, players, steps}) => [ref, label, players, steps[0].players, steps[0].percent]), [
		['reddit', 'The post on Reddit', 30, 15, 50],
		['itch', 'itch', 4, 2, null],
	]);
	assert.equal((await k.get({reports})).apps[0].refs, null, 'not read');
	assert.equal((await k.get({parts: [...parts]})).apps[0].refs, null, 'its report has none');
	// a period that is over
	const before = await k.get({reports, parts: [...parts], days: 1, until: TODAY - 7});
	assert.deepEqual(before.apps[0].refs!.list.map(({ref}) => ref), ['old']);
});
test('read: platforms and campaigns are compared, and each by the other', async () => {
	const k = kept();
	k.count(0, 'start', 60);
	for (const [ref, start, done] of [['x/launch', 20, 10], ['reddit/launch', 10, 1], ['x/update', 5, 2], ['x', 3, 0]] as const) {
		k.came(0, ref, 'start', start);
		if (done) k.came(0, ref, 'stage:2', done);
	}
	const {refs} = (await k.get({reports: [{...report, refs: {x: 'X', launch: 'The launch'}}], parts: [...parts]})).apps[0];
	const short = ({total, players, list}: any) => [total, players, list.map((one: any) => [one.label, one.players, one.steps[1].players, one.within.map((w: any) => [w.label, w.players, w.last.players, w.last.percent])])];
	assert.deepEqual(short(refs), [2, 38, [
		['X', 28, 12, [['The launch', 20, 10, 50], ['update', 5, 2, null]]],
		['reddit', 10, 1, [['The launch', 10, 1, null]]],
	]]);
	assert.deepEqual(short(refs!.campaigns), [2, 35, [
		['The launch', 30, 11, [['X', 20, 10, 50], ['reddit', 10, 1, null]]],
		['update', 5, 2, [['X', 5, 2, null]]],
	]]);
});
test('a report that names a link that is not counted is found', () => {
	const names = {...report, refs: {reddit: 'R', hn: 'H', other: 'O'}};
	assert.deepEqual(unknownIn(names, listed), ['ref hn']);
	assert.deepEqual(unknownIn({...names, refs: {launch: 'L', 'reddit/launch': 'both'}}, listed), ['ref reddit/launch']);
	assert.deepEqual(unknownIn({...report, refs: {Reddit: 'R'}}, {...game, counts: {...game.counts, refs: ['Reddit']}}), ['ref Reddit'], 'it can never be counted');
	assert.deepEqual(unknownIn(names, any), []);
	assert.deepEqual(unknownIn(names, game), ['ref reddit', 'ref hn', 'ref other']);
});
test('the dashboard shows them where a report names them, and as text', async () => {
	const k = kept();
	k.count(0, 'start', 50);
	k.came(0, '<b>x', 'start', 30);
	k.came(0, '<b>x', 'stage:2', 3);
	const show = async (reports: any[]) => {
		const db = {prepare: (sql: string) => ({all: async () => ({results: k.all(sql)})})} as unknown as Database;
		return (await createDashboard({getDB: () => db, allow: () => true, reports, now: () => NOW}).fetch(new Request('https://d.example/app/game'), undefined)).text();
	};
	const text = await show([{...report, refs: {}}]);
	assert.match(text, /What led them here/);
	assert.match(text, /&lt;b&gt;x/);
	assert.match(text, /Stage 2: 3 of 30 \(10%\)/);
	assert.match(text, /By no link, or not known: 20\./);
	assert.doesNotMatch(text, /By campaign/, 'none was named');
	k.came(0, 'x/<i>y', 'start', 1);
	assert.match(await show([{...report, refs: {}}]), /By campaign.*&lt;i&gt;y/s);
	for (let i = 0; i < 11; i++) k.came(0, `x/c${i}`, 'start', 2);
	assert.match(await show([{...report, refs: {}}]), /These are 10 of 12/);
	assert.doesNotMatch(await show([report]), /What led them here/);
	assert.doesNotMatch(await show([report, {app: 'quiet', began: 'start', refs: {}}]), /What led them here/, 'another app has links');
});
