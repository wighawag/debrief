// Usage: PORT=2000 DB=debrief.db APPS=./apps.json node server.mjs
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {serve} from '@hono/node-server';
import {createServer} from '@etherplay/debrief-server';
import {counts} from '@etherplay/debrief-server/counts';
import {errors} from '@etherplay/debrief-server/errors';
import {feedback} from '@etherplay/debrief-server/feedback';

const {PORT = '2000', DB = 'debrief.db', APPS = './apps.json'} = process.env;
const file = new DatabaseSync(DB);
for (const one of ['counts', 'errors', 'feedback', 'refs'])
	file.exec(readFileSync(fileURLToPath(import.meta.resolve(`@etherplay/debrief-server/schema/${one}.sql`)), 'utf8'));

const statement = (sql, values = []) => ({
	bind: (...more) => statement(sql, more),
	now: () => ({results: file.prepare(sql).all(...values)}),
	all: async () => statement(sql, values).now(),
});
const db = {
	prepare: (sql) => statement(sql),
	// one connection, and nothing waits in between: no other request is in the transaction
	async batch(list) {
		file.exec('BEGIN');
		try {
			const all = list.map((one) => one.now());
			file.exec('COMMIT');
			return all;
		} catch (error) {
			file.exec('ROLLBACK');
			throw error;
		}
	},
};
const server = createServer({
	apps: JSON.parse(readFileSync(APPS, 'utf8')),
	parts: [counts, errors, feedback],
	getDB: () => db,
});
const clean = () => server.clean().catch((error) => console.error('could not clean', error));
void clean();
setInterval(clean, 86_400_000).unref();
serve({fetch: (request) => server.fetch(request), port: Number(PORT)}, ({port}) => console.log(`listening on ${port}`));
