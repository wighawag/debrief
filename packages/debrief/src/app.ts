/** One description of an app, used by its page and by the server. Plain data: it can be JSON. */
export interface App {
	/** in the address of every request: lower-case letters, digits and hyphens */
	name: string;
	/** pages that may send. A `*` stands for one part of a host name: `https://*.my-app.pages.dev` */
	origins: string[];
	/** what `build` may be, as a regular expression for the whole of it. Default: 1 to 60 of `A-Za-z0-9._-` */
	builds?: string;
	/** leave out what the app does not use: the server then refuses it */
	counts?: CountsConfig;
	errors?: ErrorsConfig;
	feedback?: FeedbackConfig;
	/** of a game that a player sends with their feedback */
	replay?: ReplayConfig;
	/** of games that are sent by themselves, by who agreed or was told */
	games?: GamesConfig;
}
export interface CountsConfig {
	/** all that may be counted: `start`, or `stage:{stage}` with the values of `stage` listed in `values` */
	events: string[];
	values?: Record<string, string[] | {from: number; to: number}>;
	/**
	 * links that players can come by: a platform, or `platform/campaign`, each in lower case. Of one
	 * that is not listed the platform is taken if that is, and else `other`. Or `any`: 1 to 30 of
	 * `a-z0-9_-` for each of the two, so that a new link needs no new build. Needs `schema/refs.sql`
	 */
	refs?: string[] | 'any';
}
export interface ErrorsConfig {
	/** new ones a day. Default 500 */
	aDay?: number;
	/** days since it was last seen. Default 90 */
	keptDays?: number;
}
export interface FeedbackConfig {
	/** the most of each, in characters. Default 2000 and 6000 */
	said?: number;
	about?: number;
	/** Default 300 */
	aDay?: number;
	/** Default 183 */
	keptDays?: number;
}
export interface ReplayConfig {
	/** the most of one, in characters. Default 200,000, and no more than that */
	most?: number;
	/** after so many the feedback is kept without its game. Default 100 */
	aDay?: number;
}
export interface GamesConfig {
	/** what a game is of: a level, a stage, a chapter */
	levels: string[] | {from: number; to: number};
	/** how one can end: `lost`, `left` */
	ends: string[];
	/** the most of one, in characters. Default 15,000, and no more than that: a long one may not go out while its page is left */
	most?: number;
	/** the most a day, of all levels and of each. Default 200 and 20 */
	aDay?: number;
	aDayEach?: number;
	/** Default 90 */
	keptDays?: number;
}

export const REPLAY_DEFAULTS = {most: 200_000, aDay: 100};
export const GAMES_DEFAULTS = {most: 15_000, aDay: 200, aDayEach: 20, keptDays: 90};
export const FEEDBACK_DEFAULTS = {said: 2000, about: 6000, aDay: 300, keptDays: 183};
export const ERRORS_DEFAULTS = {aDay: 500, keptDays: 90};
/** the most of each, in characters */
export const ERROR_LENGTHS = {message: 500, stack: 4000, about: 2500};
/** After 13 months a browser is counted no more, and forgets what it told. */
export const LASTS_DAYS = 395;
export const MOST_AT_ONCE = 40;
export const DAY_MS = 86_400_000;

/** Only gives the type: the object is returned as it is. */
export const defineApp = <const A extends App>(app: A): A => app;

const isOneOf = (value: string, allowed: string[] | {from: number; to: number} | undefined) => {
	if (!allowed) return false;
	if (Array.isArray(allowed)) return allowed.includes(value);
	return /^(0|[1-9]\d{0,8})$/.test(value) && +value >= allowed.from && +value <= allowed.to;
};
export const isLevel = (level: string, {levels}: Pick<GamesConfig, 'levels'>): boolean => level.length <= 100 && isOneOf(level, levels);
/** what a link is counted under, `platform` or `platform/campaign`: undefined where there is none or the app counts none */
export function refOf(ref: string | null | undefined, {refs}: CountsConfig): string | undefined {
	if (!refs || !ref) return;
	const name = ref.toLowerCase();
	const isTaken = (one: string) => (refs === 'any' ? /^[a-z0-9_-]{1,30}(\/[a-z0-9_-]{1,30})?$/.test(one) : refs.includes(one));
	return [name, name.split('/')[0]].find(isTaken) ?? 'other';
}
export function isCounted(what: unknown, {events, values = {}}: CountsConfig): what is string {
	if (typeof what !== 'string' || what.length > 200) return false;
	const parts = what.split(':');
	return events.some((event) => {
		const pattern = event.split(':');
		return (
			pattern.length === parts.length &&
			pattern.every((part, i) => {
				const name = /^\{(.+)\}$/.exec(part)?.[1];
				return name ? isOneOf(parts[i], Object.hasOwn(values, name) ? values[name] : undefined) : part === parts[i];
			})
		);
	});
}
