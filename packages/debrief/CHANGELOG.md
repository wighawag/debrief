# @etherplay/debrief

## 0.7.0

### Minor Changes

- d1cda97: `build` is the commit the page was built from, and the README says how to get it. `createErrors` and `createFeedback` say once in the console if it names none. Nothing else changes: any `build` goes on as before.

## 0.6.0

### Minor Changes

- a8e709a: Links with a campaign: `?ref=reddit/launch`. The dashboard and the summary compare platforms, campaigns, and each by the other. `?ref=reddit` goes on as before. Deploy the server before the page, and post links with a campaign after both: a browser keeps what its first link was counted under.

## 0.5.0

### Minor Changes

- 78f1713: Links: how many players came by each, and how far they got. An app lists them in `counts.refs`, or takes `'any'`, and gives `ref` to `createCounts`. A server whose app has `refs` needs the table of `schema/refs.sql` first. The summary has them with `refs` in `--parts`, the dashboard where a report has `refs`.

## 0.4.0

### Minor Changes

- d858777: Games that are sent without feedback, to see at which level players struggle: `@etherplay/debrief/games` with the modes `off`, `ask` and `tell`, `@etherplay/debrief-server/games` with a table of its own, and a tab in the dashboard.

## 0.3.0

### Minor Changes

- 9583c43: Replay: a player can send their game with their feedback (`@etherplay/debrief/replay`), the server keeps it with `feedbackWithReplay`, and the dashboard opens it in the game's own page (`replayPage`).

## 0.2.0

### Minor Changes

- a734a15: `createErrors` takes `allowed`, asked before each report, for apps that let players refuse error reports. By default they always go through, as before.

## 0.1.0

### Minor Changes

- 46fb3f0: First release: anonymous counts, error reports and feedback, each a part of its own, on one server for any number of apps.
