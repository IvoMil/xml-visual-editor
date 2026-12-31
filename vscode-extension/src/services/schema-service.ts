import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as https from 'https';
import * as http from 'http';
import * as crypto from 'crypto';
import { EngineClient } from '../engine/engine-client';
import { resolveSchemaOffline } from './xml-catalog-service';

const SCHEMA_LOCATION_PATTERN = /xsi:noNamespaceSchemaLocation\s*=\s*["']([^"']+)["']/;
const SCHEMA_LOCATION_NS_PATTERN = /xsi:schemaLocation\s*=\s*["']([^"']+)["']/;
const ROOT_XMLNS_PATTERN = /<[A-Za-z_][\w:.-]*[^>]*\bxmlns\s*=\s*["']([^"']+)["']/;
const HTTP_URL_PATTERN = /^https?:\/\//i;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 5;

/** Extract all `schemaLocation` targets from `<xs:include>` and `<xs:import>` elements (pure, re-entrancy safe). */
export function extractSchemaImportLocations(content: string): string[] {
  const results: string[] = [];
  const pattern = /<(?:xs|xsd)?:?(?:include|import)[^>]*\bschemaLocation\s*=\s*["']([^"']+)["']/g;
  for (const match of content.matchAll(pattern)) {
    if (match[1]) {
      results.push(match[1]);
    }
  }
  return results;
}

export type SchemaLoadResult = 'loaded' | 'no-reference' | 'load-failed';

export class SchemaService implements vscode.Disposable {
  /** Maps document URI → schema_id used by the engine */
  private readonly documentSchemas = new Map<string, string>();
  /** Maps document URI → resolved local schema file path */
  private readonly documentSchemaPaths = new Map<string, string>();
  /** Maps schema_id → resolved local schema file path */
  private readonly schemaIdToFilePath = new Map<string, string>();
  /** Tracks which schema files have been loaded (by file_path → schema_id) */
  private readonly loadedSchemaFiles = new Map<string, string>();
  private nextSchemaId = 1;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly cacheDir: string;

  constructor(
    private readonly engineClient: EngineClient,
    globalStorageUri: vscode.Uri,
  ) {
    this.cacheDir = path.join(globalStorageUri.fsPath, 'schema-cache');
  }

