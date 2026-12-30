import {createServer} from '@etherplay/debrief-server';
import {counts} from '@etherplay/debrief-server/counts';
import {errors} from '@etherplay/debrief-server/errors';
import {feedback} from '@etherplay/debrief-server/feedback';
import {apps} from './apps.js';

interface Env {
	DB: D1Database;
}
const server = createServer<Env>({apps, parts: [counts, errors, feedback], getDB: (env) => env.DB});

export default {
	fetch: (request, env) => server.fetch(request as unknown as globalThis.Request, env),
	scheduled: (_event, env) => server.clean(env),
} satisfies ExportedHandler<Env>;
