# @etherplay/debrief

## 0.3.0

### Minor Changes

- 9583c43: Replay: a player can send their game with their feedback (`@etherplay/debrief/replay`), the server keeps it with `feedbackWithReplay`, and the dashboard opens it in the game's own page (`replayPage`).

## 0.2.0

### Minor Changes

- a734a15: `createErrors` takes `allowed`, asked before each report, for apps that let players refuse error reports. By default they always go through, as before.

## 0.1.0

### Minor Changes

- 46fb3f0: First release: anonymous counts, error reports and feedback, each a part of its own, on one server for any number of apps.
