import * as vscode from 'vscode';
import { ChildProcess, spawn } from 'child_process';
import * as fs from 'fs';
import { StringDecoder } from 'string_decoder';
import { JsonRpcRequest, JsonRpcResponse } from './types';

const MAX_RESTART_ATTEMPTS = 3;
const CRASH_WINDOW_MS = 60_000;
const STDERR_RING_LIMIT = 30;
const READY_SIGNAL = 'Engine server ready';

export interface EngineDiagnosticsSnapshot {
  ready: boolean;
  enginePath: string;
  engineExists: boolean;
  totalRestarts: number;
  recentCrashes: number;
  lastRpcMethod: string;
  recentStderr: string[];
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  method: string;
}

export class EngineClient implements vscode.Disposable {
  private process: ChildProcess | null = null;
  private nextId = 1;
  private pendingRequests = new Map<number, PendingRequest>();
  private outputChannel: vscode.LogOutputChannel;
  private ready = false;
  private crashTimestamps: number[] = [];
  private totalRestarts = 0;
  private lastRpcMethod = '';
  private resolvedEnginePath = '';
  private stderrTail: string[] = [];
  private crashToastShownAt = 0;
  private disposed = false;
  private lineBuffer = '';
  private stdoutDecoder = new StringDecoder('utf8');
  private stderrDecoder = new StringDecoder('utf8');
  private startPromise: Promise<void> | null = null;

  private readonly onReadyEmitter = new vscode.EventEmitter<void>();
  private readonly onErrorEmitter = new vscode.EventEmitter<Error>();
  private readonly onExitEmitter = new vscode.EventEmitter<number | null>();

