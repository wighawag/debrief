# AGENTS.md

Anonymous counts, error reports and feedback for web games and apps. `README.md` says how it is used.

- **No id, in what is here now.** Counts are sums, and the server reads no address or browser name. Replays and games are what one player did: parts of their own that a server can be built without, and so will identified users be.
- **Whether a game may leave the page is decided in `packages/debrief/src/games.ts`**, at the moment it would, and nowhere else.
- **A part that is not imported leaves nothing in the bundle.** `test/bundle.test.ts` checks it for the page and the server.
- **What pages in the wild send keeps being accepted.** Old builds of games stay online.
- **Licenses:** `packages/debrief` is MIT, since it ends up inside apps, and takes no code from the rest, which is AGPL-3.0.

Checks: `pnpm check` and `pnpm test`.

## Shipping

Releases go through changesets and `.github/workflows/release.yml`; nothing is published from a laptop, but for the empty 0.0.0 that a new package needs once.

1. Push the change with its changeset (`pnpm changeset`) to `main`, with the `test` workflow green.
2. The `release` workflow opens or updates the "Version Packages" PR. Merge it, and the workflow publishes to npm through trusted publishing. If nothing follows a merge, run it by hand: `gh workflow run release.yml`.
3. Check with `npm view @etherplay/debrief version` and `npm view @etherplay/debrief-server version`.

`platforms/` is an example of a deployment and is not published. Each server is deployed on its own.
