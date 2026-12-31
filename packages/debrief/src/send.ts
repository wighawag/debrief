export interface Sends {
	/** of the server */
	api: string;
	build: string;
	fetch?: typeof globalThis.fetch;
}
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
