import * as esbuild from 'esbuild';
import * as fs from 'fs';
import * as path from 'path';

const isWatch = process.argv.includes('--watch');

const webviewEntries = [
  {
    name: 'grid-view',
    entry: 'src/grid-view/webview/main.tsx',
    outJs: 'dist/webviews/grid-view.js',
    cssSources: [
      'src/grid-view/styles/grid-theme.css',
      'src/grid-view/styles/grid-layout.css',
    ],
    outCss: 'dist/webviews/grid-view.css',
  },
  {
    name: 'schema-viewer',
    entry: 'src/schema-viewer/webview/main.tsx',
    outJs: 'dist/webviews/schema-viewer.js',
    cssSources: ['src/schema-viewer/styles/schema-viewer.css'],
    outCss: 'dist/webviews/schema-viewer.css',
  },
  {
    name: 'sample-xml-dialog',
    entry: 'src/sample-xml/webview/main.tsx',
    outJs: 'dist/webviews/sample-xml-dialog.js',
    cssSources: ['src/sample-xml/styles/sample-xml-dialog.css'],
    outCss: 'dist/webviews/sample-xml-dialog.css',
  },
];

function copyCssFiles() {
  for (const item of webviewEntries) {
    if (!item.cssSources || item.cssSources.length === 0) continue;
    const outDir = path.dirname(item.outCss);
    fs.mkdirSync(outDir, { recursive: true });
    const combined = item.cssSources.map((src) => fs.readFileSync(src, 'utf8')).join('\n');
    fs.writeFileSync(item.outCss, combined, 'utf8');
  }
}

async function buildAll() {
  copyCssFiles();

  for (const item of webviewEntries) {
    if (!fs.existsSync(item.entry)) {
      console.log(`[esbuild] Skipping ${item.name} (entry ${item.entry} not present yet)`);
      continue;
    }

    /** @type {esbuild.BuildOptions} */
    const options = {
      entryPoints: [item.entry],
      outfile: item.outJs,
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: ['es2021', 'chrome114'],
      sourcemap: true,
      minify: !isWatch,
      jsx: 'automatic',
      jsxImportSource: 'preact',
      logLevel: 'info',
    };

    if (isWatch) {
      const ctx = await esbuild.context(options);
      await ctx.watch();
      console.log(`[esbuild] Watching ${item.entry} -> ${item.outJs}`);
    } else {
      await esbuild.build(options);
    }
  }
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