  async loadSchemaForDocument(document: vscode.TextDocument): Promise<SchemaLoadResult> {
    const isXml =
      document.languageId === 'xml' || document.uri.fsPath.toLowerCase().endsWith('.xml');
    if (!isXml || !this.engineClient.isReady()) {
      return 'no-reference';
    }

    const schemaRef = this.detectSchemaRef(document);
    if (!schemaRef) {
      return 'no-reference';
    }

    try {
      let localPath: string;
      if (HTTP_URL_PATTERN.test(schemaRef)) {
        localPath = await this.resolveHttpSchema(schemaRef);
      } else {
        localPath = schemaRef;
      }

      if (!fs.existsSync(localPath)) {
        console.warn(`[XVE] Schema file not found: ${localPath}`);
        void vscode.window.showWarningMessage(
          `Schema file not found: ${path.basename(localPath)}. Use "Load XSD Schema" command to load manually.`,
        );
        return 'load-failed';
      }
      const schemaId = await this.ensureSchemaLoaded(localPath);
      this.documentSchemas.set(document.uri.toString(), schemaId);
      this.documentSchemaPaths.set(document.uri.toString(), localPath);
      return 'loaded';
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[XVE] Schema auto-detection failed: ${message}`);
      return 'load-failed';
    }
  }

  async loadSchemaFromFile(filePath: string): Promise<string> {
    if (!this.engineClient.isReady()) {
      throw new Error('Engine is not ready');
    }

    try {
      const schemaId = await this.ensureSchemaLoaded(filePath);
      return schemaId;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      void vscode.window.showErrorMessage(`Failed to load schema: ${message}`);
      throw err;
    }
  }

  getSchemaIdForDocument(documentUri: string): string | undefined {
    return this.documentSchemas.get(documentUri);
  }

  getSchemaFilePathForDocument(documentUri: string): string | undefined {
    const direct = this.documentSchemaPaths.get(documentUri);
    if (direct) return direct;
    const schemaId = this.documentSchemas.get(documentUri);
    return schemaId ? this.schemaIdToFilePath.get(schemaId) : undefined;
  }

  getSchemaFilePathForId(schemaId: string): string | undefined {
    return this.schemaIdToFilePath.get(schemaId);
  }

  /** Returns the raw detected schema reference (local path or HTTP URL) for diagnostics. */
  getDetectedSchemaRef(document: vscode.TextDocument): string | null {
    return this.detectSchemaRef(document);
  }

  async resolveSchemaFilePathForDocument(
    document: vscode.TextDocument,
  ): Promise<string | undefined> {
    if (document.uri.fsPath.toLowerCase().endsWith('.xsd')) {
      return document.uri.fsPath;
    }
    const existing = this.getSchemaFilePathForDocument(document.uri.toString());
    if (existing && fs.existsSync(existing)) {
      return existing;
    }
    const status = await this.loadSchemaForDocument(document);
    if (status === 'loaded') {
      return this.getSchemaFilePathForDocument(document.uri.toString());
    }
    return undefined;
  }

  associateSchemaWithDocument(documentUri: string, schemaId: string): void {
    this.documentSchemas.set(documentUri, schemaId);
    const filePath = this.schemaIdToFilePath.get(schemaId);
    if (filePath) {
      this.documentSchemaPaths.set(documentUri, filePath);
    }
  }

  clearDocumentAssociations(): void {
    this.documentSchemas.clear();
    this.documentSchemaPaths.clear();
  }

  dispose(): void {
    this.documentSchemas.clear();
    this.documentSchemaPaths.clear();
    this.schemaIdToFilePath.clear();
    this.loadedSchemaFiles.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
  }

  private async ensureSchemaLoaded(filePath: string): Promise<string> {
    // Check if this file was already loaded
    const existing = this.loadedSchemaFiles.get(filePath);
    if (existing) {
      return existing;
    }

    const schemaId = `schema_${this.nextSchemaId++}`;
    const result = (await this.engineClient.sendRequest(
      'schema.load',
      {
        schema_id: schemaId,
        file_path: filePath,
      },
      60000,
    )) as { success: boolean };

    if (!result.success) {
      throw new Error(`Engine failed to load schema: ${filePath}`);
    }

    this.loadedSchemaFiles.set(filePath, schemaId);
    this.schemaIdToFilePath.set(schemaId, filePath);
    return schemaId;
  }

  private detectSchemaRef(document: vscode.TextDocument): string | null {
    // Only scan the first 50 lines for schema references
    const maxLines = Math.min(document.lineCount, 50);
    const headerText = document.getText(new vscode.Range(0, 0, maxLines, 0));

    let rawLocation: string | undefined;
    let targetNamespace: string | undefined;

    const noNsMatch = SCHEMA_LOCATION_PATTERN.exec(headerText);
    if (noNsMatch?.[1]) {
      rawLocation = noNsMatch[1];
    } else {
      const nsMatch = SCHEMA_LOCATION_NS_PATTERN.exec(headerText);
      if (nsMatch?.[1]) {
        const parts = nsMatch[1].trim().split(/\s+/);
        if (parts.length >= 2) {
          targetNamespace = parts[0];
          rawLocation = parts[1];
        }
      }
    }

    if (!targetNamespace) {
      const xmlnsMatch = ROOT_XMLNS_PATTERN.exec(headerText);
      if (xmlnsMatch?.[1]) targetNamespace = xmlnsMatch[1];
    }

    // 1. Check offline OASIS XML Catalogs & local schemaMappings BEFORE any network fetch
    const cfg = vscode.workspace.getConfiguration('xmlVisualEditor', document.uri);
    const catalogPaths = cfg.get<string[]>('xmlCatalogs', []);
    const schemaMappings = cfg.get<Record<string, string>>('schemaMappings', {});
    const workspaceRoot =
      vscode.workspace.getWorkspaceFolder?.(document.uri)?.uri.fsPath ??
      vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const offlineResolved = resolveSchemaOffline({
      schemaRef: rawLocation,
      targetNamespace,
      documentFsPath: document.uri.scheme === 'file' ? document.uri.fsPath : undefined,
      schemaMappings,
      catalogPaths,
      workspaceRoot,
    });
    if (offlineResolved) {
      return offlineResolved;
    }

    if (rawLocation) {
      return this.resolveSchemaRef(document, rawLocation);
    }
    return null;
  }

  /**
   * Resolve a schema reference to either a local path or an HTTP URL.
   * For HTTP URLs, returns the local file if it exists in the document's directory,
   * otherwise returns the full URL for later download.
   */
  private resolveSchemaRef(document: vscode.TextDocument, schemaRef: string): string | null {
    if (path.isAbsolute(schemaRef)) {
      return schemaRef;
    }

    // Handle HTTP/HTTPS URLs — check local first, otherwise return the URL
    if (HTTP_URL_PATTERN.test(schemaRef)) {
      const urlPath = new URL(schemaRef).pathname;
      const filename = path.basename(urlPath);
      if (filename) {
        const docDir = path.dirname(document.uri.fsPath);
        const localPath = path.join(docDir, filename);
        if (fs.existsSync(localPath)) {
          return localPath;
        }
      }
      return schemaRef; // Return URL for download
    }

    // Resolve relative to the document's directory
    const docDir = path.dirname(document.uri.fsPath);
    return path.resolve(docDir, schemaRef);
  }

  /** Download an HTTP schema and all its imports/includes to the cache directory. */
  private async resolveHttpSchema(url: string): Promise<string> {
    return vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Downloading XSD schema…',
        cancellable: false,
      },
      async (progress) => {
        await fs.promises.mkdir(this.cacheDir, { recursive: true });
        const localPath = await this.cachePathForUrl(url);
        progress.report({ message: path.basename(localPath) });
        await this.downloadSchemaRecursive(url, new Set<string>());
        return localPath;
      },
    );
  }

  /** Recursively download a schema and its imports/includes. */
  private async downloadSchemaRecursive(url: string, visited: Set<string>): Promise<void> {
    if (visited.has(url)) {
      return;
    }
    visited.add(url);

    const localPath = await this.cachePathForUrl(url);
    let content: string;

    if (fs.existsSync(localPath)) {
      content = await fs.promises.readFile(localPath, 'utf-8');
    } else {
      const buffer = await this.httpGet(url);
      content = buffer.toString('utf-8');
      await fs.promises.writeFile(localPath, content, 'utf-8');
    }

    // Parse for xs:import / xs:include schemaLocation references without shared mutable regex state
    const refs = extractSchemaImportLocations(content);
    for (const ref of refs) {
      const childUrl = HTTP_URL_PATTERN.test(ref) ? ref : new URL(ref, url).toString();
      await this.downloadSchemaRecursive(childUrl, visited);
    }
  }

  /** Compute a local cache path for a schema URL, avoiding filename collisions. */
  private async cachePathForUrl(url: string): Promise<string> {
    const filename = path.basename(new URL(url).pathname);
    const candidate = path.join(this.cacheDir, filename);
    const markerPath = `${candidate}.url`;
    try {
      const stored = (await fs.promises.readFile(markerPath, 'utf-8')).trim();
      if (stored === url) {
        return candidate;
      }
      const hash = crypto.createHash('sha256').update(url).digest('hex').substring(0, 8);
      return path.join(this.cacheDir, `${hash}_${filename}`);
    } catch {
      // Marker does not exist yet — claim this filename best-effort
      if (!fs.existsSync(candidate)) {
        try {
          await fs.promises.mkdir(this.cacheDir, { recursive: true });
          await fs.promises.writeFile(markerPath, url, 'utf-8');
        } catch {
          // Best effort — proceed without marker
        }
      }
      return candidate;
    }
  }

  /** Perform an HTTP(S) GET request using Node.js built-in modules with bounded redirect resolution. */
  private httpGet(url: string, redirectsLeft = MAX_REDIRECTS): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const get = url.startsWith('https') ? https.get : http.get;
      const req = get(
        url,
        {
          timeout: DOWNLOAD_TIMEOUT_MS,
          headers: {
            // eslint-disable-next-line @typescript-eslint/naming-convention
            'User-Agent': 'XMLVisualEditor/1.0',
            // eslint-disable-next-line @typescript-eslint/naming-convention
            Accept: 'text/xml,application/xml,application/xsd+xml,*/*',
          },
        },
        (res) => {
          if (
            res.statusCode &&
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location
          ) {
            res.resume();
            if (redirectsLeft <= 0) {
              reject(new Error(`Too many redirects while downloading ${url}`));
              return;
            }
            const nextUrl = new URL(res.headers.location, url).toString();
            this.httpGet(nextUrl, redirectsLeft - 1).then(resolve, reject);
            return;
          }
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`HTTP ${res.statusCode} for ${url}`));
            return;
          }
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => resolve(Buffer.concat(chunks)));
          res.on('error', reject);
        },
      );
      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Download timed out: ${url}`));
      });
      req.on('error', (err) => {
        reject(new Error(`Failed to download ${url}: ${err.message}`));
      });
    });
  }
}
