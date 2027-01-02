/** Sends what a player wrote, when they press send and never by itself. */
import {FEEDBACK_DEFAULTS, type App} from './app.ts';
import {needsCommit, send, type Sends} from './send.ts';

export interface FeedbackOptions extends Sends {
	app: Pick<App, 'name' | 'feedback'>;
}
export type Feedback = ReturnType<typeof createFeedback>;
export function createFeedback(options: FeedbackOptions) {
	const {app, build} = options;
	needsCommit(build);
	const limits = {...FEEDBACK_DEFAULTS, ...app.feedback};
	return {
		available: !!options.api && !!app.feedback,
		/** the most of each, in characters, for the form */
		limits: {said: limits.said, about: limits.about},
		/**
		 * Whether it was received. `about`: show it to the player first. `replay`: their game,
		 * if they chose to attach it (`createReplay`)
		 */
		async send(said: string, about = '', replay = ''): Promise<boolean> {
			if (!options.api || !app.feedback) return false;
			try {
				const body = {build, said: said.trim().slice(0, limits.said), about: about.trim().slice(0, limits.about), ...(replay && {replay})};
				return (await send(options, app.name, 'feedback', body)).ok;
			} catch {
				return false;
			}
		},
	};
}
