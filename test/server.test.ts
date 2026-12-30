import assert from 'node:assert/strict';
import {test} from 'node:test';
import {counts} from '../packages/debrief-server/src/counts.ts';
import {createServer} from '../packages/debrief-server/src/index.ts';
import {game, quiet, setup, SITE, TODAY} from './helpers.ts';

const count = {since: TODAY, build: 'main', what: ['start']};
const error = {build: 'main', message: 'Error: x', stack: 'at y', about: '{}'};
const said = {build: 'main', said: ' Too hard! ', about: ''};

test('counts are sums, by app, day, build and thing', async () => {
	const s = setup();
	for (let i = 0; i < 3; i++) assert.equal((await s.post('/game/counted', {...count, what: ['start', 'start', 'stage:12']})).status, 204);
	assert.equal((await s.post('/quiet/counted', count, {origin: 'https://quiet.example'})).status, 204);
	assert.deepEqual(s.rows('counts'), [
		{app: 'game', since: TODAY, build: 'main', what: 'start', players: 3},
		{app: 'game', since: TODAY, build: 'main', what: 'stage:12', players: 3},
		{app: 'quiet', since: TODAY, build: 'main', what: 'start', players: 1},
	]);
});
test('nothing else is counted', async () => {
	const s = setup();
	for (const what of [[], 'start', ['who:me'], ['stage:0'], ['stage:65'], ['stage:012'], ['stage:1:2'], ['stage:{stage}'], ['fall:Jane:1'], [5], [null], Array(41).fill('start')])
		assert.equal((await s.post('/game/counted', {...count, what})).status, 400, JSON.stringify(what));
	for (const since of [TODAY + 2, TODAY - 500, 1.5, 'x', undefined]) assert.equal((await s.post('/game/counted', {...count, since})).status, 400);
	for (const build of ['x', '', undefined, 'main2', '2026-12-30; DROP']) assert.equal((await s.post('/game/counted', {...count, build})).status, 400);
	for (const body of ['{', 'null', '5']) assert.equal((await s.post('/game/counted', body)).status, 400);
	assert.equal((await s.post('/game/counted', 'x'.repeat(10_001))).status, 413);
	assert.deepEqual(s.rows('counts'), []);
});
test('only the pages of an app send to it, and only what it uses', async () => {
	const s = setup();
	for (const origin of ['', 'https://evil.example', 'https://game.example.evil.example', 'http://game.example', 'https://quiet.example', 'https://a.b.game.pages.dev', 'https://evil.example/.game.pages.dev'])
		assert.equal((await s.post('/game/counted', count, {origin})).status, 403, origin);
	assert.equal((await s.post('/game/counted', count, {origin: 'https://release-1.game.pages.dev'})).status, 204);
	for (const path of ['/', '/counted', '/game', '/nobody/counted', '/game/counted/x', '/game/x']) assert.equal((await s.post(path, count)).status, 404, path);
	for (const path of ['/quiet/errors', '/quiet/feedback']) assert.equal((await s.post(path, error, {origin: 'https://quiet.example'})).status, 404, path);
	assert.equal((await s.post('/game/counted', count, {method: 'GET'})).status, 405);
	const asked = await s.post('/game/counted', '', {method: 'OPTIONS'});
	assert.equal(asked.status, 204);
	assert.equal(asked.headers.get('access-control-allow-origin'), SITE);
});
test('a part that is not given has no address, though the app asks for it', async () => {
	const s = setup({parts: [counts]});
	assert.equal((await s.post('/game/errors', error)).status, 404);
	assert.equal((await s.post('/game/counted', count)).status, 204);
});
test('a server of one game can keep its old addresses', async () => {
	const s = setup({defaultApp: 'game'});
	assert.equal((await s.post('/counted', count)).status, 204);
	assert.equal(s.rows('counts')[0].app, 'game');
});
test('the same error is counted; new ones have an end each day', async () => {
	const s = setup();
	for (let i = 0; i < 3; i++) assert.equal((await s.post('/game/errors', error)).status, 204);
	assert.deepEqual(s.rows('errors').map((e) => [e.app, e.build, e.message, e.times]), [['game', 'main', 'Error: x', 3]]);
	for (const status of [204, 204, 429]) assert.equal((await s.post('/game/errors', {...error, message: `m${Math.random()}`})).status, status);
	assert.equal((await s.post('/game/errors', error)).status, 204, 'one it knows');
	for (const bad of [{message: ''}, {message: 5}, {stack: undefined}, {about: {}}, {message: 'x'.repeat(501)}]) assert.equal((await s.post('/game/errors', {...error, ...bad})).status, 400);
});
test('feedback: what was written, the day and the build; and an end each day', async () => {
	const s = setup();
	assert.equal((await s.post('/game/feedback', said)).status, 204);
	assert.deepEqual(s.rows('feedback'), [{id: 1, app: 'game', build: 'main', said: 'Too hard!', about: '', day: TODAY}]);
	for (const bad of [{said: ''}, {said: 5}, {about: undefined}, {said: 'x'.repeat(2001)}, {about: 'x'.repeat(6001)}]) assert.equal((await s.post('/game/feedback', {...said, ...bad})).status, 400);
	for (const status of [204, 204, 429]) assert.equal((await s.post('/game/feedback', said)).status, status);
});
test('what was kept long enough is deleted, and sums stay', async () => {
	const s = setup();
	await s.post('/game/counted', count);
	await s.post('/game/errors', error);
	await s.post('/game/feedback', said);
	s.later(90);
	await s.server.clean(undefined);
	assert.equal(s.rows('errors').length, 1);
	s.later(1);
	await s.server.clean(undefined);
	assert.deepEqual([s.rows('errors').length, s.rows('feedback').length], [0, 1]);
	s.later(93);
	await s.server.clean(undefined);
	assert.deepEqual([s.rows('feedback').length, s.rows('counts').length], [0, 1]);
});
test('a wrong list of apps does not start', () => {
	const from = (apps: any[], defaultApp?: string) => () => createServer({apps, parts: [], getDB: () => null!, defaultApp});
	assert.throws(from([{...game, name: 'a/b'}]));
	assert.throws(from([game, game]));
	assert.throws(from([quiet], 'game'));
});
