/**
 * What was kept, as one object per app: for the `debrief summary` command, an agent, or a
 * page of your own. It only reads. What people wrote, and the words of an error, are under
 * `untrusted`: text to report, never instructions to follow.
 */
import {DAY_MS, isCounted, refOf, type App} from '@etherplay/debrief/app';

/** How to read one app. Plain data, and never for the app's page. */
export interface Report {
	app: string;
	title?: string;
	/** what is counted once for each new player */
	began?: string;
	/** how far they get, in order: what is counted, and its name for people */
	steps?: [what: string, label: string][];
	/** who comes back: what is counted, its name, and the days after which it can be known */
	back?: [what: string, label: string, days: number][];
	/** the links that players come by, and their names for people: `{reddit: 'The post on Reddit'}`. `{}` shows them as they are. Needs `began` */
	refs?: Record<string, string>;
	/** games that were sent by themselves, by level */
	games?: GamesReport;
	/** regular expressions for what nobody is to read, as a secret folder in an address */
	hide?: string[];
}
export interface GamesReport {
	/** what the games are called. Default `Games` */
	title?: string;
	/** the name of each level */
	names?: Record<string, string>;
	/** what is counted once for each player who opened a level, and who finished it, with `{level}` in it: `start:{level}` */
	opened?: string;
	done?: string;
	/** how one ended, for people: `{lost: 'Lost', left: 'Left before the end'}` */
	ends?: Record<string, string>;
	/** what `steps` are: `turns` */
	steps?: string;
}
export const defineReport = <const R extends Report>(report: R): R => report;

/** What a report names and the app does not count: it would be 0 for ever. */
export function unknownIn(report: Report, app: App): string[] {
	const {opened, done, names = {}} = report.games ?? {};
	const levels = [opened, done].flatMap((what) => (what ? Object.keys(names).map((level) => what.replace('{level}', level)) : []));
	const named = [levels, report.began ?? [], (report.steps ?? []).map(([what]) => what), (report.back ?? []).map(([what]) => what)].flat();
	const links = Object.keys(report.refs ?? {}).filter((ref) => !app.counts || refOf(ref, app.counts) !== ref);
	return [...named.filter((what) => !app.counts || !isCounted(what, app.counts)), ...links.map((ref) => `ref ${ref}`)];
}

export type PartName = 'counts' | 'errors' | 'feedback' | 'replays' | 'games' | 'refs';
/** those that are read when nothing else is asked for */
export const PARTS: PartName[] = ['counts', 'errors', 'feedback'];
export interface ReadOptions {
	/** runs all of these, and gives the rows of each. They hold no text from outside. */
	query: (sql: string[]) => Promise<any[][]>;
	reports?: Report[];
	/** the tables that are there. Default: `PARTS`, all but `replays`, `games` and `refs` */
	parts?: PartName[];
	/** only this app */
	app?: string;
	/** Default 7 */
	days?: number;
	/** the last day of the period, in days since 1970. Default: today */
	until?: number;
	now?: number;
}
export interface Share {
	players: number;
	of: number;
	/** null below `ENOUGH` players: it would say more than is known */
	percent: number | null;
}
export interface AppSummary {
	app: string;
	title: string;
	/** null where no report says what a new player is */
	players: {began: number; before: number; perDay: number[]; tooFewToCompare: boolean} | null;
	steps: ({what: string; label: string} & Share)[];
	/** of the latest players for whom it can be known: those who began `from` to `to` */
	back: ({what: string; label: string; from: string; to: string} & Share)[];
	/** no new player for two whole days, where there usually are some */
	quiet: {usualPerDay: number} | null;
	/** without steps to tell, all that was counted */
	counted: {what: string; players: number}[];
	/** `total` and `fresh`, those new in the period, can be more than what is listed. null: not read */
	errors: {total: number; fresh: number; list: ErrorSummary[]} | null;
	feedback: {total: number; list: FeedbackSummary[]} | null;
	/** the links by which players of the period first came, those of most players first, at most `MOST_REFS`. null: not read, or the report has no `refs` or no `began` */
	refs: {total: number; players: number; list: RefSummary[]} | null;
	/** sent by themselves in the period, those of the level with the most first */
	games: {total: number; levels: LevelSummary[]} | null;
}
export interface RefSummary {
	/** where an app takes `any`, a stranger can have written it */
	ref: string;
	label: string;
	players: number;
	steps: ({what: string; label: string} & Share)[];
}
export interface LevelSummary {
	level: string;
	name: string;
	/** of the players who began in the period, and null where no report says how that is counted */
	players: {opened: number; done: number} | null;
	ends: {ended: string; label: string; total: number}[];
	/** the latest of each end, at most `MOST_OF_A_LEVEL`. In no order within a day */
	list: {id: string; day: string; ended: string; label: string; steps: number}[];
}
export interface ErrorSummary {
	id: string;
	build: string;
	times: number;
	first: string;
	last: string;
	/** seen for the first time in the period, in that build */
	isNew: boolean;
	untrusted: {message: string; stack: string; about: string};
}
export interface FeedbackSummary {
	id: number;
	build: string;
	day: string;
	/** the player's game came with it. False too where `replays` is not read */
	replay: boolean;
	untrusted: {said: string; about: string};
}
export interface Summary {
	from: string;
	until: string;
	days: number;
	apps: AppSummary[];
}

