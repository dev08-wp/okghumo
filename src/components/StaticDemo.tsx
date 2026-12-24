// Normal app: nothing here. The GitHub Pages build (`npm run build:pages`) resolves
// StaticDemo.static.tsx instead (next.config.ts → turbopack.resolveExtensions), which runs the
// app's API inside the browser. Keeping it out of this file keeps server code out of normal pages.
export function StaticDemoBar() {
  return null;
}
