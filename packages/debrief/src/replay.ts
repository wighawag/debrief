/**
 * A game as what was done in it: the seed, the settings, and each action with the step it
 * happened at. Playing it is running the game again, so the game must take nothing from the
 * clock or from `Math.random`. Sent by the player with their feedback, or by itself (`games.ts`).
 */
import {GAMES_DEFAULTS, REPLAY_DEFAULTS, type App} from './app.ts';

export interface Replay<Settings = unknown, Action = unknown> {
	/** a recording of the screen would be another kind */
	kind: 'actions';
	/** the version of the game's rules: it goes the same way only under these */
	rules: string;
	seed: string;
	settings: Settings;
	/** how many steps it lasted */
	steps: number;
	/** in order. One at step 3 is done when 3 steps are over, after what is checked there */
	actions: [step: number, action: Action][];
	/** what `check` said after so many steps */
	checks: [step: number, said: string][];
}

/** Records one. `Settings` and `Action` have to be plain data. */
export function createReplay<Settings, Action>({app, ...about}: {app: Pick<App, 'name' | 'replay' | 'games'>} & Pick<Replay<Settings>, 'rules' | 'seed' | 'settings'>) {
	const actions: Replay<Settings, Action>['actions'] = [];
	const checks: Replay['checks'] = [];
	return {
		add: (step: number, action: Action) => void actions.push([step, action]),
		check: (step: number, said: string) => void checks.push([step, said]),
		/** For `feedback.send`, or for `games.send`. Empty where the app does not declare that, or if it is too long. */
		text(steps: number, goes: 'replay' | 'games' = 'replay'): string {
			const replay: Replay<Settings, Action> = {kind: 'actions', ...about, steps, actions, checks};
			const text = JSON.stringify(replay);
			const most = app[goes] && (app[goes].most ?? {replay: REPLAY_DEFAULTS, games: GAMES_DEFAULTS}[goes].most);
			return most && text.length <= most ? text : '';
		},
	};
}

/**
 * Reads one. Anybody can have written it: `settings` and the actions are for the game to
 * check. `mostSteps`: a longer one is refused, or it could keep a page busy for ever.
 */
export function replayFrom(text: string, mostSteps = 1_000_000): Replay | undefined {
	let one: any;
	try {
		one = JSON.parse(text);
	} catch {
		return;
	}
	const isStep = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= one.steps;
	const isList = (list: unknown) => Array.isArray(list) && list.every((pair, i) => Array.isArray(pair) && pair.length === 2 && isStep(pair[0]) && (!i || list[i - 1][0] <= pair[0]));
	return one?.kind === 'actions' &&
		typeof one.rules === 'string' &&
		typeof one.seed === 'string' &&
		one.steps <= mostSteps &&
		isStep(one.steps) &&
		isList(one.actions) &&
		isList(one.checks) &&
		one.checks.every(([, said]: unknown[]) => typeof said === 'string')
		? one
		: undefined;
}

/** What a game gives for a replay of it. A state may be changed and given back, or be a new one. */
export interface Game<State, Settings, Action> {
	start(seed: string, settings: Settings): State;
	act(state: State, action: Action): State;
	/** left out by a game that only goes on when something is done */
	step?(state: State): State;
	/** a short text, the same if the game went the same way */
	check?(state: State): string;
}

export function playReplay<State, Settings, Action>(game: Game<State, Settings, Action>, replay: Replay<Settings, Action>) {
	const {actions, checks, steps} = replay;
	let state: State;
	let step: number;
	let acted: number;
	let checked: number;
	let differs: number | undefined;
	const act = () => {
		while (acted < actions.length && actions[acted][0] === step) state = game.act(state, actions[acted++][1]);
	};
	const compare = () => {
		while (checked < checks.length && checks[checked][0] === step) {
			if (game.check && game.check(state) !== checks[checked][1]) differs ??= step;
			checked++;
		}
		// nothing comes after it
		if (step === steps) act();
	};
	const start = () => {
		state = game.start(replay.seed, replay.settings);
		step = acted = checked = 0;
		differs = undefined;
		compare();
	};
	const next = () => {
		if (step >= steps) return;
		act();
		if (game.step) state = game.step(state);
		step++;
		compare();
	};
	start();
	return {
		get state() {
			return state;
		},
		get step() {
			return step;
		},
		steps,
		/** the step at which it was found to be no longer the same game, if it was */
		get differs() {
			return differs;
		},
		next,
		/** going back starts again and plays up to there */
		goTo(to: number) {
			if (to < step) start();
			while (step < Math.min(to, steps)) next();
		},
	};
}
