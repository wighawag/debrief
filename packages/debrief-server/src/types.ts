import type {App} from '@etherplay/debrief/app';

/** What is used of a database. `RemoteSQL` of remote-sql and Cloudflare's `D1Database` both fit. */
export interface Statement {
	bind(...values: any[]): Statement;
	all<T = any>(): Promise<{results: T[]}>;
}
export interface Database {
	prepare(sql: string): Statement;
	batch(list: any[]): Promise<unknown>;
}

/** One thing the server can do. What is not given to `createServer` is not in the bundle. */
export interface Part {
	path: string;
	/** the most of a request, in characters */
	most: number;
	uses(app: App): boolean;
	/** the status to answer with */
	take(request: {app: App; build: string; body: Record<string, unknown>; db: Database; today: number}): Promise<number>;
	/** what is to be deleted by now */
	clean?(app: App, db: Database, today: number): Statement | Statement[];
}
