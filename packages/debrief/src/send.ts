export interface Sends {
	/** of the server */
	api: string;
	/**
	 * the commit the page was built from, as `1a2b3c4` or `main-1a2b3c4`: what is reported can then be
	 * looked for in the code it is about. In SvelteKit: `version` of `$app/env`, if `version.name` is the commit
	 */
	build: string;
	fetch?: typeof globalThis.fetch;
}
let warned = false;
/** Says in the console, once, that a report will not tell which code it is about. */
export const needsCommit = (build: string): void => {
	if (warned || /(^|[^0-9a-z])[0-9a-f]{7,40}($|[^0-9a-z])/i.test(build)) return;
	warned = true;
	console.warn(`debrief: build "${build}" names no commit, so no report will tell which code it is about`);
};

/** A plain text body needs no request before it to ask for permission (CORS). */
export const send = ({api, fetch = globalThis.fetch}: Sends, app: string, path: string, what: object) => {
	const body = JSON.stringify(what);
	return fetch(`${api.replace(/\/$/, '')}/${app}/${path}`, {
		method: 'POST',
		body,
		// it goes out though the page is left. A browser refuses that over 64 kB, and a
		// character takes 4 bytes at most
		keepalive: body.length < 16_000,
		credentials: 'omit',
		referrerPolicy: 'no-referrer',
	});
};
