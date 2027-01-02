# debrief

Anonymous counts, error reports and feedback for web games and apps, on one small server for all of them or one of their own. No third-party runtime dependency. A page and a server hold only the parts they import.

`@etherplay/debrief` is for the page (MIT), `@etherplay/debrief-server` for the server and the command that reads it (AGPL-3.0).

| Part | Page | Server | What is kept |
|---|---|---|---|
| Counts | `@etherplay/debrief/counts` | `@etherplay/debrief-server/counts` | sums: how many players got to each thing, by the day they first played and by build |
| Errors | `@etherplay/debrief/errors` | `@etherplay/debrief-server/errors` | message, stack, build, times seen; deleted 90 days after the last time |
| Feedback | `@etherplay/debrief/feedback` | `@etherplay/debrief-server/feedback` | what a player wrote and chose to send; deleted after 183 days |
| Replay | `@etherplay/debrief/replay` | `@etherplay/debrief-server/replay` | the game that a player chose to attach to it; deleted with it |
| Games | `@etherplay/debrief/games` | `@etherplay/debrief-server/games` | games sent by themselves, each with its level, how it ended and the day; deleted after 90 days |

**There is no id.** For the counts, the browser remembers what it has told, and tells each thing once: "one more". The server reads no address, browser name or cookie, and logs nothing. An app can put the browser's name in an error's `about`: that is its choice, and its note to players should say so.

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

Anything that is not listed in `events` is dropped by the page and refused by the server, so no free text can leave through the counts, but for the name of a link where an app takes `any` (below). A part that is left out is refused.

## The page

```ts
import {createCounts} from '@etherplay/debrief/counts';
import {createErrors} from '@etherplay/debrief/errors';
import {createFeedback} from '@etherplay/debrief/feedback';

// `build` is the commit the page was built from
const to = {app, api: 'https://debrief.example', build: version};

const counts = createCounts({...to, storage: localStorage});
counts.tell('start', 'stage:1'); // as often as you like: each is told once
counts.refuse(); // "Don't count me"

const errors = createErrors({...to, about: () => ({page: location.pathname})});
errors.listen(); // what is thrown, and console.error

const feedback = createFeedback(to);
await feedback.send('Too hard!', errors.last().join('\n'));
```

**Give `build` the commit** (`1a2b3c4`, or `main-1a2b3c4`), not `main` or `v12`: `git show` is then the code that a report is about, and two releases of one day are not mixed up. `createErrors` and `createFeedback` say so once in the console if it has none; they work all the same. A page cannot know its commit, so the build has to put it in:

- **SvelteKit:** set `version.name` to the output of `git rev-parse --short HEAD`, then `import {version} from '$app/env'` (`$app/environment` before SvelteKit 3).
- **Vite:** `define: {__COMMIT__: JSON.stringify(execSync('git rev-parse --short HEAD').toString().trim())}`.
- **On Cloudflare Pages**, `CF_PAGES_COMMIT_SHA` is there too.

The server takes it as it is: leave `builds` out of the app, or let its expression allow a commit. The counts can have a `build` of their own, such as `main`, to keep them in one sum.

Errors are reported whether or not the player is counted. To let "Don't count me" stop them too: `createErrors({...to, allowed: () => !counts.refused()})`.

With an empty `api` nothing is sent. A browser that a program drives is not counted. Long hex, mail addresses and the queries of links are taken out of errors before they are sent; other personal text in an error message is not recognised.

Tell players what is counted and let them refuse, before you count. Tell them of error reports too.

### What led them here

Put a name in each link that you post: the platform, and what the post is about if you like, as `https://my-game.example/?ref=reddit/launch`. The counts tell how many players came by it and how far they got, so platforms can be compared with each other, and campaigns too.

```ts
// app: {..., counts: {events, values, refs: ['reddit', 'discord', 'reddit/launch']}}, or refs: 'any'
const counts = createCounts({...to, storage: localStorage, ref: new URLSearchParams(location.search).get('ref')});
```

- `?ref=<platform>` or `?ref=<platform>/<campaign>`. Use the same words each time: `x` and `twitter` are two platforms.
- With `any`, 1 to 30 of `a-z0-9_-` is taken for each of the two, so a new link needs no new build; but strangers can make up names too. With a list only what is in it is. A link that is not taken as a whole is counted for its platform, if that is, and else as `other`.
- It is the **first** link of a new player, remembered by their browser with what it told and sent with it. Who was counted before, and comes again by a link, is not told.
- Who came by no link cannot be told from who came by one that was lost: an app store, a copied address without its `?ref`. And a player who copies the address from the bar shares your link, unless the page takes `ref` out of it with `history.replaceState` after `createCounts`.
- It is a sum still, in a table of its own (`schema/refs.sql`), which has to be there before the server takes an app with `refs`. **A link that is given to one person makes it about that person**: give none.
- Say in your note to players that the link is counted.

### A game that can be played again

A replay is what a player did and not a film of their screen: the seed, the settings, and each action with the step it happened at. Playing it is running the game again. So the game has to come from a seed, and a game that moves by itself has to advance in steps of one length and take nothing from the clock or from `Math.random`.

```ts
import {createReplay} from '@etherplay/debrief/replay';

// app: {..., feedback: {}, replay: {}}
const replay = createReplay({app, rules: '3', seed, settings: {level: 2}});
replay.add(step, action); // plain data
replay.check(step, 'a short text'); // now and then: the same if the game went the same way

// only when the player asks for it, each time
await feedback.send(said, about, attach ? replay.text(steps) : '');
```

`rules` is a version of your own, for a page to know whether it can play it. To watch one:

