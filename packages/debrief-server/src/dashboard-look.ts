/** The dashboard's style and its one script, each at an address of its own: the page may run nothing else. */
export const STYLE = `:root {
	color-scheme: light dark;
	--bg: #f4f3ef; --card: #fff; --ink: #1c1f24; --soft: #62666f; --line: #dedbd2;
	--bar: #2f6f8f; --track: #e9e6de; --bad: #b3372b; --bad-bg: #fbeae7; --new: #8a5a00; --new-bg: #fbf0d9;
}
@media (prefers-color-scheme: dark) {
	:root {
		--bg: #14171b; --card: #1d2127; --ink: #e9e8e4; --soft: #a0a5ae; --line: #323740;
		--bar: #6fb3d2; --track: #2a2f37; --bad: #ff9c8f; --bad-bg: #3a2220; --new: #f0c36a; --new-bg: #352c19;
	}
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.45 system-ui, sans-serif; }
main { max-width: 920px; margin: 0 auto; padding: 16px 16px 64px; }
header { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; justify-content: space-between; margin-bottom: 16px; }
h1 { font-size: 22px; margin: 0; overflow-wrap: anywhere; }
h2 { font-size: 16px; margin: 0 0 12px; }
h3 { font-size: 14px; margin: 16px 0 6px; color: var(--soft); }
.within { list-style: none; margin: 10px 0 6px; padding: 0 0 0 12px; border-left: 3px solid var(--track); display: grid; gap: 6px; }
.within span { overflow-wrap: anywhere; }
section, .game { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 16px; margin-bottom: 16px; }
a { color: inherit; text-decoration: none; }
[hidden] { display: none !important; }
a:focus-visible, summary:focus-visible { outline: 3px solid var(--bar); outline-offset: 2px; }
.back { display: inline-flex; align-items: center; min-height: 44px; padding-right: 8px; color: var(--bar); }
.pick { display: flex; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: var(--card); }
.pick a, .tabs a { display: flex; align-items: center; justify-content: center; min-height: 44px; }
.pick a { padding: 0 14px; }
.pick [aria-current], .tabs [aria-current] { background: var(--bar); color: var(--card); }
.look { list-style: none; margin: 0; padding: 0; }
.look li { border-top: 1px solid var(--line); }
.look a { min-height: 44px; padding: 10px 0; display: flex; gap: 10px; align-items: baseline; }
.tag { flex: none; font-size: 13px; border-radius: 5px; padding: 2px 7px; background: var(--new-bg); color: var(--new); }
.tag.bad { background: var(--bad-bg); color: var(--bad); }
.games { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); }
.game { display: flex; flex-direction: column; align-items: stretch; width: 100%; text-align: left; margin: 0; }
.game:hover { border-color: var(--bar); }
.game b { font-size: 17px; }
.big { font-size: 30px; font-weight: 650; font-variant-numeric: tabular-nums; line-height: 1.2; margin-top: 8px; }
.soft { color: var(--soft); font-size: 14px; }
.facts { margin: 10px 0 0; display: grid; gap: 4px; font-size: 15px; }
.facts div { display: flex; justify-content: space-between; gap: 12px; }
.facts dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
.facts .bad { color: var(--bad); }
.tabs { display: grid; grid-template-columns: repeat(3, auto); border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: var(--card); margin-bottom: 16px; }
.tabs a { padding: 0 4px; font-size: 14px; white-space: nowrap; }
.tabs.four { grid-template-columns: repeat(4, auto); }
@media (max-width: 379px) { .tabs.four { grid-template-columns: repeat(2, 1fr); } }
.level summary { position: relative; padding-left: 20px; list-style: none; }
.level summary::-webkit-details-marker { display: none; }
.level summary::before { content: '▸'; position: absolute; left: 0; }
.level[open] summary::before { content: '▾'; }
.level progress { margin: 4px 0; }
.played { list-style: none; margin: 0; padding: 0; }
.played li { display: flex; justify-content: space-between; align-items: center; gap: 12px; border-top: 1px solid var(--line); min-height: 52px; }
.played .soft { white-space: nowrap; }
.steps { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
.row { display: flex; justify-content: space-between; gap: 12px; }
.n { font-variant-numeric: tabular-nums; white-space: nowrap; }
.drop { color: var(--bad); font-size: 14px; }
svg { display: block; width: 100%; height: 120px; }
.axis { display: flex; justify-content: space-between; }
details { border-top: 1px solid var(--line); padding: 4px 0; }
summary { cursor: pointer; padding: 8px 0; min-height: 44px; overflow-wrap: anywhere; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--bg); border-radius: 6px; padding: 10px; font-size: 13px; margin: 4px 0 10px; }
.said { border-top: 1px solid var(--line); padding: 12px 0; }
.said p { margin: 4px 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.watch { display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: 8px; background: var(--bar); color: var(--card); margin: 4px 0; }
.empty { color: var(--soft); margin: 0; }
.tag { margin-right: 8px; }
.look .tag { margin: 0; }
.look a > :last-child { overflow-wrap: anywhere; min-width: 0; }
.note { margin: 10px 0 0; }
progress { appearance: none; display: block; width: 100%; height: 10px; margin-top: 4px; border: 0; border-radius: 5px; overflow: hidden; background: var(--track); }
progress::-webkit-progress-bar { background: var(--track); }
progress::-webkit-progress-value { background: var(--bar); border-radius: 5px; }
progress::-moz-progress-bar { background: var(--bar); border-radius: 5px; }
rect { fill: var(--bar); }
`;

/** What was looked at is remembered in this browser. New is what is not. */
export const SCRIPT = `
const go = document.querySelector('[data-go]');
// not in the way of who goes back
if (go) location.replace(go.href);
const KEY = 'debrief:seen';
let seen = {};
try { seen = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const today = Math.floor(Date.now() / 86400000);
for (const node of document.querySelectorAll('[data-new]')) {
	const left = node.dataset.new.split(' ').filter((one) => one && !(one in seen));
	node.hidden = !left.length;
	for (const n of node.querySelectorAll('[data-n]')) n.textContent = left.length;
}
const nothing = document.querySelector('[data-nothing]');
if (nothing) nothing.hidden = [...document.querySelectorAll('.look li')].some((one) => !one.hidden);
for (const node of document.querySelectorAll('[data-seen]')) for (const one of node.dataset.seen.split(' ')) if (one) seen[one] = today;
// as long as feedback is kept, and more
for (const one in seen) if (seen[one] < today - 400) delete seen[one];
try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch {}
`;
