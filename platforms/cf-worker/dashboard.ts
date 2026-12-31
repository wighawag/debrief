import {allowAccess} from '@etherplay/debrief-server/access';
import {createDashboard} from '@etherplay/debrief-server/dashboard';
import {reports} from './reports.js';

interface Env {
	DB: D1Database;
	ACCESS_TEAM: string;
	ACCESS_AUDIENCE: string;
	/** with commas between */
	ACCESS_EMAILS: string;
}
let allow: ReturnType<typeof allowAccess> | undefined;
const dashboard = createDashboard<Env>({
	reports,
	getDB: (env) => env.DB,
	allow: (request, env) =>
		(allow ??= allowAccess({team: env.ACCESS_TEAM, audience: env.ACCESS_AUDIENCE, emails: env.ACCESS_EMAILS.split(',').map((one) => one.trim()).filter(Boolean)}))(request),
});

export default {
	fetch: (request, env) => dashboard.fetch(request as unknown as globalThis.Request, env),
} satisfies ExportedHandler<Env>;
