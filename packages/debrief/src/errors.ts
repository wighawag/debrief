/** Tells what goes wrong on a page, with nothing about who it went wrong for. */
import {ERROR_LENGTHS, type App} from './app.ts';
import {needsCommit, send, type Sends} from './send.ts';

/** nothing of ours, or nothing wrong */
const NOISE = /ResizeObserver loop|(chrome|moz|safari)[a-z-]*extension:|AbortError|Script error\.?$/i;

/** Addresses, transactions and secrets are long hex: they are taken out, with mail addresses and what follows a `?` or `#` in a link. */
export const without = (text: string): string =>
	text
		.replace(/(https?:\/\/[^\s?#)]+)[?#][^\s):]*/gi, '$1')
		.replace(/0x[0-9a-f]{16,}/gi, '0x(hidden)')
		.replace(/[0-9a-f]{32,}/gi, '(hidden)')
		.replace(/[\w.+-]{1,64}@[\w.-]{1,255}\.[a-z]{2,}/gi, '(mail)');

export interface ErrorsOptions extends Sends {
	app: Pick<App, 'name' | 'errors'>;
	/** what helps to see the same, such as the page, the browser and the screen. Sent as it is, but for `without` */
	about?: () => Record<string, string | number | undefined>;
	/** asked before each report. Default: always. To let players refuse: `() => !counts.refused()` */
	allowed?: () => boolean;
	/** a page that goes wrong over and over says no more than this. Default 8 */
	most?: number;
}
type Listens = Pick<Window, 'addEventListener' | 'removeEventListener'> & {console: Pick<Console, 'error'>};

export type Errors = ReturnType<typeof createErrors>;
export function createErrors(options: ErrorsOptions) {
	const {app, build, about = () => ({}), allowed = () => true, most = 8} = options;
	needsCommit(build);
	const told = new Set<string>();
	const last: string[] = [];

	/** Tells of an error, with what was said of it. */
	function report(...parts: unknown[]): void {
		const error = parts.find((part) => part instanceof Error);
		const words = parts.filter((part) => typeof part === 'string');
		const message = without([...words, error && `${error.name}: ${error.message}`].filter(Boolean).join(' | '));
		const stack = without(error?.stack ?? '');
		if (!message || NOISE.test(message) || NOISE.test(stack)) return;
		last.push(message.slice(0, 200));
		if (last.length > 3) last.shift();
		if (!options.api || !app.errors || told.has(message) || told.size >= most || !allowed()) return;
		told.add(message);
		send(options, app.name, 'errors', {
			build,
			message: message.slice(0, ERROR_LENGTHS.message),
			stack: stack.slice(0, ERROR_LENGTHS.stack),
			about: without(JSON.stringify(about())).slice(0, ERROR_LENGTHS.about),
		}).catch(() => {});
	}

	return {
		report,
		/** the last three messages, which a player's feedback can carry */
		last: (): readonly string[] => [...last],
		/** Hears of what is thrown and of `console.error`, until the returned function is called. */
		listen(page: Listens = window): () => void {
			const onerror = (event: ErrorEvent) => report(event.error ?? event.message);
			const onrejection = ({reason}: PromiseRejectionEvent) => report(reason instanceof Error ? reason : String(reason));
			// Chrome keeps 10 steps, which a library fills before ours are reached
			(Error as {stackTraceLimit?: number}).stackTraceLimit = 40;
			page.addEventListener('error', onerror);
			page.addEventListener('unhandledrejection', onrejection);
			const {error} = page.console;
			page.console.error = (...parts: unknown[]) => {
				error.apply(page.console, parts);
				report(...parts);
			};
			return () => {
				page.removeEventListener('error', onerror);
				page.removeEventListener('unhandledrejection', onrejection);
				page.console.error = error;
			};
		},
	};
}
