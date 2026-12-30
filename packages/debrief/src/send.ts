export interface Sends {
	/** of the server */
	api: string;
	build: string;
	fetch?: typeof globalThis.fetch;
}
/** A plain text body needs no request before it to ask for permission (CORS). */
export const send = ({api, fetch = globalThis.fetch}: Sends, app: string, path: string, body: object) =>
	fetch(`${api.replace(/\/$/, '')}/${app}/${path}`, {
		method: 'POST',
		body: JSON.stringify(body),
		// it goes out though the page is left
		keepalive: true,
		credentials: 'omit',
		referrerPolicy: 'no-referrer',
	});
