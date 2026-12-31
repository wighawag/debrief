/**
 * Lets in who Cloudflare Access has signed in. The signed token itself is checked, so
 * another address that leads to the same Worker is no way in.
 */
export interface AccessOptions {
	/** `my-team` of https://my-team.cloudflareaccess.com */
	team: string;
	/** the "Application Audience (AUD) Tag" of the application */
	audience: string;
	emails: string[];
	fetch?: typeof fetch;
	now?: () => number;
}
const KEYS_LAST_MS = 3_600_000;
const bytesOf = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (one) => one.charCodeAt(0));
const jsonOf = (text: string) => JSON.parse(new TextDecoder().decode(bytesOf(text)));

export function allowAccess({team, audience, emails, fetch: get = (...args) => fetch(...args), now = Date.now}: AccessOptions) {
	if (!/^[a-z0-9-]+$/.test(team) || !audience || !emails.length) throw new Error('Access needs a team, an audience and emails');
	const issuer = `https://${team}.cloudflareaccess.com`;
	const allowed = new Set(emails.map((one) => one.toLowerCase()));
	let kept: {keys: (JsonWebKey & {kid?: string})[]; at: number} | undefined;
	return async (request: Request): Promise<boolean> => {
		const token = request.headers.get('cf-access-jwt-assertion');
		if (!token || token.length > 10_000) return false;
		try {
			const [head, body, signature, ...more] = token.split('.');
			if (!signature || more.length) return false;
			const {alg, kid} = jsonOf(head);
			const {iss, aud, exp, nbf, email} = jsonOf(body);
			const seconds = now() / 1000;
			if (alg !== 'RS256' || iss !== issuer || ![aud].flat().includes(audience)) return false;
			if (typeof exp !== 'number' || exp <= seconds || (nbf !== undefined && !(nbf <= seconds + 60))) return false;
			if (typeof email !== 'string' || !allowed.has(email.toLowerCase())) return false;
			const known = () => kept?.keys.find((one) => one.kid === kid);
			const age = kept ? now() - kept.at : Infinity;
			// one that is not known can have come since: asked for at most once a minute
			if (age > KEYS_LAST_MS || (!known() && age > 60_000)) {
				const answer = await get(`${issuer}/cdn-cgi/access/certs`);
				if (!answer.ok) return false;
				kept = {keys: ((await answer.json()) as {keys: JsonWebKey[]}).keys, at: now()};
			}
			const jwk = known();
			if (!jwk) return false;
			const rsa = {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'};
			const key = await crypto.subtle.importKey('jwk', {kty: jwk.kty, n: jwk.n, e: jwk.e}, rsa, false, ['verify']);
			return await crypto.subtle.verify(rsa, key, bytesOf(signature), new TextEncoder().encode(`${head}.${body}`));
		} catch {
			return false;
		}
	};
}
