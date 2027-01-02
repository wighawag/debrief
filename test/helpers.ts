import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {defineApp} from '../packages/debrief/src/app.ts';
import {counts} from '../packages/debrief-server/src/counts.ts';
import {errors} from '../packages/debrief-server/src/errors.ts';
import {feedback} from '../packages/debrief-server/src/feedback.ts';
import type {App} from '../packages/debrief/src/app.ts';
import {createServer, type Database, type Part, type Statement} from '../packages/debrief-server/src/index.ts';

export const DAY = 86_400_000;
export const NOW = Date.UTC(2026, 11, 30, 12);
export const TODAY = Math.floor(NOW / DAY);
export const SITE = 'https://game.example';
export const game = defineApp({
	name: 'game',
	origins: [SITE, 'https://*.game.pages.dev'],
	builds: 'main|\\d{4}-\\d\\d-\\d\\d',
	counts: {events: ['start', 'week', 'stage:{stage}', 'fall:{why}:{stage}'], values: {stage: {from: 1, to: 64}, why: ['trust', 'other']}},
	errors: {aDay: 3},
	feedback: {aDay: 3},
});
export const quiet = defineApp({name: 'quiet', origins: ['https://quiet.example'], counts: {events: ['start']}});

export function setup(options: {apps?: App[]; parts?: Part[]; defaultApp?: string} = {}) {
	const file = new DatabaseSync(':memory:');
	for (const one of ['counts', 'errors', 'feedback', 'replays', 'games', 'refs']) file.exec(readFileSync(new URL(`../packages/debrief-server/schema/${one}.sql`, import.meta.url), 'utf8'));
	const statement = (sql: string, values: any[] = []): Statement => ({
		bind: (...more) => statement(sql, more),
		all: async () => ({results: file.prepare(sql).all(...values) as any[]}),
	});
	const db: Database = {prepare: (sql) => statement(sql), batch: (list) => Promise.all(list.map((one) => one.all()))};
	let time = NOW;
	const server = createServer({apps: [game, quiet], parts: [counts, errors, feedback], getDB: () => db, now: () => time, ...options});
	return {
		server,
		later: (days: number) => void (time += days * DAY),
		date: () => new Date(time),
		rows: (table: string) => file.prepare(`SELECT * FROM debrief_${table}`).all().map((row) => ({...row})) as any[],
		post: async (path: string, body: unknown, {origin = SITE, method = 'POST'} = {}) =>
			server.fetch(
				new Request(`https://debrief.example${path}`, {
					method,
					headers: origin ? {origin} : {},
					...(method === 'POST' ? {body: typeof body === 'string' ? body : JSON.stringify(body)} : {}),
				}),
				undefined,
			),
	};
}
/** a browser's `fetch`, to that server */
export const fetchOf =
	(s: ReturnType<typeof setup>, sent: RequestInit[] = []): typeof fetch =>
	async (url, init) => {
		sent.push(init!);
		return s.post(new URL(String(url)).pathname, init!.body);
	};
export function box(first: Record<string, string> = {}) {
	const kept = new Map(Object.entries(first));
	return {
		kept,
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value),
		removeItem: (key: string) => void kept.delete(key),
	};
}
export const settled = () => new Promise((resolve) => setTimeout(resolve, 15));
