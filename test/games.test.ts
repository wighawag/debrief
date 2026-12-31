import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGames, type GamesOptions, type PlayedGame} from '../packages/debrief/src/games.ts';
import {createReplay} from '../packages/debrief/src/replay.ts';
import {games as part} from '../packages/debrief-server/src/games.ts';
import {box, fetchOf, game, setup, TODAY} from './helpers.ts';

const app = {...game, games: {levels: {from: 1, to: 40}, ends: ['lost', 'left'], most: 300, aDay: 5, aDayEach: 2, keptDays: 90}};
const LOST: PlayedGame = {level: 7, ended: 'lost', steps: 16, replay: '{"seed":"x"}'};
const KEY = 'debrief:game:games';
function open(more: Partial<GamesOptions> = {}, first: Record<string, string> = {}) {
	const s = setup({apps: [app], parts: [part]});
	const sent: RequestInit[] = [];
	const storage = box(first);
	const make = (other: Partial<GamesOptions> = {}) => createGames({app, api: 'https://debrief.example', build: 'main', mode: 'ask', storage, fetch: fetchOf(s, sent), ...more, ...other});
	return {s, sent, storage, make, games: make()};
}

test('off: nothing leaves the page, whatever was answered', async () => {
	for (const kept of [undefined, 'yes', 'told', 'asked', 'no']) {
		const {games, sent} = open({mode: 'off'}, kept ? {[KEY]: kept} : {});
		games.told();
		games.asked();
		assert.deepEqual([games.mode, games.asks(), games.sends(), await games.send(LOST), sent.length], ['off', false, false, false, 0], kept);
	}
	for (const more of [{api: ''}, {app: game}, {off: true}, {mode: 'Tell' as any}, {mode: undefined as any}]) {
		const {games, sent} = open({mode: 'tell', ...more});
		games.told();
		games.answer(true);
		assert.deepEqual([games.mode, await games.send(LOST), sent.length], ['off', false, 0]);
	}
});
test('ask: nothing before a yes, and it is asked once', async () => {
	const {s, games, make, sent} = open();
	assert.deepEqual([games.asks(), games.sends(), await games.send(LOST)], [true, false, false]);
	games.asked();
	games.told();
	// no answer is no yes, now and on the next visit
	for (const one of [games, make()]) assert.deepEqual([one.asks(), one.sends(), await one.send(LOST)], [false, false, false]);
	assert.equal(sent.length, 0);
	games.answer(true);
	games.asked();
	assert.deepEqual([make().asks(), make().sends(), await make().send(LOST)], [false, true, true]);
	assert.equal(s.rows('games').length, 1);
	games.answer(false);
	assert.deepEqual([make().asks(), make().refused(), await make().send(LOST), sent.length], [false, true, false, 1]);
});
test('tell: nothing before it was told, then all until a no', async () => {
	const {games, make, sent} = open({mode: 'tell'});
	assert.deepEqual([games.asks(), games.sends(), await games.send(LOST), sent.length], [false, false, false, 0]);
	games.told();
	assert.deepEqual([make().sends(), await make().send(LOST)], [true, true]);
	games.answer(false);
	games.told();
	assert.deepEqual([make().sends(), await make().send(LOST), sent.length], [false, false, 1]);
	games.answer(true);
	assert.equal(make().sends(), true);
});
test('from one mode to the other: told is no yes, and a no stays one', async () => {
	const told = open({mode: 'ask'}, {[KEY]: 'told'}).games;
	assert.deepEqual([told.asks(), told.sends()], [true, false]);
	const refused = open({mode: 'tell'}, {[KEY]: 'no'}).games;
	refused.told();
	assert.equal(refused.sends(), false);
	const unanswered = open({mode: 'tell'}, {[KEY]: 'asked'}).games;
	assert.equal(unanswered.sends(), false);
	// what nobody can read is no yes
	for (const mode of ['ask', 'tell'] as const) assert.equal(open({mode}, {[KEY]: '{'}).games.sends(), false);
});
test('a browser that keeps nothing holds to the no while the page is open', () => {
	const throws = () => {
		throw new Error('refused');
	};
	for (const storage of [{getItem: () => null, setItem: () => {}}, {getItem: throws, setItem: throws}]) {
		const {games} = open({mode: 'tell', storage});
		games.told();
		assert.equal(games.sends(), true);
		games.answer(false);
		games.told();
		assert.equal(games.sends(), false);
	}
});
test('a no that cannot be written holds over the yes that is still there', async () => {
	for (const setItem of [() => {}, () => { throw new Error('full'); }]) {
		const {games, sent} = open({mode: 'tell', storage: {getItem: () => 'yes', setItem}});
		assert.deepEqual([games.sends(), games.agreed()], [true, true]);
		games.answer(false);
		assert.deepEqual([games.sends(), games.refused(), await games.send(LOST), sent.length], [false, true, false, 0]);
	}
});
test('a no in one tab holds in the other, though this one could not keep what it was told', () => {
	let there: string | null = null;
	const {games: full} = open({mode: 'tell', storage: {getItem: () => there, setItem: () => {}}});
	full.told();
	assert.equal(full.sends(), true);
	there = 'no';
	assert.equal(full.sends(), false);

	const {games, make} = open({mode: 'tell'});
	games.told();
	make().answer(false);
	assert.equal(games.sends(), false);
});
test('what is sent and kept says nothing of who, nor of when but the day', async () => {
	const {s, games, sent} = open({mode: 'tell'});
	games.told();
	await games.send(LOST);
	assert.deepEqual(Object.keys(JSON.parse(sent[0].body as string)), ['build', 'level', 'ended', 'steps', 'replay']);
	assert.deepEqual([sent[0].credentials, sent[0].referrerPolicy, sent[0].keepalive], ['omit', 'no-referrer', true]);
	const [{id, ...row}] = s.rows('games');
	assert.match(id, /^[0-9a-f]{32}$/);
	assert.deepEqual(row, {app: 'game', day: TODAY, level: '7', ended: 'lost', steps: 16, replay: LOST.replay});
	for (const bad of [{level: 41}, {level: 'x'}, {ended: 'won'}, {replay: ''}]) assert.equal(await games.send({...LOST, ...bad}), false);
	assert.equal(sent.length, 1);
});
test('the order they came in is not kept', async () => {
	const s = setup({apps: [{...app, games: {...app.games, aDay: 100, aDayEach: 100}}], parts: [part]});
	for (let i = 0; i < 40; i++) await s.post('/game/games', {...LOST, build: 'main', level: '1', steps: i});
	const steps = s.rows('games').map((row) => row.steps);
	assert.equal(steps.length, 40);
	assert.notDeepEqual(steps, [...steps].sort((a, b) => a - b));
});
test('the server takes only what is declared, and so many a day of a level and of all', async () => {
	const s = setup({apps: [app, {...game, name: 'other'}], parts: [part]});
	const post = async (more: object = {}, name = 'game') => (await s.post(`/${name}/games`, {build: 'main', ...LOST, level: '7', ...more})).status;
	assert.equal(await post({}, 'other'), 404);
	for (const bad of [{level: 7}, {level: '0'}, {level: '41'}, {level: '07'}, {ended: 'won'}, {ended: undefined}, {steps: -1}, {steps: 1.5}, {steps: '3'}, {steps: 1e10}, {replay: ''}, {replay: 1}, {replay: 'x'.repeat(301)}]) assert.equal(await post(bad), 400, JSON.stringify(bad));
	assert.deepEqual([await post(), await post(), await post()], [204, 204, 429]);
	assert.deepEqual([await post({level: '1'}), await post({level: '2'}), await post({level: '3'}), await post({level: '4'})], [204, 204, 204, 429]);
	s.later(1);
	assert.equal(await post(), 204);
	s.later(89);
	await s.server.clean(undefined);
	assert.equal(s.rows('games').length, 6);
	s.later(1);
	await s.server.clean(undefined);
	assert.equal(s.rows('games').length, 1);
});
test('one that is too long for it has no text, by what it is for', () => {
	const about = {rules: '1', seed: 'x'.repeat(200), settings: null};
	const text = (declared: any) => (['replay', 'games'] as const).map((goes) => createReplay({app: declared, ...about}).text(1, goes) !== '');
	assert.deepEqual(text(app), [false, true]);
	assert.deepEqual(text({...app, replay: {}, games: {...app.games, most: 100}}), [true, false]);
	assert.deepEqual(text(game), [false, false]);
});