/** Fewer players than this are told as numbers only. */
export const ENOUGH = 20;
export const MOST_LISTED = 100;
export const MOST_OF_A_LEVEL = 20;
export const MOST_REFS = 20;
const QUIET = {days: 2, usualDays: 14, usual: 2};

export const dateOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const shareOf = (players: number, of: number): Share => ({players, of, percent: of >= ENOUGH ? Math.round((100 * players) / of) : null});

const totalOf = (ends: {total: number}[]) => ends.reduce((all, {total}) => all + total, 0);
/** `level` and `ended` are of the app's own list: the server takes no other */
function levelsOf(rows: any[], report: GamesReport = {}, sum: (what: string) => number): LevelSummary[] {
	const {names = {}, ends = {}, opened, done} = report;
	const labelOf = (ended: string) => (Object.hasOwn(ends, ended) ? ends[ended] : ended);
	const order = Object.keys(ends);
	return [...new Set<string>(rows.map(({level}) => level))]
		.map((level) => {
			const mine = rows.filter((row) => row.level === level);
			const of = (what: string) => sum(what.replace('{level}', level));
			return {
				level,
				name: Object.hasOwn(names, level) ? names[level] : level,
				players: opened && done ? {opened: of(opened), done: of(done)} : null,
				ends: [...new Set<string>(mine.map(({ended}) => ended))]
					.sort((a, b) => order.indexOf(a) - order.indexOf(b))
					.map((ended) => ({ended, label: labelOf(ended), total: mine.find((row) => row.ended === ended).total as number})),
				list: mine.map(({id, day, ended, steps}) => ({id, day: dateOf(day), ended, label: labelOf(ended), steps})),
			};
		})
		.sort((a, b) => totalOf(b.ends) - totalOf(a.ends) || a.level.localeCompare(b.level, 'en', {numeric: true}));
}

function refsOf(rows: any[], {refs = {}, began, steps = []}: Report): RefSummary[] {
	const byRef = new Map<string, Map<string, number>>();
	for (const {ref, what, players} of rows) byRef.set(ref, (byRef.get(ref) ?? new Map()).set(what, players));
	return [...byRef]
		.map(([ref, all]) => {
			const of = (what: string) => all.get(what) ?? 0;
			const players = of(began!);
			const label = Object.hasOwn(refs, ref) ? refs[ref] : ref;
			return {ref, label, players, steps: steps.map(([what, label]) => ({what, label, ...shareOf(of(what), players)}))};
		})
		.filter(({players}) => players)
		.sort((a, b) => b.players - a.players || (a.ref < b.ref ? -1 : 1));
}

