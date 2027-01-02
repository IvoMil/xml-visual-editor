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
      'src/grid-view/styles/grid-table.css',
      'src/grid-view/styles/grid-controls.css',
      'src/grid-view/styles/grid-ergonomics.css',
      'src/shared-ui/shortcuts-overlay.css',
      'src/shared-ui/toolbar-context-menu.css',
    ],
    outCss: 'dist/webviews/grid-view.css',
  },
  {
    name: 'schema-viewer',
    entry: 'src/schema-viewer/webview/main.tsx',
    outJs: 'dist/webviews/schema-viewer.js',
    cssSources: [
      'src/schema-viewer/styles/schema-viewer.css',
      'src/schema-viewer/styles/schema-diagram.css',
      'src/schema-viewer/styles/schema-list.css',
      'src/shared-ui/shortcuts-overlay.css',
      'src/shared-ui/toolbar-context-menu.css',
    ],
    outCss: 'dist/webviews/schema-viewer.css',
  },
  {
    name: 'sample-xml-dialog',
    entry: 'src/sample-xml/webview/main.tsx',
    outJs: 'dist/webviews/sample-xml-dialog.js',
    cssSources: ['src/sample-xml/styles/sample-xml-dialog.css'],
    outCss: 'dist/webviews/sample-xml-dialog.css',
  },
  {
    name: 'html-docs-dialog',
    entry: 'src/schema-viewer/webview/html-docs-dialog-main.tsx',
    outJs: 'dist/webviews/html-docs-dialog.js',
    cssSources: ['src/schema-viewer/styles/html-docs-dialog.css'],
    outCss: 'dist/webviews/html-docs-dialog.css',
  },
  {
    name: 'info-panel',
    entry: 'src/panels/webview/info-main.tsx',
    outJs: 'dist/webviews/info-panel.js',
    cssSources: [
      'src/panels/styles/info-panel.css',
      'src/shared-ui/toolbar-context-menu.css',
    ],
    outCss: 'dist/webviews/info-panel.css',
  },
  {
    name: 'attributes-panel',
    entry: 'src/panels/webview/attributes-main.tsx',
    outJs: 'dist/webviews/attributes-panel.js',
    cssSources: [
      'src/panels/styles/attributes-panel.css',
      'src/shared-ui/toolbar-context-menu.css',
    ],
    outCss: 'dist/webviews/attributes-panel.css',
  },
  {
    name: 'elements-panel',
    entry: 'src/panels/webview/elements-main.tsx',
    outJs: 'dist/webviews/elements-panel.js',
    cssSources: [
      'src/panels/styles/elements-panel.css',
      'src/shared-ui/toolbar-context-menu.css',
    ],
    outCss: 'dist/webviews/elements-panel.css',
  },
  {
    name: 'xpath-panel',
    entry: 'src/xpath/webview/main.tsx',
    outJs: 'dist/webviews/xpath-panel.js',
    cssSources: [
      'src/xpath/styles/xpath-panel.css',
      'src/shared-ui/toolbar-context-menu.css',
    ],
    outCss: 'dist/webviews/xpath-panel.css',
  },
  {
    name: 'compare-view',
    entry: 'src/compare/webview/main.tsx',
    outJs: 'dist/webviews/compare-view.js',
    cssSources: [
      'src/grid-view/styles/grid-theme.css',
      'src/grid-view/styles/grid-layout.css',
      'src/grid-view/styles/grid-table.css',
      'src/shared-ui/shortcuts-overlay.css',
      'src/compare/styles/compare-view.css',
    ],
    outCss: 'dist/webviews/compare-view.css',
  },
  {
    name: 'folder-compare',
    entry: 'src/compare/webview/folder-main.tsx',
    outJs: 'dist/webviews/folder-compare.js',
    cssSources: ['src/compare/styles/folder-compare.css'],
    outCss: 'dist/webviews/folder-compare.css',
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

  /** @type {esbuild.BuildOptions} */
  const hostOptions = {
    entryPoints: ['src/extension.ts'],
    outfile: 'dist/extension.js',
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: ['node20'],
    external: ['vscode'],
    sourcemap: true,
    minify: !isWatch,
    logLevel: 'info',
  };

  if (isWatch) {
    const hostCtx = await esbuild.context(hostOptions);
    await hostCtx.watch();
    console.log('[esbuild] Watching src/extension.ts -> dist/extension.js');
  } else {
    await esbuild.build(hostOptions);
  }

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
