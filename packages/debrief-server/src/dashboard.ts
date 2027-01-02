/**
 * A page to look at every app. It is a program of its own: the server that collects has no
 * address to read from. It only reads, and shows nothing to whom `allow` does not let in.
 */
import {PARTS, read, type AppSummary, type PartName, type RefsSummary, type Report, type Share, type Summary} from './read.ts';
import {SCRIPT, STYLE} from './dashboard-look.ts';
import type {Database} from './types.ts';

export interface DashboardOptions<Env> {
	getDB: (env: Env) => Database;
	/** who may look. Only `true` lets in: `allowAccess` for Cloudflare Access */
	allow: (request: Request, env: Env) => boolean | Promise<boolean>;
	reports?: Report[];
	/** the tables that are there. Default: `PARTS`, and `games` and `refs` where a report tells of them */
	parts?: PartName[];
	/**
	 * the page of an app that plays a replay, which it gets after the `#` of its address.
	 * With it the table `replays` is read, and has to be there
	 */
	replayPage?: (app: string, env: Env) => string | undefined;
	now?: () => number;
}

/** Text that is already HTML. Everything else is escaped. */
class Html {
	readonly text: string;
	constructor(text: string) {
		this.text = text;
	}
}
type Piece = Html | string | number | false | null | undefined | Piece[];
const ESCAPED: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
const textOf = (piece: Piece): string => {
	if (Array.isArray(piece)) return piece.map(textOf).join('');
	if (piece instanceof Html) return piece.text;
	return piece === false || piece === null || piece === undefined ? '' : String(piece).replace(/[&<>"']/g, (one) => ESCAPED[one]);
};
const html = (strings: TemplateStringsArray, ...pieces: Piece[]) => new Html(strings.reduce((all, one, i) => all + textOf(pieces[i - 1]) + one));

const PERIODS = [7, 30];
const TABS = ['players', 'games', 'errors', 'feedback'] as const;
type Tab = (typeof TABS)[number];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const shareText = ({players, percent}: Share) => `${players}${percent === null ? '' : ` (${percent}%)`}`;
const ofText = ({players, of, percent}: Share) => (of ? `${players} of ${of}${percent === null ? '' : ` (${percent}%)`}` : 'nobody yet');
const to = (app: string, tab: Tab, days: number) => `/app/${encodeURIComponent(app)}?tab=${tab}&days=${days}`;
const errorKey = (one: {id: string}) => `e${one.id}`;
const saidKey = (one: {id: number}) => `f${one.id}`;
const newErrors = (app: AppSummary) => (app.errors?.list ?? []).filter((one) => one.isNew);

const period = (now: number, href: (days: number) => string) =>
	html`<nav class="pick" aria-label="Period">${PERIODS.map((days) => html`<a href="${href(days)}"${days === now && html` aria-current="true"`}>${days} days</a>`)}</nav>`;

function overview({apps, days}: Summary): Html {
	return html`<header><h1>All apps</h1>${period(days, (one) => `/?days=${one}`)}</header>
<section><h2>Not looked at yet</h2><ul class="look">${apps.map((app) => [
		newErrors(app).map(
			(one) => html`<li data-new="${errorKey(one)}"><a href="${to(app.app, 'errors', days)}"><span class="tag bad">New error</span><span>${app.title}: ${plural(one.times, 'time')} in ${one.build}. ${one.untrusted.message}</span></a></li>`,
		),
		app.feedback !== null &&
			app.feedback.list.length > 0 &&
			html`<li data-new="${app.feedback.list.map(saidKey).join(' ')}"><a href="${to(app.app, 'feedback', days)}"><span class="tag">Feedback</span><span>${app.title}: new messages, <span data-n>${app.feedback.list.length}</span>${app.feedback.total > app.feedback.list.length && ' or more'}</span></a></li>`,
		app.quiet &&
			html`<li><a href="${to(app.app, 'players', days)}"><span class="tag">Quiet</span><span>${app.title}: no new player for 2 days. There are usually about ${app.quiet.usualPerDay} a day.</span></a></li>`,
	])}</ul><p class="empty" data-nothing hidden>Nothing new.</p></section>
<div class="games">${apps.map((app) => {
		const last = app.steps.at(-1);
		const back = app.back[0];
		return html`<a class="game" href="${to(app.app, 'players', days)}"><b>${app.title}</b>${
			app.players && html`<div class="big">${app.players.began}</div><div class="soft">new players in ${days} days, ${app.players.before} the ${days} days before</div>`
		}<dl class="facts">${last && html`<div><dt>${last.label}</dt><dd>${ofText(last)}</dd></div>`}${
			back && html`<div><dt>Back: ${back.label}</dt><dd>${ofText(back)}</dd></div>`
		}${app.errors && html`<div><dt>New errors</dt><dd${app.errors.fresh > 0 && html` class="bad"`}>${app.errors.fresh}</dd></div>`}${app.feedback && html`<div><dt>Feedback</dt><dd>${app.feedback.total}</dd></div>`}</dl></a>`;
	})}</div>${!apps.length && html`<section><p class="empty">Nothing was sent yet.</p></section>`}`;
}

function chart(days: number[]): Html {
	const most = Math.max(...days, 1);
	const wide = 300 / days.length;
	return html`<svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label="New players a day, the oldest first: ${days.join(', ')}">${days.map((n, i) => {
		const high = Math.max(n ? 2 : 0.7, (96 * n) / most);
		return html`<rect x="${(i * wide + wide * 0.12).toFixed(2)}" y="${(100 - high).toFixed(2)}" width="${(wide * 0.76).toFixed(2)}" height="${high.toFixed(2)}"/>`;
	})}</svg>`;
}
const linksOf = ({list, total}: RefsSummary) =>
	html`${list.map(
		(one) => html`<details class="level"><summary><div class="row"><b>${one.label}</b><span class="n">${one.players}</span></div>${
			one.steps.length > 0 && html`<div class="soft">${one.steps.at(-1)!.label}: ${ofText(one.steps.at(-1)!)}</div>`
		}</summary><dl class="facts">${one.steps.map((step) => html`<div><dt>${step.label}</dt><dd>${shareText(step)}</dd></div>`)}</dl>${
			one.within.length > 0 &&
			html`<ul class="within">${one.within.map(
				({label, players, last}) => html`<li><div class="row"><span>${label}</span><span class="n">${players}</span></div>${last && html`<div class="soft">${last.label}: ${ofText(last)}</div>`}</li>`,
			)}</ul>${more(one.withinTotal, one.within.length)}`
		}</details>`,
	)}${more(total, list.length)}`;
const NOT_READ = html`<section><p class="empty">This is not kept here.</p></section>`;
const shows: Record<Tab, (app: AppSummary, days: number, plays: boolean, report?: Report) => Html> = {
	players({players, steps, back, counted, refs}, days) {
		const losses = steps.map((step, i) => (i ? steps[i - 1].players - step.players : 0));
		const most = Math.max(0, ...losses);
		const worst = players && !players.tooFewToCompare && most > 0 ? losses.indexOf(most) : -1;
		return html`${
			players?.tooFewToCompare && html`<section><p class="empty">Only ${plural(players.began, 'new player')} in this time: too few to compare, so there are no percentages.</p></section>`
		}${
			players &&
			html`<section><h2>${plural(players.began, 'new player')} in ${days} days</h2>${chart(players.perDay)}<div class="axis soft"><span>${days} days ago</span><span>most in a day: ${Math.max(...players.perDay)}</span><span>today</span></div></section>`
		}${
			steps.length > 0 &&
			html`<section><h2>How far they got</h2><ul class="steps">${steps.map(
				(step, i) => html`<li><div class="row"><span>${step.label}</span><span class="n">${shareText(step)}</span></div><progress max="${Math.max(step.of, 1)}" value="${Math.min(step.players, step.of)}" aria-label="${step.label}"></progress>${
					i === worst && html`<div class="drop">The biggest loss: ${plural(losses[i], 'player')} stopped before this</div>`
				}</li>`,
			)}</ul></section>`
		}${
			refs &&
			players &&
			html`<section><h2>What led them here</h2>${refs.campaigns.total > 0 && html`<h3>By platform</h3>`}${linksOf(refs)}${
				refs.campaigns.total > 0 && html`<h3>By campaign</h3>${linksOf(refs.campaigns)}`
			}<p class="soft note">${refs.players ? 'The first link each new player came by. ' : ''}By no link, or not known: ${Math.max(0, players.began - refs.players)}.</p></section>`
		}${
			back.length > 0 &&
			html`<section><h2>Who came back</h2><dl class="facts">${back.map((one) => html`<div><dt>${one.label}<div class="soft">began ${one.from} to ${one.to}</div></dt><dd>${ofText(one)}</dd></div>`)}</dl><p class="soft note">The latest players for whom it can be known. A phone and a laptop are two players.</p></section>`
		}${
			counted.length > 0 && html`<section><h2>All that was counted</h2><dl class="facts">${counted.map((one) => html`<div><dt>${one.what}</dt><dd>${one.players}</dd></div>`)}</dl></section>`
		}${!players && !steps.length && !counted.length && html`<section><p class="empty">Nobody was counted in this time.</p></section>`}`;
	},
	games({app, games}, days, plays, report) {
		if (!games) return NOT_READ;
		const {steps = 'steps'} = report?.games ?? {};
		return html`<section><h2>Where they struggle</h2><p class="soft">The levels with the most of these first. Who opened and finished one is told of the players who began in these ${days} days.</p>${games.levels.map(
			({level, name, players, ends, list}, i) => html`<details class="level"${i === 0 && html` open`}><summary><b>${name === level ? level : `${level}. ${name}`}</b>${
				players &&
				html`<div class="soft">${players.opened} opened it, ${players.done} finished it</div><progress max="${Math.max(players.opened, 1)}" value="${Math.min(players.done, players.opened)}" aria-label="Finished it"></progress>`
			}<div class="soft">${ends.map(({label, total}, j) => `${j ? ', ' : ''}${label}: ${total}`)}</div></summary><ul class="played">${list.map(
				(one) => html`<li><span>${one.label}, ${one.steps} ${one.steps === 1 ? steps.replace(/s$/, '') : steps}<span class="soft"> ${one.day}</span></span>${plays && html`<a class="watch" href="/app/${app}/game/${one.id}">Watch</a>`}</li>`,
			)}</ul>${more(ends.reduce((all, {total}) => all + total, 0), list.length)}</details>`,
		)}${!games.levels.length && html`<p class="empty">None was sent in this time.</p>`}</section>`;
	},
	errors({errors}) {
		if (!errors) return NOT_READ;
		const {total, list} = errors;
		return html`<section data-seen="${list.map(errorKey).join(' ')}"><h2>Errors</h2>${list.map(
			(one) => html`<details><summary>${one.isNew && html`<span class="tag bad" data-new="${errorKey(one)}">new</span>`}${one.untrusted.message}<div class="soft">${plural(one.times, 'time')} in ${one.build}, last ${one.last}</div></summary><pre>${one.untrusted.stack || '(no stack)'}</pre><p class="soft">First seen ${one.first}. ${one.untrusted.about}</p></details>`,
		)}${more(total, list.length)}${!list.length && html`<p class="empty">No error in this time.</p>`}</section>`;
	},
	feedback({app, feedback}, _days, plays) {
		if (!feedback) return NOT_READ;
		const {total, list} = feedback;
		return html`<section data-seen="${list.map(saidKey).join(' ')}"><h2>What players wrote</h2>${list.map(
			(one) => html`<div class="said"><div class="soft"><span class="tag" data-new="${saidKey(one)}">new</span>${one.day}, ${one.build}</div><p>${one.untrusted.said || '(nothing said)'}</p>${one.replay && plays && html`<a class="watch" href="/app/${app}/replay/${one.id}">Watch their game</a>`}${
				one.untrusted.about && html`<details><summary class="soft">What was sent with it</summary><pre>${one.untrusted.about}</pre></details>`
			}</div>`,
		)}${more(total, list.length)}${!list.length && html`<p class="empty">Nobody wrote in this time.</p>`}</section>`;
	},
};
const more = (total: number, listed: number) => total > listed && html`<p class="soft">These are ${listed} of ${total}.</p>`;

function one(app: AppSummary, tab: Tab, days: number, plays: boolean, report?: Report): Html {
	const names = {players: 'Players', games: report?.games && app.games && `${report.games.title ?? 'Games'} (${app.games.total})`, errors: app.errors && `Errors (${app.errors.total})`, feedback: app.feedback && `Feedback (${app.feedback.total})`};
	return html`<a class="back" href="/?days=${days}">← All apps</a><header><h1>${app.title}</h1>${period(days, (other) => to(app.app, tab, other))}</header>
<nav class="tabs${TABS.every((other) => names[other]) && ' four'}" aria-label="What to see">${TABS.filter((other) => names[other]).map((other) => html`<a href="${to(app.app, other, days)}"${other === tab && html` aria-current="page"`}>${names[other]}</a>`)}</nav>
${shows[tab](app, days, plays, report)}`;
}
/** Goes on to the game by itself. What is after a `#` is sent to no server. */
const opens = (app: string, tab: Tab, href: string) =>
	html`<a class="back" href="/app/${app}?tab=${tab}">← Back</a><section><p>The game opens. <a class="watch" data-go href="${href}">Open it</a></p></section>`;
const page = (title: string, body: Html) =>
	html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/style.css"><script src="/script.js" defer></script></head><body><main>${body}</main></body></html>`.text;

export function createDashboard<Env = unknown>({getDB, allow, reports, parts = [...PARTS, ...(['games', 'refs'] as const).filter((part) => reports?.some((one) => one[part]))], replayPage, now = Date.now}: DashboardOptions<Env>) {
	return {
		async fetch(request: Request, env: Env): Promise<Response> {
			const say = (status: number, text: string, type = 'text/plain') =>
				new Response(request.method === 'HEAD' ? null : text, {
					status,
					headers: {
						'content-type': `${type}; charset=utf-8`,
						'cache-control': 'no-store',
						'content-security-policy': "default-src 'none'; style-src 'self'; script-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
						'x-content-type-options': 'nosniff',
						'referrer-policy': 'no-referrer',
					},
				});
			try {
				if ((await allow(request, env)) !== true) return say(403, 'Not for you.');
				if (request.method !== 'GET' && request.method !== 'HEAD') return say(405, 'It only reads.');
				const {pathname, searchParams} = new URL(request.url);
				if (pathname === '/style.css') return say(200, STYLE, 'text/css');
				if (pathname === '/script.js') return say(200, SCRIPT, 'text/javascript');
				const [, name, id, played] = /^\/app\/([a-z0-9-]{1,60})(?:\/replay\/(\d{1,15})|\/game\/([0-9a-f]{32}))?$/.exec(pathname) ?? [];
				if (pathname !== '/' && !name) return say(404, 'Nothing here.');
				const days = PERIODS.find((one) => String(one) === searchParams.get('days')) ?? PERIODS[0];
				const tab = TABS.find((one) => one === searchParams.get('tab')) ?? TABS[0];
				const db = getDB(env);
				const query = (list: string[]) => Promise.all(list.map(async (sql) => (await db.prepare(sql).all()).results));
				const game = name && replayPage?.(name, env);
				if (id || played) {
					const where = id ? `debrief_replays WHERE feedback = ${id}` : `debrief_games WHERE id = '${played}'`;
					const [[found]] = game ? await query([`SELECT replay FROM ${where} AND app = '${name}'`]) : [[]];
					return found ? say(200, page('Replay, debrief', opens(name, id ? 'feedback' : 'games', `${game}#${encodeURIComponent(found.replay)}`)), 'text/html') : say(404, 'No such game.');
				}
				const all = await read({query, reports, parts: replayPage ? [...new Set([...parts, 'replays' as const])] : parts, app: name, days, now: now()});
				if (!name) return say(200, page('debrief', overview(all)), 'text/html');
				const [app] = all.apps;
				return app ? say(200, page(`${app.title}, debrief`, one(app, tab, days, !!game, reports?.find((other) => other.app === name))), 'text/html') : say(404, 'Nothing is known of it.');
			} catch {
				// what went wrong could hold what somebody wrote
				return say(500, 'It could not be read.');
			}
		},
	};
}
