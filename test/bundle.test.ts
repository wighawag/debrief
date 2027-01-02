import assert from 'node:assert/strict';
import {test} from 'node:test';
import {gzipSync} from 'node:zlib';
import {build} from 'esbuild';

/** what each part has and the others do not */
const MARKS = {counts: /13 months|"old"/, errors: /unhandledrejection/, feedback: /"feedback"/, replay: /"actions"/, games: /"told"/};
async function bundle(contents: string) {
	const {outputFiles} = await build({
		stdin: {contents, resolveDir: new URL('../packages', import.meta.url).pathname, loader: 'ts'},
		bundle: true, minify: true, format: 'esm', write: false,
	});
	return outputFiles[0].text;
}
const PARTS = {
	counts: `import {createCounts} from './debrief/src/counts.ts'; createCounts(globalThis.o);`,
	errors: `import {createErrors} from './debrief/src/errors.ts'; createErrors(globalThis.o);`,
	feedback: `import {createFeedback} from './debrief/src/feedback.ts'; createFeedback(globalThis.o);`,
	replay: `import {createReplay} from './debrief/src/replay.ts'; createReplay(globalThis.o);`,
	games: `import {createGames} from './debrief/src/games.ts'; createGames(globalThis.o);`,
};
for (const [name, contents] of Object.entries(PARTS))
	test(`page: ${name} brings none of the others`, async (t) => {
		const text = await bundle(contents);
		for (const [other, mark] of Object.entries(MARKS)) assert.equal(mark.test(text), other === name, other);
		const size = gzipSync(text).length;
		t.diagnostic(`${name}: ${size} bytes gzipped`);
		assert.ok(size < 1500, `${size}`);
	});
test('page: what records a game brings nothing that plays one', async () => {
	assert.doesNotMatch(await bundle(PARTS.replay), /goTo|JSON\.parse/);
});
test('page: imported and not used, nothing is left', async () => {
	assert.equal((await bundle(`import './debrief/src/counts.ts'; import {createErrors} from './debrief/src/errors.ts'; import {createFeedback} from './debrief/src/feedback.ts'; import {createReplay} from './debrief/src/replay.ts'; import {createGames} from './debrief/src/games.ts';`)).trim(), '');
});
test('server: with counts alone, no way to keep errors or feedback is in it', async () => {
	const text = await bundle(`import {createServer} from './debrief-server/src/index.ts'; import {counts} from './debrief-server/src/counts.ts'; globalThis.s = createServer({apps: [], parts: [counts], getDB: globalThis.d});`);
	assert.match(text, /debrief_counts/);
	assert.match(text, /debrief_refs/);
	assert.doesNotMatch(text, /debrief_errors|debrief_feedback/);
});
test('the dashboard has no word that writes, and nothing that takes', async () => {
	const text = await bundle(`import {createDashboard} from './debrief-server/src/dashboard.ts'; import {allowAccess} from './debrief-server/src/access.ts'; globalThis.s = createDashboard(globalThis.o); globalThis.a = allowAccess(globalThis.o);`);
	assert.match(text, /debrief_counts/);
	assert.doesNotMatch(text, /\b(INSERT|UPDATE|DELETE|REPLACE|DROP|ALTER|CREATE|PRAGMA|ATTACH)\b/);
});
test('server: with feedback alone, no way to keep a game is in it', async () => {
	const text = await bundle(`import {createServer} from './debrief-server/src/index.ts'; import {feedback} from './debrief-server/src/feedback.ts'; globalThis.s = createServer({apps: [], parts: [feedback], getDB: globalThis.d});`);
	assert.match(text, /debrief_feedback/);
	assert.doesNotMatch(text, /replay|debrief_games/);
});
test('server: nothing that reads is in the one that collects', async () => {
	const text = await bundle(`import {createServer} from './debrief-server/src/index.ts'; import {counts} from './debrief-server/src/counts.ts'; import {errors} from './debrief-server/src/errors.ts'; import {feedbackWithReplay} from './debrief-server/src/replay.ts'; import {games} from './debrief-server/src/games.ts'; globalThis.s = createServer({apps: [], parts: [counts, errors, feedbackWithReplay, games], getDB: globalThis.d});`);
	assert.doesNotMatch(text, /SELECT \*|<!doctype/);
});
