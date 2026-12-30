/**
 * The server, for any number of apps, on anything that has `Request` and `Response`.
 * It reads no address, browser name or cookie, and logs nothing. Turn off the logs of
 * what it runs on too: they would hold visitors' addresses.
 */
import {DAY_MS, type App} from '@etherplay/debrief/app';
import type {Database, Part} from './types.ts';
export type {Database, Part, Statement} from './types.ts';

export interface ServerOptions<Env> {
	apps: App[];
	parts: Part[];
	getDB: (env: Env) => Database;
	/** the app of requests without a name in their address, as `/counted` */
	defaultApp?: string;
	now?: () => number;
}
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function createServer<Env = unknown>({apps, parts, getDB, defaultApp, now = Date.now}: ServerOptions<Env>) {
	const known = new Map(
		apps.map((app) => {
			if (!/^[a-z0-9-]{1,60}$/.test(app.name)) throw new Error(`not a name for an app: ${app.name}`);
			const origins = app.origins.map((one) => new RegExp(`^${one.split('*').map(escaped).join('[a-z0-9-]+')}$`));
			const build = new RegExp(`^(?:${app.builds ?? '[A-Za-z0-9._-]{1,60}'})$`);
			return [app.name, {app, origins, build}] as const;
		}),
	);
	if (known.size !== apps.length) throw new Error('two apps have the same name');
	if (defaultApp !== undefined && !known.has(defaultApp)) throw new Error(`no such app: ${defaultApp}`);

	return {
		async fetch(request: Request, env: Env): Promise<Response> {
			const headers = new Headers({'cache-control': 'no-store', vary: 'origin'});
			const say = (status: number) => new Response(null, {status, headers});
			const path = new URL(request.url).pathname.slice(1).split('/');
			if (path.length === 1 && defaultApp !== undefined) path.unshift(defaultApp);
			const found = path.length === 2 ? known.get(path[0]) : undefined;
			const part = found && parts.find((one) => one.path === path[1] && one.uses(found.app));
			if (!found || !part) return say(404);

			const origin = request.headers.get('origin') ?? '';
			if (!found.origins.some((one) => one.test(origin))) return say(403);
			headers.set('access-control-allow-origin', origin);
			if (request.method === 'OPTIONS') {
				headers.set('access-control-allow-methods', 'POST');
				headers.set('access-control-allow-headers', 'content-type');
				headers.set('access-control-max-age', '86400');
				return say(204);
			}
			if (request.method !== 'POST') return say(405);
			// 4 bytes at most for a character
			if (Number(request.headers.get('content-length')) > part.most * 4) return say(413);
			const text = await request.text();
			if (text.length > part.most) return say(413);
			let body: unknown;
			try {
				body = JSON.parse(text);
			} catch {
				return say(400);
			}
			if (!body || typeof body !== 'object') return say(400);
			const {build} = body as {build?: unknown};
			if (typeof build !== 'string' || !found.build.test(build)) return say(400);
			const today = Math.floor(now() / DAY_MS);
			return say(await part.take({app: found.app, build, body: body as Record<string, unknown>, db: getDB(env), today}));
		},
		/** Deletes what was kept long enough. To be run every day. */
		async clean(env: Env): Promise<void> {
			const db = getDB(env);
			const today = Math.floor(now() / DAY_MS);
			const all = apps.flatMap((app) => parts.flatMap((part) => part.clean?.(app, db, today) ?? []));
			if (all.length) await db.batch(all);
		},
	};
}