  readonly onReady: vscode.Event<void> = this.onReadyEmitter.event;
  readonly onError: vscode.Event<Error> = this.onErrorEmitter.event;
  readonly onExit: vscode.Event<number | null> = this.onExitEmitter.event;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.outputChannel = vscode.window.createOutputChannel('XVE Engine', { log: true });
  }

  async start(): Promise<void> {
    if (this.disposed) {
      throw new Error('EngineClient has been disposed');
    }
    if (this.process && this.ready) {
      return;
    }
    if (this.startPromise) {
      return this.startPromise;
    }

    const run = async (): Promise<void> => {
      const enginePath = this.resolveEnginePath();
      this.resolvedEnginePath = enginePath;
      if (process.platform !== 'win32' && fs.existsSync(enginePath)) {
        try {
          fs.chmodSync(enginePath, 0o755);
        } catch {
          // Ignore chmod errors on read-only mounts
        }
      }
      this.outputChannel.info(`Starting engine: ${enginePath}`);
      this.lineBuffer = '';
      this.stdoutDecoder = new StringDecoder('utf8');
      this.stderrDecoder = new StringDecoder('utf8');

      this.process = spawn(enginePath, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });

      this.setupProcessHandlers();
      await this.waitForReady();
    };

    this.startPromise = run().finally(() => {
      this.startPromise = null;
    });
    return this.startPromise;
  }

  async stop(): Promise<void> {
    this.disposed = true;
    if (!this.process) {
      return;
    }

    this.rejectAllPending('Engine shutting down');

    if (this.process.stdin) {
      this.process.stdin.end();
    }

    await new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        this.process?.kill('SIGKILL');
        resolve();
      }, 3000);

      this.process?.once('exit', () => {
        clearTimeout(timeout);
        resolve();
      });
    });

    this.process = null;
    this.ready = false;
  }

  async sendRequest(method: string, params?: unknown, timeout = 10000): Promise<unknown> {
    if (!this.process?.stdin || !this.ready) {
      throw new Error('Engine is not ready');
    }

    this.lastRpcMethod = method;
    const id = this.nextId++;
    const request: JsonRpcRequest = {
      jsonrpc: '2.0',
      method,
      params,
      id,
    };

    return new Promise<unknown>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;

      if (timeout > 0) {
        timer = setTimeout(() => {
          this.pendingRequests.delete(id);
          reject(new Error(`Request '${method}' timed out after ${timeout}ms`));
        }, timeout);
      }

      this.pendingRequests.set(id, {
        resolve: (value: unknown) => {
          if (timer) clearTimeout(timer);
          resolve(value);
        },
        reject: (err: Error) => {
          if (timer) clearTimeout(timer);
          reject(err);
        },
        method,
      });

      const json = JSON.stringify(request) + '\n';
      this.process?.stdin?.write(json, 'utf-8', (err) => {
        if (err) {
          if (timer) clearTimeout(timer);
          this.pendingRequests.delete(id);
          reject(new Error(`Failed to write to engine stdin: ${err.message}`));
        }
      });
    });
  }

  isReady(): boolean {
    return this.ready;
  }

  /** Opens the `XVE Engine` Log Output Channel. */
  showOutput(): void {
    this.outputChannel.show(true);
  }

  /** Returns a privacy-safe snapshot of engine state & recent stderr for bug reports. */
  getDiagnosticsSnapshot(): EngineDiagnosticsSnapshot {
    const enginePath = this.resolvedEnginePath || this.resolveEnginePath();
    const now = Date.now();
    this.crashTimestamps = this.crashTimestamps.filter((t) => now - t <= CRASH_WINDOW_MS);
    return {
      ready: this.ready,
      enginePath,
      engineExists: Boolean(enginePath && fs.existsSync(enginePath)),
      totalRestarts: this.totalRestarts,
      recentCrashes: this.crashTimestamps.length,
      lastRpcMethod: this.lastRpcMethod,
      recentStderr: this.stderrTail.slice(),
    };
  }

  /** Resolves immediately if ready, otherwise waits for `onReady` up to `timeoutMs`. */
  waitUntilReady(timeoutMs = 30000): Promise<void> {
    if (this.ready) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        disposable.dispose();
        reject(new Error('Engine startup timeout'));
      }, timeoutMs);
      const disposable = this.onReady(() => {
        clearTimeout(timer);
        disposable.dispose();
        resolve();
      });
    });
  }

  dispose(): void {
    void this.stop();
    this.onReadyEmitter.dispose();
    this.onErrorEmitter.dispose();
    this.onExitEmitter.dispose();
    this.outputChannel.dispose();
  }

  private resolveEnginePath(): string {
    const config = vscode.workspace.getConfiguration('xmlVisualEditor');
    const configuredPath = config.get<string>('enginePath', '');

    if (configuredPath) {
      return configuredPath;
    }

    // Default: look for engine binary relative to extension root
    // In development, the extension lives under <workspace>/vscode-extension/,
    // so the engine binary is at <workspace>/build/debug/core/Debug/xve-engine.exe
    const ext = process.platform === 'win32' ? '.exe' : '';
    const extensionUri = this.context.extensionUri;
    const workspaceUri = vscode.Uri.joinPath(extensionUri, '..');
    const devBuildUri = vscode.Uri.joinPath(
      workspaceUri,
      'build',
      'debug',
      'core',
      'Debug',
      `xve-engine${ext}`,
    );

    if (fs.existsSync(devBuildUri.fsPath)) {
      return devBuildUri.fsPath;
    }

    const unixDevBuildUri = vscode.Uri.joinPath(
      workspaceUri,
      'build',
      'debug',
      'core',
      `xve-engine${ext}`,
    );

    if (fs.existsSync(unixDevBuildUri.fsPath)) {
      return unixDevBuildUri.fsPath;
    }

    // Fallback: bundled binary next to extension
    return vscode.Uri.joinPath(extensionUri, 'bin', `xve-engine${ext}`).fsPath;
  }

  private setupProcessHandlers(): void {
    if (!this.process) {
      return;
    }

    // Handle stdout: line-delimited JSON-RPC responses (UTF-8 chunk safe)
    this.process.stdout?.on('data', (chunk: Buffer) => {
      this.handleStdoutData(this.stdoutDecoder.write(chunk));
    });

    // Handle stderr: log output and record bounded ring buffer for diagnostics
    this.process.stderr?.on('data', (chunk: Buffer) => {
      const text = this.stderrDecoder.write(chunk);
      const trimmed = text.trimEnd();
      if (trimmed) {
        this.outputChannel.trace(trimmed);
        for (const line of trimmed.split(/\r?\n/)) {
          if (!line.trim()) continue;
          this.stderrTail.push(line);
          if (this.stderrTail.length > STDERR_RING_LIMIT) {
            this.stderrTail.shift();
          }
        }
      }
    });

    this.process.on('error', (err: Error) => {
      this.outputChannel.error(`Engine process error: ${err.message}`);
      this.onErrorEmitter.fire(err);
    });

    this.process.on('exit', (code: number | null) => {
      this.outputChannel.info(`Engine exited with code ${String(code)}`);
      const hadPending = this.pendingRequests.size > 0;
      this.ready = false;
      this.process = null;
      this.lineBuffer = '';
      this.stdoutDecoder = new StringDecoder('utf8');
      this.stderrDecoder = new StringDecoder('utf8');
      this.rejectAllPending(`Engine exited with code ${String(code)}`);
      this.onExitEmitter.fire(code);

      if (!this.disposed && code !== 0) {
        void this.attemptRestart(hadPending);
      }
    });
  }

  private handleStdoutData(data: string): void {
    this.lineBuffer += data;
    const lines = this.lineBuffer.split('\n');
    // Keep the last incomplete line in the buffer
    this.lineBuffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        continue;
      }
      this.handleResponseLine(trimmed);
    }
  }

  private handleResponseLine(line: string): void {
    let response: JsonRpcResponse;
    try {
      response = JSON.parse(line) as JsonRpcResponse;
    } catch {
      this.outputChannel.warn(`Failed to parse engine response: ${line}`);
      return;
    }

    if (response.id == null) {
      // Notification (no id) — log and ignore for now
      this.outputChannel.debug(`Engine notification: ${line}`);
      return;
    }

    const pending = this.pendingRequests.get(response.id);
    if (!pending) {
      this.outputChannel.debug(`No pending request for id ${String(response.id)}`);
      return;
    }

    this.pendingRequests.delete(response.id);

    if (response.error) {
      pending.reject(new Error(`Engine error [${response.error.code}]: ${response.error.message}`));
    } else {
      pending.resolve(response.result);
    }
  }

  private waitForReady(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const proc = this.process;
      const cleanup = (): void => {
        clearTimeout(timeout);
        proc?.stderr?.removeListener('data', onStderr);
        proc?.removeListener('exit', onEarlyExit);
      };

      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error('Engine failed to become ready within 10 seconds'));
      }, 10000);

      const onEarlyExit = (code: number | null): void => {
        cleanup();
        reject(new Error(`Engine exited before becoming ready (code ${String(code)})`));
      };

      const onStderr = (chunk: Buffer): void => {
        const text = chunk.toString('utf-8');
        if (text.includes(READY_SIGNAL)) {
          cleanup();
          this.ready = true;
          this.onReadyEmitter.fire();
          resolve();
        }
      };

      proc?.once('exit', onEarlyExit);

      this.process?.stderr?.on('data', onStderr);

      this.process?.once('exit', (code) => {
        clearTimeout(timeout);
        reject(new Error(`Engine exited during startup with code ${String(code)}`));
      });
    });
  }

  private async attemptRestart(hadPendingRequests: boolean): Promise<void> {
    const now = Date.now();
    this.crashTimestamps = this.crashTimestamps.filter((t) => now - t <= CRASH_WINDOW_MS);
    if (this.crashTimestamps.length >= MAX_RESTART_ATTEMPTS) {
      this.outputChannel.error(
        `Engine crashed ${MAX_RESTART_ATTEMPTS} times within 60s, pausing automatic restarts`,
      );
      this.onErrorEmitter.fire(new Error('Engine exceeded maximum restart attempts'));
      this.notifyCrash('XML Visual Editor engine stopped after repeated crashes.');
      return;
    }

    this.crashTimestamps.push(now);
    this.totalRestarts++;
    this.outputChannel.info(
      `Restarting engine (attempt ${this.crashTimestamps.length}/${MAX_RESTART_ATTEMPTS} within 60s)...`,
    );

    try {
      await this.start();
      if (hadPendingRequests) {
        this.notifyCrash('XML Visual Editor engine restarted after an unexpected exit.');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.outputChannel.error(`Restart failed: ${message}`);
      this.notifyCrash(`XML Visual Editor engine restart failed: ${message}`);
    }
  }

  private notifyCrash(message: string): void {
    const now = Date.now();
    if (now - this.crashToastShownAt < 15_000) return;
    this.crashToastShownAt = now;
    void vscode.window
      .showWarningMessage(message, 'Copy Diagnostics', 'Show Engine Output')
      .then((choice) => {
        if (choice === 'Copy Diagnostics') {
          void vscode.commands.executeCommand('xmlVisualEditor.copyDiagnosticsInfo');
        } else if (choice === 'Show Engine Output') {
          this.showOutput();
        }
      });
  }

  private rejectAllPending(reason: string): void {
    for (const [id, pending] of this.pendingRequests) {
      pending.reject(new Error(reason));
      this.pendingRequests.delete(id);
    }
  }
}
