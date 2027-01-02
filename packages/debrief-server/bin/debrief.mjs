#!/usr/bin/env node
// Reads what a debrief server keeps. It only reads, and the server itself has no address to read from.
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

const USAGE = `debrief summary [app] [--days N] [--until YYYY-MM-DD|yesterday] [--reports <file>] [--parts counts,errors,feedback,replays,games,refs] [--json]
  every app: new players, how far they get, who comes back, errors, feedback. Default 7 days.
  A player's day is their own, that of errors and feedback is UTC. <file>: JSON, or a module whose default export is the list
debrief counts|errors|feedback [app] [--days N] [--build B] [--json]
  from Cloudflare D1:  --d1 <database> [--config wrangler.toml]   (wrangler signed in; WRANGLER=<path> for an installed one)
  from a file:         --file <sqlite file>`;
const fail = (why) => {
	console.error(why);
	process.exit(1);
};
let args;
try {
	args = parseArgs({
		allowPositionals: true,
		options: {
			days: {type: 'string'},
			until: {type: 'string'},
			reports: {type: 'string'},
			parts: {type: 'string'},
			build: {type: 'string'},
			json: {type: 'boolean'},
			d1: {type: 'string'},
			config: {type: 'string'},
			file: {type: 'string'},
		},
	});
} catch (error) {
	fail(`${error.message}\n${USAGE}`);
}
const {
	values: {build, json, d1, config, file, until, reports, parts, ...values},
	positionals: [what, app],
} = args;
const summary = what === 'summary';
const days = values.days ?? (summary ? '7' : '30');
const PARTS = ['counts', 'errors', 'feedback'];
if (![...PARTS, 'summary'].includes(what) || (summary ? build : until || reports || parts) || !d1 === !file || !/^\d{1,5}$/.test(days)) fail(USAGE);
// they go into the SQL below
for (const text of [app, build]) if (text !== undefined && !/^[A-Za-z0-9._-]+$/.test(text)) fail(`not a name: ${text}`);

const from = Math.floor(Date.now() / 86_400_000) - Number(days);
const and = (app ? ` AND app = '${app}'` : '') + (build ? ` AND build = '${build}'` : '');
const sql = {
	counts: `SELECT app, what, SUM(players) AS players FROM debrief_counts WHERE since >= ${from}${and} GROUP BY app, what ORDER BY app, players DESC, what`,
	errors: `SELECT * FROM debrief_errors WHERE last_day >= ${from}${and} ORDER BY last_day DESC, times DESC LIMIT 200`,
	feedback: `SELECT * FROM debrief_feedback WHERE day >= ${from}${and} ORDER BY id DESC LIMIT 200`,
}[what];

/** the rows of each */
async function query(list) {
	if (file) {
		const {DatabaseSync} = await import('node:sqlite');
		const db = new DatabaseSync(file, {readOnly: true});
		return list.map((one) => db.prepare(one).all());
	}
	const [cmd, ...pre] = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', '--yes', 'wrangler@4'];
	const run = spawnSync(cmd, [...pre, 'd1', 'execute', d1, '--remote', '--json', '--command', list.join('; '), ...(config ? ['--config', config] : [])], {encoding: 'utf8', maxBuffer: 1 << 28});
	if (run.status !== 0) fail(`wrangler failed: is it signed in to Cloudflare?\n${run.stderr ?? ''}`);
	return JSON.parse(run.stdout.slice(run.stdout.indexOf('['))).map((one) => one.results);
}
// What people wrote goes to a terminal: without the characters that would command it.
const clean = (text) => String(text).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
const [rows] = summary ? [] : await query([sql]);
const date = (day) => new Date(day * 86_400_000).toISOString().slice(0, 10);
if (summary) await summarize();
else if (json) console.log(JSON.stringify(rows, null, 2));
else if (!rows.length) console.log('nothing');
else if (what === 'counts') for (const r of rows) console.log(`${String(r.players).padStart(7)}  ${app ? '' : `${r.app}  `}${r.what}`);
else if (what === 'errors')
	for (const r of rows) console.log(clean(`\n${r.times}x  ${r.app} ${r.build}  ${date(r.first_day)} to ${date(r.last_day)}\n${r.message}\n${r.stack}\n${r.about}`));
