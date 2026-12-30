#!/usr/bin/env node
// Reads what a debrief server keeps. It only reads, and the server itself has no address to read from.
import {spawnSync} from 'node:child_process';
import {parseArgs} from 'node:util';

const USAGE = `debrief counts|errors|feedback [app] [--days N] [--build B] [--json]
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
			days: {type: 'string', default: '30'},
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
	values: {days, build, json, d1, config, file},
	positionals: [what, app],
} = args;
if (!['counts', 'errors', 'feedback'].includes(what) || !d1 === !file || !/^\d{1,5}$/.test(days)) fail(USAGE);
// they go into the SQL below
for (const text of [app, build]) if (text !== undefined && !/^[A-Za-z0-9._-]+$/.test(text)) fail(`not a name: ${text}`);

const from = Math.floor(Date.now() / 86_400_000) - Number(days);
const and = (app ? ` AND app = '${app}'` : '') + (build ? ` AND build = '${build}'` : '');
const sql = {
	counts: `SELECT app, what, SUM(players) AS players FROM debrief_counts WHERE since >= ${from}${and} GROUP BY app, what ORDER BY app, players DESC, what`,
	errors: `SELECT * FROM debrief_errors WHERE last_day >= ${from}${and} ORDER BY last_day DESC, times DESC LIMIT 200`,
	feedback: `SELECT * FROM debrief_feedback WHERE day >= ${from}${and} ORDER BY id DESC LIMIT 200`,
}[what];

async function read() {
	if (file) {
		const {DatabaseSync} = await import('node:sqlite');
		return new DatabaseSync(file, {readOnly: true}).prepare(sql).all();
	}
	const [cmd, ...pre] = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', '--yes', 'wrangler@4'];
	const run = spawnSync(cmd, [...pre, 'd1', 'execute', d1, '--remote', '--json', '--command', sql, ...(config ? ['--config', config] : [])], {encoding: 'utf8'});
	if (run.status !== 0) fail(`wrangler failed: is it signed in to Cloudflare?\n${run.stderr ?? ''}`);
	return JSON.parse(run.stdout.slice(run.stdout.indexOf('[')))[0].results;
}
const rows = await read();
const date = (day) => new Date(day * 86_400_000).toISOString().slice(0, 10);
// What people wrote goes to a terminal: without the characters that would command it.
const clean = (text) => String(text).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
if (json) console.log(JSON.stringify(rows, null, 2));
else if (!rows.length) console.log('nothing');
else if (what === 'counts') for (const r of rows) console.log(`${String(r.players).padStart(7)}  ${app ? '' : `${r.app}  `}${r.what}`);
else if (what === 'errors')
	for (const r of rows) console.log(clean(`\n${r.times}x  ${r.app} ${r.build}  ${date(r.first_day)} to ${date(r.last_day)}\n${r.message}\n${r.stack}\n${r.about}`));
else for (const r of rows) console.log(clean(`\n#${r.id}  ${r.app} ${r.build}  ${date(r.day)}\n${r.said || '(nothing said)'}${r.about ? `\n---\n${r.about}` : ''}`));