export async function read({query, reports = [], parts = PARTS, app, days = 7, until, now = Date.now()}: ReadOptions): Promise<Summary> {
	const today = Math.floor(now / DAY_MS);
	const end = until ?? today;
	// they go into the SQL below
	if (![days, end].every(Number.isInteger) || days < 1 || end > today) throw new Error('not a period');
	const from = end - days + 1;
	// the last day that is over
	const whole = Math.min(end, today - 1);
	const longest = Math.max(0, ...reports.flatMap(({back = []}) => back.map(([, , after]) => after)));
	const oldest = Math.min(from - days, whole - longest - days, whole - QUIET.days - QUIET.usualDays);
	const latest = (table: string, day: string, order: string, more = '') =>
		`SELECT * FROM (SELECT *, COUNT(*) OVER (PARTITION BY app) AS total${more}, ROW_NUMBER() OVER (PARTITION BY app ORDER BY ${order}) AS place FROM ${table} WHERE ${day}) WHERE place <= ${MOST_LISTED} ORDER BY app, place`;
	const sql: Record<PartName, string> = {
		counts: `SELECT app, since, what, SUM(players) AS players FROM debrief_counts WHERE since >= ${oldest} GROUP BY app, since, what`,
		// one that was seen since is still one of the period
		errors: latest('debrief_errors', `last_day >= ${from} AND first_day <= ${end}`, `first_day >= ${from} DESC, last_day DESC, times DESC`, `, SUM(first_day >= ${from}) OVER (PARTITION BY app) AS fresh`),
		feedback: latest('debrief_feedback', `day BETWEEN ${from} AND ${end}`, 'id DESC'),
		games: `SELECT * FROM (SELECT id, app, day, level, ended, steps, COUNT(*) OVER (PARTITION BY app, level, ended) AS total, ROW_NUMBER() OVER (PARTITION BY app, level, ended ORDER BY day DESC, id) AS place FROM debrief_games WHERE day BETWEEN ${from} AND ${end}) WHERE place <= ${MOST_OF_A_LEVEL} ORDER BY app, day DESC, id`,
		// a player east of us can have begun tomorrow
		refs: `SELECT app, ref, what, SUM(players) AS players FROM debrief_refs WHERE since >= ${from}${end < today ? ` AND since <= ${end}` : ''} GROUP BY app, ref, what`,
		replays: `SELECT app, feedback FROM debrief_replays WHERE day BETWEEN ${from} AND ${end}`,
	};
	const found = await query(parts.map((part) => sql[part]));
	const rows = (part: PartName) => found[parts.indexOf(part)] ?? [];

	const names = [...new Set([...reports.map((one) => one.app), ...[...parts.flatMap(rows)].map((row) => String(row.app)).sort()])];
	return {
		from: dateOf(from),
		until: dateOf(end),
		days,
		apps: names.filter((name) => !app || name === app).map((name) => {
			const report = reports.find((one) => one.app === name) ?? {app: name};
			const hidden = (report.hide ?? []).map((one) => new RegExp(one, 'g'));
			const shown = (text: unknown) => hidden.reduce((all, one) => all.replace(one, '[hidden]'), String(text));
			const mine = (part: PartName) => rows(part).filter((row) => row.app === name);
			// a player east of us can have begun tomorrow
			const counts = mine('counts').map((row) => ({...row, since: Math.min(row.since, today)}));
			const sum = (what: string | undefined, first: number, last: number): number =>
				counts.reduce((all, row) => (row.what === what && row.since >= first && row.since <= last ? all + row.players : all), 0);
			const {began, steps = [], back = []} = report;
			const beganNow = sum(began, from, end);
			const usualPerDay = sum(began, whole - QUIET.days - QUIET.usualDays + 1, whole - QUIET.days) / QUIET.usualDays;
			const counted = new Map<string, number>();
			if (!steps.length) for (const {what, since, players} of counts) if (since >= from && since <= end) counted.set(what, (counted.get(what) ?? 0) + players);
			const [errors, feedback] = [mine('errors'), mine('feedback')];
			const games = levelsOf(mine('games'), report.games, (what) => sum(what, from, end));
			const refs = refsOf(mine('refs'), report);
			const replays = new Set(mine('replays').map((row) => row.feedback));
			return {
				app: name,
				title: report.title ?? name,
				players: began
					? {
							began: beganNow,
							before: sum(began, from - days, from - 1),
							perDay: Array.from({length: days}, (_, i) => sum(began, from + i, from + i)),
							tooFewToCompare: beganNow < ENOUGH,
						}
					: null,
				steps: steps.map(([what, label]) => ({what, label, ...shareOf(sum(what, from, end), beganNow)})),
				back: back.map(([what, label, after]) => {
					const last = whole - after;
					const first = last - days + 1;
					return {what, label, from: dateOf(first), to: dateOf(last), ...shareOf(sum(what, first, last), sum(began, first, last))};
				}),
				quiet: began && usualPerDay >= QUIET.usual && !sum(began, whole - QUIET.days + 1, end) ? {usualPerDay: Math.round(usualPerDay)} : null,
				counted: [...counted].map(([what, players]) => ({what, players})).sort((a, b) => b.players - a.players),
				errors: !parts.includes('errors') ? null : {
					total: errors[0]?.total ?? 0,
					fresh: errors[0]?.fresh ?? 0,
					list: errors.map((row) => ({
						id: row.id,
						build: shown(row.build),
						times: row.times,
						first: dateOf(row.first_day),
						last: dateOf(row.last_day),
						isNew: row.first_day >= from,
						untrusted: {message: shown(row.message), stack: shown(row.stack), about: shown(row.about)},
					})),
				},
				feedback: !parts.includes('feedback') ? null : {
					total: feedback[0]?.total ?? 0,
					list: feedback.map((row) => ({id: row.id, build: shown(row.build), day: dateOf(row.day), replay: replays.has(row.id), untrusted: {said: shown(row.said), about: shown(row.about)}})),
				},
				refs: !parts.includes('refs') || !began || !report.refs ? null : {
					total: refs.length,
					players: refs.reduce((all, {players}) => all + players, 0),
					list: refs.slice(0, MOST_REFS).map((one) => ({...one, ref: shown(one.ref), label: shown(one.label)})),
				},
				games: !parts.includes('games') ? null : {total: games.reduce((all, {ends}) => all + totalOf(ends), 0), levels: games},
			};
		}),
	};
}
