/**
 * Counts players, and never says who one is. The browser remembers what it has told and
 * tells each thing once: "one more". There is no id, and the server only has sums.
 */
import {DAY_MS, isCounted, LASTS_DAYS, MOST_AT_ONCE, refOf, type App} from './app.ts';
import {send, type Sends} from './send.ts';

interface Kept {
	since: number;
	told: string[];
	/** told by the page, and not yet received */
	left: string[];
	/** the link they first came by */
	ref?: string;
}
/** refused, or not to be counted as new: counted too long ago, or here before the counting was */
type Out = 'no' | 'old';

export interface CountsOptions extends Sends {
	app: Pick<App, 'name' | 'counts'>;
	storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
	/** in the storage. Default `debrief:<app>` */
	key?: string;
	/** of the link that led here: `new URLSearchParams(location.search).get('ref')`. Only the first is kept */
	ref?: string | null;
	now?: () => Date;
	/** count nothing. Default: in a browser that a program drives */
	off?: boolean;
}

export type Counts = ReturnType<typeof createCounts>;
export function createCounts(options: CountsOptions) {
	const {app, storage, build, now = () => new Date()} = options;
	const {key = `debrief:${app.name}`, off = !!globalThis.navigator?.webdriver} = options;
	const config = app.counts;
	const available = !!options.api && !!config && !off;
	/** on the player's own calendar: one evening is not two days */
	const today = () => Math.floor((now().getTime() - now().getTimezoneOffset() * 60_000) / DAY_MS);

	function read(): Kept | Out | undefined {
		let text: string | null;
		try {
			text = storage.getItem(key);
		} catch {
			return;
		}
		if (text === null) return;
		if (/^"?no"?$/.test(text)) return 'no';
		try {
			const kept = JSON.parse(text);
			if (Number.isInteger(kept?.since) && Array.isArray(kept.told))
				return {since: kept.since, told: kept.told, left: Array.isArray(kept.left) ? kept.left : [], ...(typeof kept.ref === 'string' && {ref: kept.ref})};
		} catch {
			// as below
		}
		// not to be read: this browser was counted once
		return 'old';
	}
	/** whether it is remembered: a browser that forgets would be a new player each time */
	function write(value: Kept | Out): boolean {
		const text = JSON.stringify(value);
		try {
			storage.setItem(key, text);
			return storage.getItem(key) === text;
		} catch {
			return false;
		}
	}
	/** what is kept of a player who is still counted */
	function current(): Kept | undefined {
		const kept = read();
		if (typeof kept !== 'object') return;
		const age = today() - kept.since;
		// a day back is a journey west
		if (age >= -1 && age <= LASTS_DAYS) return kept;
		write('old');
		return;
	}

	let sending = false;
	async function flush(): Promise<void> {
		const kept = available && !sending ? current() : undefined;
		if (!kept?.left.length) return;
		sending = true;
		const what = kept.left.slice(0, MOST_AT_ONCE);
		let done = false;
		try {
			const {ok, status} = await send(options, app.name, 'counted', {since: kept.since, build, what, ref: config && refOf(kept.ref, config)});
			// what is refused as wrong would be refused again
			done = ok || status === 400;
		} catch {
			// the app goes on, and it is told with the next one
		}
		sending = false;
		// read again: more may have been told since, or it was refused
		const then = done ? current() : undefined;
		if (!then) return;
		const left = then.left.filter((one) => !what.includes(one));
		if (write({...then, left}) && left.length) await flush();
	}

	return {
		available,
		/** Tells what was not told before by this browser. Begins the counting if nothing was. */
		tell(...what: string[]): void {
			if (!available || !config) return;
			if (read() === undefined && !write({since: today(), told: [], left: [], ref: refOf(options.ref, config)})) return;
			const kept = current();
			if (!kept) return;
			const fresh = [...new Set(what)].filter((one) => isCounted(one, config) && !kept.told.includes(one));
			if (fresh.length && !write({...kept, told: [...kept.told, ...fresh], left: [...kept.left, ...fresh]})) return;
			void flush();
		},
		/** everything this browser has told */
		told: (): readonly string[] => current()?.told ?? [],
		/** days since the first, to count who comes back: 0 on the first */
		age: (): number => Math.max(0, today() - (current()?.since ?? today())),
		refused: () => read() === 'no',
		/** Stops for good and forgets what was told, or with `false` lets it begin again. */
		refuse(no = true): void {
			if (no) return void write('no');
			try {
				storage.removeItem(key);
			} catch {
				// nothing was kept
			}
		},
		/** For who was here before anything was counted, and would pass for new. */
		leaveOut(): void {
			if (read() === undefined) write('old');
		},
	};
}
