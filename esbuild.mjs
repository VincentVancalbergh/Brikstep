// Bundles the webview scripts (src/webview/*.ts) into single browser files in out/webview/.
// A webview can only load plain JavaScript files, so each screen's TypeScript, together with the
// shared modules it imports (such as the message types), is turned into one file here.
//
//   node esbuild.mjs           build once (part of `npm run build`)
//   node esbuild.mjs --watch   rebuild whenever a webview file changes
import * as esbuild from 'esbuild';

const options = {
  entryPoints: ['src/webview/gameDesign.ts', 'src/webview/conceptArt.ts', 'src/webview/texturing.ts', 'src/webview/mergeProposal.ts', 'src/webview/aiModels.ts'],
  outdir: 'out/webview',
  bundle: true,
  format: 'iife',        // wraps each file in a function so its variables do not leak into the page
  platform: 'browser',
  target: 'es2022',
  sourcemap: true,       // lets the webview developer tools show the original TypeScript
  logLevel: 'info',
};

if (process.argv.includes('--watch')) {
  const context = await esbuild.context(options);
  await context.watch();
} else {
  await esbuild.build(options);
}
