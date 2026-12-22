// Bundles the webview scripts (src/webview/*.ts) into single browser files in out/webview/,
// and the checker script for AI skills into out/tools/check-gdd.js.
// A webview can only load plain JavaScript files, so each screen's TypeScript, together with the
// shared modules it imports (such as the message types), is turned into one file here.
//
//   node esbuild.mjs           build once (part of `npm run build`)
//   node esbuild.mjs --watch   rebuild whenever a webview file changes
import * as esbuild from 'esbuild';

const options = {
  entryPoints: ['src/webview/gameDesign.ts', 'src/webview/conceptArt.ts', 'src/webview/entities3d.ts', 'src/webview/texturing.ts', 'src/webview/cloth.ts', 'src/webview/soundEffects.ts', 'src/webview/mergeProposal.ts', 'src/webview/aiModels.ts'],
  outdir: 'out/webview',
  bundle: true,
  format: 'iife',        // wraps each file in a function so its variables do not leak into the page
  platform: 'browser',
  target: 'es2022',
  sourcemap: true,       // lets the webview developer tools show the original TypeScript
  logLevel: 'info',
};

// The checker script that Brikstep copies into the AI skills it writes (src/tools/checkGdd.ts).
// It runs in plain Node.js, outside VS Code, so everything it uses is bundled into this one file.
const checkerOptions = {
  entryPoints: { 'check-gdd': 'src/tools/checkGdd.ts' },
  outdir: 'out/tools',
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node18',
  logLevel: 'info',
};

if (process.argv.includes('--watch')) {
  for (const o of [options, checkerOptions]) {
    const context = await esbuild.context(o);
    await context.watch();
  }
} else {
  await esbuild.build(options);
  await esbuild.build(checkerOptions);
}
