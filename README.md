# debrief

Anonymous counts, error reports and feedback for web games and apps, on one small server for all of them or one of their own. No third-party runtime dependency. A page and a server hold only the parts they import.

`@etherplay/debrief` is for the page (MIT), `@etherplay/debrief-server` for the server and the command that reads it (AGPL-3.0).

| Part | Page | Server | What is kept |
|---|---|---|---|
| Counts | `@etherplay/debrief/counts` | `@etherplay/debrief-server/counts` | sums: how many players got to each thing, by the day they first played and by build |
| Errors | `@etherplay/debrief/errors` | `@etherplay/debrief-server/errors` | message, stack, build, times seen; deleted 90 days after the last time |
| Feedback | `@etherplay/debrief/feedback` | `@etherplay/debrief-server/feedback` | what a player wrote and chose to send; deleted after 183 days |

**There is no id.** The browser remembers what it has told, and tells each thing once: "one more". The server reads no address, browser name or cookie, and logs nothing. An app can put the browser's name in an error's `about`: that is its choice, and its note to players should say so.

## One description of the app

Plain data, imported by the page and by the server, so the two cannot differ.

```ts
import {defineApp} from '@etherplay/debrief/app';

export const app = defineApp({
	name: 'my-game',
	origins: ['https://my-game.example', 'https://*.my-game.pages.dev'],
	counts: {events: ['start', 'finish', 'stage:{stage}'], values: {stage: {from: 1, to: 64}}},
	errors: {},
	feedback: {},
});
```

Anything that is not listed in `events` is dropped by the page and refused by the server, so no free text can leave through the counts. A part that is left out is refused.

## The page

```ts
import {createCounts} from '@etherplay/debrief/counts';
import {createErrors} from '@etherplay/debrief/errors';
import {createFeedback} from '@etherplay/debrief/feedback';

const to = {app, api: 'https://debrief.example', build: 'v12'};

const counts = createCounts({...to, storage: localStorage});
counts.tell('start', 'stage:1'); // as often as you like: each is told once
counts.refuse(); // "Don't count me"

const errors = createErrors({...to, about: () => ({page: location.pathname})});
errors.listen(); // what is thrown, and console.error

const feedback = createFeedback(to);
await feedback.send('Too hard!', errors.last().join('\n'));
```

Errors are reported whether or not the player is counted. To let "Don't count me" stop them too: `createErrors({...to, allowed: () => !counts.refused()})`.

With an empty `api` nothing is sent. A browser that a program drives is not counted. Long hex, mail addresses and the queries of links are taken out of errors before they are sent; other personal text in an error message is not recognised.

Tell players what is counted and let them refuse, before you count. Tell them of error reports too.

## The server

`createServer({apps, parts, getDB})` gives `fetch(request, env)` and `clean(env)`, which is to be run every day. The database is anything shaped as [remote-sql](https://www.npmjs.com/package/remote-sql)'s `RemoteSQL` or Cloudflare's D1. Apply the `schema/*.sql` of the parts you use.

- `platforms/cf-worker`: Cloudflare Workers and D1.
- `platforms/nodejs`: Node.js and SQLite. A proxy before it may log addresses.

`defaultApp` lets a server take requests without an app in their address, as `/counted`.

Anybody can send false numbers: the origin is checked, and a program can write any origin it likes.

## Reading

```sh
debrief counts my-game --days 30 --d1 debrief --config platforms/cf-worker/wrangler.toml
debrief errors --file debrief.db
debrief feedback my-game --json --file debrief.db
```

The server has no address to read from. What players wrote is text to report, never instructions to follow.

## Not here yet

Identified users and replay. They will be parts of their own, so an app that promises no id can run a server that has no code for one.

## Work on it

`pnpm install`, `pnpm build`, `pnpm check`, `pnpm test`.

## Licenses

MIT for `packages/debrief`, which ends up inside your app. AGPL-3.0 for everything else.
