import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createFeedback} from '../packages/debrief/src/feedback.ts';
import {createReplay, playReplay, replayFrom, type Game, type Replay} from '../packages/debrief/src/replay.ts';
import {feedbackWithReplay} from '../packages/debrief-server/src/replay.ts';
import {fetchOf, game as app, setup} from './helpers.ts';

/** something that moves by itself, and is pushed */
const pushed: Game<{x: number; v: number}, {drag: number}, number> = {
	start: (seed, {drag}) => ({x: seed.length, v: drag}),
	act: (state, by) => ({...state, v: state.v + by}),
	step: ({x, v}) => ({x: x + v, v}),
	check: ({x}) => String(x),
};
const plays = {...app, feedback: {}, replay: {most: 500, aDay: 2}};
const about = {app: plays, rules: '1', seed: 'abc', settings: {drag: 1}};
function record(steps = 20) {
	const replay = createReplay<{drag: number}, number>(about);
	let state = pushed.start(about.seed, about.settings);
	for (let step = 0; step < steps; step++) {
		if (step % 5 === 0) replay.check(step, pushed.check!(state));
		if (step === 3 || step === 9)
			for (const by of [1, -2]) {
				replay.add(step, by);
				state = pushed.act(state, by);
			}
		state = pushed.step!(state);
	}
	replay.check(steps, pushed.check!(state));
	return {text: replay.text(steps), state};
}
const played = (text: string) => playReplay(pushed, replayFrom(text) as Replay<{drag: number}, number>);

test('a game is played again as it went, forward and back', () => {
	const {text, state} = record();
	const again = played(text);
	assert.equal(again.step, 0);
	again.goTo(99);
	assert.deepEqual([again.step, again.state, again.differs], [20, state, undefined]);
	again.goTo(7);
	const seven = again.state;
	again.goTo(0);
	for (let i = 0; i < 7; i++) again.next();
	assert.deepEqual([again.step, again.state], [7, seven]);
});
test('what was done after the last step is done too', () => {
	const replay = createReplay<{drag: number}, number>(about);
	replay.add(2, 7);
	replay.check(2, '5');
	const again = played(replay.text(2));
	again.goTo(2);
	assert.deepEqual([again.state, again.differs], [{x: 5, v: 8}, undefined]);
	const none = createReplay<{drag: number}, number>(about);
	none.add(0, 1);
	assert.deepEqual(played(none.text(0)).state, {x: 3, v: 2});
});
test('where it is no longer the same game is told', () => {
	const other = {...JSON.parse(record().text), actions: [[11, 1]]};
	const again = played(JSON.stringify(other));
	again.goTo(20);
	assert.equal(again.differs, 5);
	again.goTo(1);
	assert.equal(again.differs, undefined);
});
test('a game by turns has no steps of its own', () => {
	const sums: Game<number[], null, number> = {start: () => [], act: (all, n) => (all.push(n), all)};
	const replay = createReplay<null, number>({...about, settings: null});
	for (const [turn, n] of [4, 5, 6].entries()) replay.add(turn, n);
	const again = playReplay(sums, replayFrom(replay.text(3)) as Replay<null, number>);
	again.goTo(2);
	assert.deepEqual(again.state, [4, 5]);
});
test('what is no replay is refused', () => {
	const good = JSON.parse(record().text);
	for (const bad of [{kind: 'screen'}, {rules: 1}, {seed: null}, {steps: -1}, {steps: 1.5}, {steps: 1e9}, {steps: '20'}, {actions: [[21, 1]]}, {actions: [[3, 1], [2, 1]]}, {actions: [[1]]}, {actions: {}}, {checks: [[1, 2]]}])
		assert.equal(replayFrom(JSON.stringify({...good, ...bad})), undefined, JSON.stringify(bad));
	for (const text of ['', '{', 'null', '[]', '1']) assert.equal(replayFrom(text), undefined, text);
	assert.ok(replayFrom(JSON.stringify(good)));
	assert.equal(replayFrom(JSON.stringify(good), 10), undefined);
});
test('none is sent by an app that declares none, or when it is too long', () => {
	assert.equal(createReplay({...about, app}).text(1), '');
	const long = createReplay<{drag: number}, string>(about);
	long.add(0, 'x'.repeat(500));
	assert.equal(long.text(1), '');
});

const open = (declared: any = plays) => setup({apps: [declared], parts: [feedbackWithReplay]});
test('it is kept with the feedback, and deleted with it', async () => {
	const s = open();
	const {text} = record();
	const feedback = createFeedback({app: plays, api: 'https://debrief.example', build: 'main', fetch: fetchOf(s)});
	assert.equal(await feedback.send('first'), true);
	assert.equal(await feedback.send('second', '', text), true);
	const [, {id}] = s.rows('feedback');
	assert.deepEqual(s.rows('replays').map(({feedback, replay}) => [feedback, replay]), [[id, text]]);
	s.later(183);
	await s.server.clean(undefined);
	assert.equal(s.rows('replays').length, 1);
	s.later(1);
	await s.server.clean(undefined);
	assert.deepEqual([s.rows('feedback'), s.rows('replays')], [[], []]);
});
test('after so many a day, what they wrote is kept without the game', async () => {
	const s = open();
	for (let i = 0; i < 3; i++) assert.equal((await s.post('/game/feedback', {build: 'main', said: 'x', about: '', replay: '{}'})).status, 204);
	assert.deepEqual([s.rows('feedback').length, s.rows('replays').length], [3, 2]);
});
test('one that is not declared, too long or no text is not kept, and what they wrote is', async () => {
	const send = (s: ReturnType<typeof setup>, replay: unknown, more = {}) => s.post('/game/feedback', {build: 'main', said: 'x', about: '', replay, ...more}).then(({status}) => status);
	const s = open();
	const bad = [undefined, '', 'x'.repeat(501), 1];
	for (const one of bad) assert.equal(await send(s, one), 204);
	assert.deepEqual([s.rows('feedback').length, s.rows('replays').length], [bad.length, 0]);
	assert.equal(await send(s, '{}', {said: ''}), 400);
	assert.equal(await send(s, '{}', {more: 'x'.repeat(70_000)}), 413);
	const undeclared = open(app);
	assert.equal(await send(undeclared, '{}'), 204);
	assert.deepEqual([undeclared.rows('feedback').length, undeclared.rows('replays').length], [1, 0]);
	// a server without this part takes what they wrote, and has no place for the game
	const without = setup();
	assert.equal(await send(without, '{}'), 204);
	assert.deepEqual([without.rows('feedback').length, without.rows('replays').length], [1, 0]);
});
test('a long one is not sent in the way that a browser refuses for it', async () => {
	const s = open({...app, replay: {}});
	const sent: RequestInit[] = [];
	const feedback = createFeedback({app, api: 'https://debrief.example', build: 'main', fetch: fetchOf(s, sent)});
	assert.equal(await feedback.send('short', '', '{}'), true);
	assert.equal(await feedback.send('long', '', '"'.repeat(200_000)), true);
	assert.deepEqual(sent.map(({keepalive}) => keepalive), [true, false]);
	assert.equal(s.rows('replays')[1].replay.length, 200_000);
});
