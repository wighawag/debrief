import assert from 'node:assert/strict';
import {test} from 'node:test';
import {allowAccess} from '../packages/debrief-server/src/access.ts';
import {createDashboard} from '../packages/debrief-server/src/dashboard.ts';
import type {PartName, Report} from '../packages/debrief-server/src/read.ts';
import type {Database} from '../packages/debrief-server/src/index.ts';
import {NOW} from './helpers.ts';
import {kept, report} from './kept.ts';

const at = (path: string, init?: RequestInit) => new Request(`https://dash.example${path}`, init);
function open(k = kept(), allow: any = () => true, parts?: PartName[], replayPage?: (app: string) => string | undefined, reports: Report[] = [report]) {
	const db = {prepare: (sql: string) => ({all: async () => ({results: k.all(sql)})})} as unknown as Database;
	const board = createDashboard({getDB: () => db, allow, reports, parts, replayPage, now: () => NOW});
	return async (path: string, init?: RequestInit) => {
		const answer = await board.fetch(at(path, init), undefined);
		return {status: answer.status, text: await answer.text(), headers: answer.headers};
	};
}

test('nothing is shown without a clear yes', async () => {
	const refusals = [() => false, () => undefined, () => 'yes', () => 1, async () => false];
	for (const allow of refusals) for (const path of ['/', '/app/game', '/style.css', '/nothing']) assert.equal((await open(kept(), allow)(path)).status, 403);
	assert.equal((await open(kept(), () => { throw new Error('x'); })('/')).status, 500);
	const k = kept();
	k.wrote(0, 'a secret');
	assert.doesNotMatch((await open(k, () => false)('/app/game?tab=feedback')).text, /secret|Game/);
});
test('every app, and one', async () => {
	const k = kept();
	k.count(0, 'start', 40);
	k.count(0, 'stage:1', 30);
	k.count(0, 'stage:2', 10);
	k.error(0, 0, 'It broke');
	k.wrote(0, 'More please');
	const get = open(k);
	const all = await get('/');
	assert.equal(all.status, 200);
	assert.match(all.text, /The Game/);
	assert.match(all.text, /10 of 40 \(25%\)/);
	assert.match(all.text, /It broke/);
	const one = (await get('/app/game?days=30')).text;
	assert.match(one, /40 new players in 30 days/);
	assert.match(one, /The biggest loss: 20 players/);
	assert.match((await get('/app/game?tab=errors')).text, /at \[hidden\]\/x\.js/);
	assert.match((await get('/app/game?tab=feedback')).text, /More please/);
	for (const path of ['/app/nobody', '/app/', '/app/a/b', '/x', '/app/GAME']) assert.equal((await get(path)).status, 404, path);
	for (const query of ['?tab=x&days=x', '?days=999999']) assert.equal((await get(`/app/game${query}`)).status, 200);
	assert.equal((await get('/', {method: 'POST', body: 'x'})).status, 405);
	assert.equal((await get('/', {method: 'HEAD'})).text, '');
});
test('few players: no percentage and no biggest loss', async () => {
	const k = kept();
	k.count(0, 'start', 5);
	k.count(0, 'stage:1', 1);
	const {text} = await open(k)('/app/game');
	assert.match(text, /Only 5 new players/);
	assert.doesNotMatch(text, /%\)|biggest loss/);
});
test('what is not kept is not told to be empty', async () => {
	const get = open(kept(), () => true, ['counts']);
	assert.doesNotMatch((await get('/')).text, /New errors|Feedback/);
	assert.doesNotMatch((await get('/app/game')).text, /Errors|Feedback/);
	assert.match((await get('/app/game?tab=errors')).text, /not kept here/);
});
test('what people wrote stays text', async () => {
	const k = kept();
	const bad = `<script>alert(1)</script>"'><img src=x onerror=alert(1)> https://evil.example &lt;`;
	k.wrote(0, bad);
	k.error(0, 0, bad);
	k.count(0, 'start', 1);
	const get = open(k);
	for (const path of ['/', '/app/game?tab=errors', '/app/game?tab=feedback']) {
		const {text, headers} = await get(path);
		assert.doesNotMatch(text, /<script>|<img|href="https:/, path);
		assert.match(headers.get('content-security-policy')!, /default-src 'none'.*script-src 'self'/);
	}
	assert.match((await get('/app/game?tab=feedback')).text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;&quot;&#39;&gt;&lt;img src=x onerror=alert\(1\)&gt; https:\/\/evil\.example &amp;lt;/);
});

const TEAM = 'my-team';
const b64 = (data: string | Uint8Array) => Buffer.from(data).toString('base64url');
async function access() {
	const rsa = {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1])};
	const make = () => crypto.subtle.generateKey(rsa, true, ['sign', 'verify']) as Promise<CryptoKeyPair>;
	const [right, wrong] = [await make(), await make()];
	const asked: string[] = [];
	const time = {now: NOW};
	const keys = [{...(await crypto.subtle.exportKey('jwk', right.publicKey)), kid: 'k1'}];
	const allow = allowAccess({
		team: TEAM, audience: 'this-app', emails: ['Me@Example.com'], now: () => time.now,
		fetch: async (url) => (asked.push(String(url)), Response.json({keys})),
	});
	const token = async (body: object = {}, {key = right.privateKey, head = {}} = {}) => {
		const text = `${b64(JSON.stringify({alg: 'RS256', kid: 'k1', ...head}))}.${b64(JSON.stringify({iss: `https://${TEAM}.cloudflareaccess.com`, aud: ['this-app'], email: 'me@example.com', exp: NOW / 1000 + 60, nbf: NOW / 1000 - 60, ...body}))}`;
		return `${text}.${b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(text))))}`;
	};
	const enters = (text?: string) => allow(at('/', text === undefined ? {} : {headers: {'cf-access-jwt-assertion': text}}));
	return {token, enters, asked, wrong, keys, time};
}
test('Access: who is signed in and listed enters, and the keys are asked for once', async () => {
	const {token, enters, asked} = await access();
	assert.equal(await enters(await token()), true);
	assert.equal(await enters(await token({email: 'ME@example.com', aud: 'this-app'})), true);
	assert.deepEqual(asked, [`https://${TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`]);
});
test('Access: a new key is asked for at once, and an unknown one not again and again', async () => {
	const {token, enters, asked, keys, time} = await access();
	assert.equal(await enters(await token()), true);
	keys[0].kid = 'k2';
	const next = await token({}, {head: {kid: 'k2'}});
	assert.equal(await enters(next), false);
	assert.equal(asked.length, 1);
	time.now += 61_000;
	assert.equal(await enters(await token({exp: NOW / 1000 + 600}, {head: {kid: 'k2'}})), true);
	for (let i = 0; i < 5; i++) assert.equal(await enters(await token({exp: NOW / 1000 + 600}, {head: {kid: 'k3'}})), false);
	assert.equal(asked.length, 2);
});
test('Access: nobody else does', async () => {
	const {token, enters, wrong} = await access();
	assert.equal(await enters(), false);
	for (const text of ['', 'x', 'a.b.c', 'x'.repeat(20_000)]) assert.equal(await enters(text), false);
	const bodies = [{email: 'you@example.com'}, {email: undefined}, {aud: ['another-app']}, {aud: undefined}, {iss: 'https://evil.cloudflareaccess.com'}, {exp: NOW / 1000 - 1}, {exp: undefined}, {nbf: NOW / 1000 + 600}];
	for (const body of bodies) assert.equal(await enters(await token(body)), false, JSON.stringify(body));
	assert.equal(await enters(await token({}, {key: wrong.privateKey})), false, 'another key');
	for (const head of [{alg: 'none'}, {alg: 'HS256'}, {kid: 'k2'}]) assert.equal(await enters(await token({}, {head})), false, JSON.stringify(head));
	const [head, , signature] = (await token()).split('.');
	const [, body] = (await token({email: 'me@example.com', exp: NOW})).split('.');
	assert.equal(await enters(`${head}.${body}.${signature}`), false, 'the signature of another');
	assert.throws(() => allowAccess({team: TEAM, audience: 'x', emails: []}));
});
test('a game that came with feedback opens on its own page, and only from there', async () => {
	const k = kept();
	const hostile = '{"seed":"\'><script>x</script> é &quot;"}';
	k.wrote(0, 'I lost');
	k.played(hostile);
	k.wrote(0, 'No game');
	const page = 'https://game.example/secret-abc/replay/';
	const get = open(k, () => true, undefined, (app) => (app === 'game' ? page : undefined));
	const list = (await get('/app/game?tab=feedback')).text;
	assert.equal(list.match(/Watch their game/g)?.length, 1);
	assert.doesNotMatch(list, /secret-abc/);
	const {status, text, headers} = await get('/app/game/replay/1');
	assert.equal(status, 200);
	const href = /data-go href="([^"]+)"/.exec(text)![1];
	assert.ok(href.startsWith(`${page}#`));
	assert.equal(decodeURIComponent(href.slice(page.length + 1).replaceAll('&#39;', "'")), hostile);
	assert.doesNotMatch(text, /<script>x/);
	assert.equal(headers.get('referrer-policy'), 'no-referrer');
	for (const path of ['/app/game/replay/2', '/app/game/replay/99', '/app/other/replay/1', '/app/game/replay/x', '/app/game/replay/', "/app/game/replay/1'"]) assert.equal((await get(path)).status, 404, path);
	assert.equal((await open(k, () => false, undefined, () => page)('/app/game/replay/1')).status, 403);
	// where no page plays them they are not read, and not told
	const without = open(k);
	assert.doesNotMatch((await without('/app/game?tab=feedback')).text, /Watch/);
	assert.equal((await without('/app/game/replay/1')).status, 404);
});
test('games that came by themselves are told by level, the most first, and open', async () => {
	const k = kept();
	const page = 'https://game.example/secret-abc/replay/';
	k.count(0, 'stage:1', 9);
	k.count(0, 'stage:2', 4);
	for (let i = 0; i < 23; i++) k.sent('2');
	k.sent('2', 'left');
	const id = k.sent('1', '<b>', 1, '{"seed":"é"}');
	k.sent('1', 'lost', 8);
	k.sent('2', 'lost', 0, 'of another', 'other');
	const reports = [{...report, games: {title: 'Fights', names: {2: 'Rubble & <i>'}, opened: 'stage:{level}', done: 'stage:{level}', ends: {lost: 'Lost', left: 'Left before the end'}, steps: 'turns'}}];
	const get = open(k, () => true, undefined, (app) => (app === 'game' ? page : undefined), reports);
	const {text} = await get('/app/game?tab=games');
	assert.match(text, /Fights \(25\)/);
	assert.match(text, /2\. Rubble &amp; &lt;i&gt;[\s\S]*4 opened it, 4 finished it[\s\S]*Lost: 23, Left before the end: 1[\s\S]*These are 21 of 24[\s\S]*<b>1<\/b>[\s\S]*&lt;b&gt;, 12 turns/);
	assert.doesNotMatch(text, /secret-abc|of another/);
	const opened = await get(`/app/game/game/${id}`);
	assert.equal(opened.status, 200);
	assert.ok(opened.text.includes(`data-go href="${page}#${encodeURIComponent('{"seed":"é"}')}"`));
	assert.match(opened.text, /tab=games/);
	for (const path of [`/app/other/game/${id}`, `/app/game/game/${id.slice(1)}`, `/app/game/game/${'0'.repeat(32)}`, `/app/game/replay/${id}`]) assert.equal((await get(path)).status, 404, path);
	assert.equal((await open(k, () => false, undefined, () => page, reports)(`/app/game/game/${id}`)).status, 403);
	// without a report for them the table is not read, and may not be there
	assert.doesNotMatch((await open(k)('/app/game')).text, /Games|Fights/);
	assert.match((await open(k)('/app/game?tab=games')).text, /not kept here/);
	assert.doesNotMatch((await open(k, () => true, undefined, undefined, reports)('/app/game?tab=games')).text, /class="watch"/);
});
