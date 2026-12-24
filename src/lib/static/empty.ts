// Stand-in for node:fs / node:path in the static demo's browser bundle. Never called there:
// storage.ts and kb/load.ts use localStorage and bundled listings in the browser.
const empty = {};
export default empty;