else for (const r of rows) console.log(clean(`\n#${r.id}  ${r.app} ${r.build}  ${date(r.day)}\n${r.said || '(nothing said)'}${r.about ? `\n---\n${r.about}` : ''}`));

async function summarize() {
	const {read} = await import('../dist/read.js');
	const today = Math.floor(Date.now() / 86_400_000);
	const last = until === undefined ? today : until === 'yesterday' ? today - 1 : Date.parse(`${until}T00:00:00Z`) / 86_400_000;
	if (!Number.isInteger(last) || last > today || (until && until !== 'yesterday' && date(last) !== until)) fail(`not a day that has begun: ${until}`);
	const tables = parts?.split(',') ?? PARTS;
	if (!tables.every((one) => [...PARTS, 'replays', 'games', 'refs'].includes(one)) || days === '0') fail(USAGE);
	let known = [];
	if (reports !== undefined) known = /\.json$/.test(reports) ? JSON.parse(readFileSync(reports, 'utf8')) : (await import(pathToFileURL(resolve(reports)))).default;
	// without them, what they hide would be shown
	if (!Array.isArray(known)) fail(`no list of reports in ${reports}: a module gives it as its default export`);
	const all = await read({query, reports: known, parts: tables, app, days: Number(days), until: last});
	if (app && !all.apps.length) fail(`nothing is known of ${app}`);
	if (json) return console.log(JSON.stringify(all, null, 2));
	const share = ({players, of, percent}) => (of ? `${players} of ${of}${percent === null ? '' : ` (${percent}%)`}` : 'nobody yet');
	const line = (label, value) => console.log(clean(`  ${label.padEnd(34)} ${value}`));
	const flat = (text, most) => text.replace(/\s+/g, ' ').slice(0, most);
	console.log(`${all.from} to ${all.until}`);
	for (const one of all.apps) {
		console.log(clean(`\n${one.title}`));
		if (one.players) line('new players', `${one.players.began}, ${one.players.before} the ${days} days before`);
		if (one.quiet) line('QUIET', `no new player for two days, usually about ${one.quiet.usualPerDay} a day`);
		for (const step of one.steps) line(step.label, share(step));
		const links = [['came by', one.refs?.list], ['campaign', one.refs?.campaigns.list]].flatMap(([of, list = []]) => list.slice(0, 10).map((link) => ({...link, of})));
		for (const {of, label, players, steps} of links) line(`${of}: ${label}`, `${players}${steps.length ? `, ${steps.at(-1).label}: ${share(steps.at(-1))}` : ''}`);
		if (one.refs) line('came by no link, or not known', Math.max(0, one.players.began - one.refs.players));
		for (const back of one.back) line(`back: ${back.label}`, `${share(back)}, began ${back.from} to ${back.to}`);
		for (const {what, players} of one.counted.slice(0, 20)) line(what, players);
		if (one.errors) line('errors', `${one.errors.total}, ${one.errors.fresh} new`);
		for (const error of (one.errors?.list ?? []).slice(0, 5)) console.log(clean(`    ${error.isNew ? 'new ' : ''}${error.times}x ${error.build}: ${flat(error.untrusted.message, 160)}`));
		if (one.games) line('games sent by themselves', one.games.total);
		for (const {level, name, ends} of (one.games?.levels ?? []).slice(0, 5)) line(`  ${name === level ? level : `${level}. ${name}`}`, ends.map(({label, total}) => `${label}: ${total}`).join(', '));
		if (one.feedback) line('feedback', one.feedback.total);
		for (const {day, replay, untrusted} of (one.feedback?.list ?? []).slice(0, 5)) console.log(clean(`    ${day}${replay ? ' (with their game)' : ''}: ${flat(untrusted.said || '(nothing said)', 300)}`));
	}
}
