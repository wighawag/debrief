/**
 * Sends games that players wrote nothing about, to see where they struggle: each by itself,
 * with its level, how it ended and the day, and nothing that ties two of them together.
 *
 * A game is what one player did, and not a sum. Several regulators ask for consent before
 * such a thing is sent (docs/design/next-parts.md), so how it is agreed to is decided here
 * and not left to the page:
 *
 * - `off`: nothing is sent
 * - `ask`: nothing before a yes. The page asks once, and a question without an answer is a no
 * - `tell`: sent until the player says no, and nothing before `told()`: the page has to say it
 *   first
 */
import {isLevel, type App} from './app.ts';
import {send, type Sends} from './send.ts';

export type GamesMode = 'off' | 'ask' | 'tell';
export interface PlayedGame {
	/** one of `games.levels` */
	level: string | number;
	/** one of `games.ends` */
	ended: string;
	/** how long it was, in what the game goes by */
	steps: number;
	/** `text()` of `createReplay` */
	replay: string;
}
export interface GamesOptions extends Sends {
	app: Pick<App, 'name' | 'games'>;
	mode: GamesMode;
	storage: Pick<Storage, 'getItem' | 'setItem'>;
	/** in the storage. Default `debrief:<app>:games` */
	key?: string;
	/** Default: in a browser that a program drives */
	off?: boolean;
}
/** `asked`: the question was shown. `told`: the page said that games are sent */
type Kept = 'yes' | 'no' | 'asked' | 'told';
const KEPT: readonly unknown[] = ['yes', 'no', 'asked', 'told'];

export type Games = ReturnType<typeof createGames>;
export function createGames(options: GamesOptions) {
	const {app, mode, storage, key = `debrief:${app.name}:games`, off = !!globalThis.navigator?.webdriver} = options;
	const config = app.games;
	const available = !!options.api && !!config && !off && (mode === 'ask' || mode === 'tell');
	/** what the browser did not keep. It holds for as long as the page is open, over all that is still there but a no */
	let unkept: Kept | undefined;
	function read(): Kept | undefined {
		let text: string | null = null;
		try {
			text = storage.getItem(key);
		} catch {
			// as when it keeps nothing
		}
		// what cannot be read is no yes
		const kept = text === null || KEPT.includes(text) ? ((text ?? undefined) as Kept | undefined) : 'no';
		// another tab's no holds here too
		return kept === 'no' ? kept : (unkept ?? kept);
	}
	function write(value: Kept) {
		unkept = value;
		try {
			storage.setItem(key, value);
			if (storage.getItem(key) === value) unkept = undefined;
		} catch {
			// it is not kept
		}
	}
	const sends = () => {
		const said = available ? read() : undefined;
		return said === 'yes' || (mode === 'tell' && said === 'told');
	};
	return {
		/** `off` too where nothing can be sent */
		mode: available ? mode : ('off' as const),
		sends,
		refused: () => read() === 'no',
		/** a yes was given, and not only nothing said against it */
		agreed: () => read() === 'yes',
		/** whether the question is still to be asked */
		asks: () => available && mode === 'ask' && (read() ?? 'told') === 'told',
		/** The question is on the screen: it is not asked again. */
		asked(): void {
			if (available && mode === 'ask' && !['yes', 'no'].includes(read()!)) write('asked');
		},
		/** The player had the chance to read that games are sent, and how to refuse. */
		told(): void {
			if (available && mode === 'tell' && !['yes', 'no'].includes(read()!)) write('told');
		},
		/** The player's yes, or no. */
		answer(yes: boolean): void {
			write(yes ? 'yes' : 'no');
		},
		/** Whether it was received. Not told again: a game that is lost is only one less. */
		async send({level, ended, steps, replay}: PlayedGame): Promise<boolean> {
			if (!sends() || !config || !replay || !isLevel(String(level), config) || !config.ends.includes(ended)) return false;
			try {
				return (await send(options, app.name, 'games', {build: options.build, level: String(level), ended, steps, replay})).ok;
			} catch {
				return false;
			}
		},
	};
}
