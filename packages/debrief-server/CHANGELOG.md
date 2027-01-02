# @etherplay/debrief-server

## 0.6.1

### Patch Changes

- Updated dependencies [d1cda97]
  - @etherplay/debrief@0.7.0

## 0.6.0

### Minor Changes

- a8e709a: Links with a campaign: `?ref=reddit/launch`. The dashboard and the summary compare platforms, campaigns, and each by the other. `?ref=reddit` goes on as before. Deploy the server before the page, and post links with a campaign after both: a browser keeps what its first link was counted under.

### Patch Changes

- Updated dependencies [a8e709a]
  - @etherplay/debrief@0.6.0

## 0.5.0

### Minor Changes

- 78f1713: Links: how many players came by each, and how far they got. An app lists them in `counts.refs`, or takes `'any'`, and gives `ref` to `createCounts`. A server whose app has `refs` needs the table of `schema/refs.sql` first. The summary has them with `refs` in `--parts`, the dashboard where a report has `refs`.

### Patch Changes

- Updated dependencies [78f1713]
  - @etherplay/debrief@0.5.0

## 0.4.0

### Minor Changes

- d858777: Games that are sent without feedback, to see at which level players struggle: `@etherplay/debrief/games` with the modes `off`, `ask` and `tell`, `@etherplay/debrief-server/games` with a table of its own, and a tab in the dashboard.

### Patch Changes

- Updated dependencies [d858777]
  - @etherplay/debrief@0.4.0

## 0.3.0

### Minor Changes

- 9583c43: Replay: a player can send their game with their feedback (`@etherplay/debrief/replay`), the server keeps it with `feedbackWithReplay`, and the dashboard opens it in the game's own page (`replayPage`).

### Patch Changes

- Updated dependencies [9583c43]
  - @etherplay/debrief@0.3.0

## 0.2.0

### Minor Changes

- 7a5b1af: `debrief summary`, and `@etherplay/debrief-server/read` behind it: every app at once, with new players, how far they get, who comes back, errors and feedback. `@etherplay/debrief-server/dashboard` shows the same as a page, with `@etherplay/debrief-server/access` to let in only who Cloudflare Access has signed in.

## 0.1.1

### Patch Changes

- Updated dependencies [a734a15]
  - @etherplay/debrief@0.2.0

## 0.1.0

### Minor Changes

- 46fb3f0: First release: anonymous counts, error reports and feedback, each a part of its own, on one server for any number of apps.

### Patch Changes

- Updated dependencies [46fb3f0]
  - @etherplay/debrief@0.1.0