```ts
import {playReplay, replayFrom} from '@etherplay/debrief/replay';

const found = replayFrom(decodeURIComponent(location.hash.slice(1))); // undefined if it is none
// anybody can have written it: check `settings` and the actions before you use them
const player = playReplay({start: (seed, settings) => state, act: (state, action) => state, step: (state) => state, check: (state) => 'text'}, found);
player.next(); // or goTo(step), back too
player.differs; // the step from which it is not the same game, if it is not
```

A game that only goes on when something is done leaves `step` out.

### Games without feedback

To see where players struggle, a game can be sent though nobody wrote anything. **It is what one player did, and not a sum**, so "we only keep totals" is no longer true of an app that uses this. The ICO asks for consent for recordings of individual visitors, and the CNIL knows no exemption for session replay (`docs/design/next-parts.md`): `ask` is the careful mode.

```ts
import {createGames} from '@etherplay/debrief/games';

// app: {..., games: {levels: {from: 1, to: 40}, ends: ['lost', 'left']}}
const games = createGames({...to, mode: 'ask', storage: localStorage});

if (games.asks()) showTheQuestion(); // then games.asked(), and it is not asked again
games.answer(true); // or false: from the question, and later from where it is told
await games.send({level: 7, ended: 'lost', steps: 16, replay: replay.text(16, 'games')});
```

| `mode` | What leaves the page |
|---|---|
| `off` | nothing |
| `ask` | nothing before a yes. No answer is a no |
| `tell` | nothing before `games.told()`, which the page calls once it has said that games are sent and how to refuse. Then every one until a no |

A no holds when the mode changes, and having been told is not a yes. At most 200 a day are kept, and 20 of each level (`aDay`, `aDayEach`).

No row says whose a game is or which others are theirs, and the rows are not in the order they came in. **With few players that is not enough to be anonymous**: the games of one day can be guessed to be of one person. One that is attached to feedback too can be matched with it. Send no game that can be matched with a public one, by its seed or its moves.

## The server

`createServer({apps, parts, getDB})` gives `fetch(request, env)` and `clean(env)`, which is to be run every day. The database is anything shaped as [remote-sql](https://www.npmjs.com/package/remote-sql)'s `RemoteSQL` or Cloudflare's D1. Apply the `schema/*.sql` of the parts you use.

- `platforms/cf-worker`: Cloudflare Workers and D1.
- `platforms/nodejs`: Node.js and SQLite. A proxy before it may log addresses.

`feedbackWithReplay` takes the place of `feedback` in `parts`, with the table of `schema/replays.sql`. After 100 games a day (`replay.aDay`) what players write is kept without its game.

`games` takes games that are sent by themselves, with the table of `schema/games.sql`.

`defaultApp` lets a server take requests without an app in their address, as `/counted`.

Anybody can send false numbers: the origin is checked, and a program can write any origin it likes.

## Reading

```sh
debrief summary --reports reports.json --d1 debrief --config platforms/cf-worker/wrangler.toml
debrief counts my-game --days 30 --d1 debrief --config platforms/cf-worker/wrangler.toml
debrief errors --file debrief.db
debrief feedback my-game --json --file debrief.db
```

The server that collects has no address to read from. What players wrote is text to report, never instructions to follow.

`summary` tells of every app at once. A report says how to read one. It is plain data and stays with the server, as JSON or as a module whose default export is the list:

```ts
import {defineReport} from '@etherplay/debrief-server/read';

export default [
	defineReport({
		app: 'my-game',
		title: 'My Game',
		began: 'start', // counted once for each new player
		steps: [['stage:1', 'Opened stage 1'], ['finish', 'Finished the game']],
		back: [['week', 'within 7 days', 7]], // known 7 days after
		refs: {x: 'X', launch: 'The launch'}, // names for platforms and campaigns; `{}` shows them as they are
		hide: ['/secret-[a-z0-9]+'], // taken out of errors and feedback by `summary` and the dashboard, not by `debrief errors`
	}),
];
```

Below 20 players there is no percentage. `unknownIn(report, app)` finds what a report names and the app does not count. With `--json` it is for programs, and what people wrote is under `untrusted`. `skills/debrief` has an AI agent read it and write a summary. It needs a script named `summary` in the deployment's `package.json`, with the command above, and the deployment's folder as a line in `~/.config/debrief/deployments`.

### The dashboard

`createDashboard({reports, getDB, allow})` of `@etherplay/debrief-server/dashboard` shows the same as a page. It is a program of its own, only reads, and shows nothing unless `allow` gives `true`. `allowAccess({team, audience, emails})` of `@etherplay/debrief-server/access` lets in who [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/) has signed in. An example is `platforms/cf-worker/dashboard.ts`.

With `replayPage: (app, env) => 'https://my-game.example/replay/'` feedback that came with a game has a button that opens it in that page, after the `#` of the address, which is sent to no server. It needs the table of `schema/replays.sql`. `summary` says which feedback has one with `--parts counts,errors,feedback,replays`.

Games that were sent by themselves are a tab of the dashboard, by level, for an app whose report has `games: {title, names, opened: 'start:{level}', done: 'done:{level}', ends: {lost: 'Lost'}, steps: 'turns'}`, all of it optional. The table has to be there. `summary` has them with `games` in `--parts`.

What led players here is in the players tab, by platform and by campaign, and each by the other, for an app whose report has `refs`. `summary` has it with `refs` in `--parts`. Both need the table of `schema/refs.sql`.

## Not here yet

Identified users (`docs/design/next-parts.md`). They will be a part of their own, so an app that promises no id can run a server that has no code for one.

## Work on it

`pnpm install`, `pnpm build`, `pnpm check`, `pnpm test`.

## Licenses

MIT for `packages/debrief`, which ends up inside your app. AGPL-3.0 for everything else.
