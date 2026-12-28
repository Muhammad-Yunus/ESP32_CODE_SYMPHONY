import fs from 'fs';
import path from 'path';
import { execFileSync, spawn, type ChildProcess } from 'child_process';
import { DEFAULT_WORKSPACE_ROOT, db, normalizePortableWorkspacePath, uid } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { isValidChipTarget } from '../chipProfiles/index.ts';
import { logger } from './logger.ts';
import type { CompilerDiagnostic, IdfEnvStatus, WsServerMessage } from '../../shared/types.ts';

const SERIAL_PORT_REGEX = /^(\/dev\/[a-zA-Z0-9._-]+|COM[0-9]{1,3})$/;
const GCC_ERROR_REGEX = /^([^:\n]+):(\d+):(\d+):\s*(error|warning|note):\s*(.+)$/;

let activeChild: ChildProcess | null = null;

function isInsideWorkspaceRoot(candidate: string, root: string): boolean {
  const normCandidate = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
  const normRoot = process.platform === 'win32' ? root.toLowerCase() : root;
  const baseWithSep = normRoot.endsWith(path.sep) ? normRoot : normRoot + path.sep;
  return normCandidate === normRoot || normCandidate.startsWith(baseWithSep);
}

export function resolveSafeWorkspacePath(requestedPath: string): string {
  const normalized = normalizePortableWorkspacePath(requestedPath);
  const resolved = path.resolve(normalized);

  if (!isInsideWorkspaceRoot(resolved, DEFAULT_WORKSPACE_ROOT)) {
    throw new Error(`Workspace path must remain inside ${DEFAULT_WORKSPACE_ROOT}`);
  }
  return resolved;
}

export function detectSerialPorts(): { ports: string[]; warning?: string } {
  const ports: string[] = [];
  if (process.platform === 'linux' || process.platform === 'darwin') {
    try {
      const entries = fs.readdirSync('/dev');
      for (const name of entries) {
        if (/^(ttyUSB\d+|ttyACM\d+|cu\.usbserial|cu\.usbmodem)/.test(name)) {
          ports.push(`/dev/${name}`);
        }
      }
    } catch (err) {
      const msg = `Unable to scan /dev for serial ports: ${(err as Error).message}`;
      logger.warn('idfRunner', msg);
      return { ports, warning: msg };
    }
  }
  return { ports };
}

export function detectIdfEnvironment(preferredIdfPath?: string | null): IdfEnvStatus {
  const envPath = process.env.IDF_PATH?.trim() || null;
  const projPath = preferredIdfPath?.trim() || null;
  const warnings: string[] = [];

  let candidatePath: string | null = null;
  let idfPathSource: 'env' | 'project' | 'none' = 'none';
  if (projPath && fs.existsSync(projPath)) {
    candidatePath = projPath;
    idfPathSource = 'project';
  } else if (envPath) {
    candidatePath = envPath;
    idfPathSource = 'env';
    if (projPath) {
      warnings.push(`Project idfPath "${projPath}" does not exist on host; falling back to $IDF_PATH.`);
    }
  } else if (projPath) {
    candidatePath = projPath;
    idfPathSource = 'project';
  }

  let idfVersion: string | null = null;
  let cmakeVersion: string | null = null;
  let detected = false;
  let reason: string | undefined;

  if (candidatePath && fs.existsSync(candidatePath)) {
    const exportScript =
      process.platform === 'win32'
        ? path.join(candidatePath, 'export.bat')
        : path.join(candidatePath, 'export.sh');
    if (fs.existsSync(exportScript)) {
      detected = true;
      const versionTxt = path.join(candidatePath, 'tools', 'cmake', 'version.cmake');
      if (fs.existsSync(versionTxt)) {
        try {
          const content = fs.readFileSync(versionTxt, 'utf-8');
          const maj = content.match(/IDF_VERSION_MAJOR\s+(\d+)/)?.[1];
          const min = content.match(/IDF_VERSION_MINOR\s+(\d+)/)?.[1];
          const pat = content.match(/IDF_VERSION_PATCH\s+(\d+)/)?.[1];
          if (maj && min) idfVersion = `v${maj}.${min}.${pat || '0'}`;
        } catch (err) {
          const msg = `Failed to read ESP-IDF version file (${versionTxt}): ${(err as Error).message}`;
          warnings.push(msg);
          logger.warn('idfRunner', msg);
        }
      } else {
        warnings.push(`version.cmake not found inside ${candidatePath}; ESP-IDF version could not be read.`);
      }
    } else {
      reason = `ESP-IDF path (${candidatePath}) does not contain ${path.basename(exportScript)}.`;
    }
  } else {
    reason =
      'IDF_PATH is not set and no valid project ESP-IDF path exists on this host. Code generation & workspace sync work offline; run on a machine with ESP-IDF installed to build & flash.';
  }

  try {
    const out = execFileSync('cmake', ['--version'], { encoding: 'utf-8', timeout: 2000, stdio: ['ignore', 'pipe', 'pipe'] });
    const match = out.match(/cmake version\s+([\d.]+)/i);
    if (match) cmakeVersion = match[1];
  } catch (err) {
    cmakeVersion = null;
    if (detected) {
      const msg = `cmake not found on PATH: ${(err as Error).message}`;
      warnings.push(msg);
      logger.warn('idfRunner', msg);
    }
  }

  const serial = detectSerialPorts();
  if (serial.warning) warnings.push(serial.warning);

  return {
    detected,
    idfPath: candidatePath,
    idfPathSource,
    idfVersion,
    cmakeVersion,
    platform: process.platform,
    serialPorts: serial.ports,
    workspaceRoot: DEFAULT_WORKSPACE_ROOT,
    reason,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

export function parseGccDiagnostic(line: string): CompilerDiagnostic | null {
  const m = line.trim().match(GCC_ERROR_REGEX);
  if (!m) return null;
  return {
    file: m[1],
    line: Number(m[2]),
    col: Number(m[3]),
    severity: m[4] as 'error' | 'warning' | 'note',
    message: m[5],
  };
}

export function stopActiveProcess(broadcast: (msg: WsServerMessage) => void): boolean {
  if (activeChild && !activeChild.killed) {
    logger.info('idfRunner', 'Terminating active idf.py process', { pid: activeChild.pid });
    activeChild.kill('SIGTERM');
    activeChild = null;
    broadcast({
      type: 'log',
      stream: 'system',
      text: '[Process terminated by user]',
      timestamp: new Date().toISOString(),
    });
    broadcast({
      type: 'status',
      status: 'idle',
      timestamp: new Date().toISOString(),
    });
    return true;
  }
  return false;
}

export function runIdfCommand(options: {
  projectId: string;
  workspacePath: string;
  preferredIdfPath?: string | null;
  action: 'set-target' | 'build' | 'flash' | 'monitor';
  chipTarget: string;
  port?: string;
  broadcast: (msg: WsServerMessage) => void;
}) {
  const { projectId, action, chipTarget, port, preferredIdfPath, broadcast } = options;
  const startTime = Date.now();
  const safeDir = resolveSafeWorkspacePath(options.workspacePath);

  if (!isValidChipTarget(chipTarget)) {
    throw new Error(`Invalid chip target: ${chipTarget}`);
  }

  const args: string[] = [];
  if (action === 'set-target') {
    args.push('set-target', chipTarget);
  } else if (action === 'build') {
    args.push('build');
  } else if (action === 'flash') {
    if (!port || !SERIAL_PORT_REGEX.test(port)) {
      throw new Error('Select a valid serial port (e.g. /dev/ttyACM0, /dev/ttyUSB0, or COM4) before flashing.');
    }
    args.push('-p', port, 'flash');
  } else if (action === 'monitor') {
    if (!port || !SERIAL_PORT_REGEX.test(port)) {
      throw new Error('Select a valid serial port before opening serial monitor.');
    }
    args.push('-p', port, 'monitor');
  }

  const commandLabel = `idf.py ${args.join(' ')}`;
  const env = detectIdfEnvironment(preferredIdfPath);

  if (!env.detected || !env.idfPath) {
    const msg =
      `[IDF UNAVAILABLE] ${env.reason || 'ESP-IDF toolchain not detected on host.'}\n` +
      `All generated files are ready in: ${safeDir}\n` +
      `To run locally on your machine:\n` +
      `  cd "${safeDir}" && idf.py ${args.join(' ')}`;

    logger.warn('idfRunner', 'idf.py unavailable on host', { projectId, commandLabel, reason: env.reason });

    broadcast({
      type: 'log',
      command: commandLabel,
      stream: 'system',
      text: msg,
      timestamp: new Date().toISOString(),
    });
    broadcast({
      type: 'status',
      command: commandLabel,
      status: 'unavailable',
      projectId,
      timestamp: new Date().toISOString(),
    });

    db.insert(schema.buildLogs)
      .values({
        id: uid(),
        projectId,
        command: commandLabel,
        status: 'unavailable',
        durationMs: Date.now() - startTime,
        errorCount: 0,
        outputSnippet: msg,
        createdAt: new Date().toISOString(),
      })
      .run();
    return { started: false, reason: env.reason };
  }

  if (activeChild && !activeChild.killed) {
    logger.warn('idfRunner', 'Replacing existing running idf.py process', { pid: activeChild.pid });
    activeChild.kill('SIGTERM');
    activeChild = null;
  }

  fs.mkdirSync(safeDir, { recursive: true });
  logger.info('idfRunner', 'Spawning idf.py command', {
    projectId,
    commandLabel,
    safeDir,
    idfPath: env.idfPath,
    platform: process.platform,
  });

  broadcast({
    type: 'status',
    command: commandLabel,
    status: 'running',
    projectId,
    timestamp: new Date().toISOString(),
  });
  broadcast({
    type: 'log',
    command: commandLabel,
    stream: 'system',
    text: `$ ${commandLabel} (cwd: ${safeDir})`,
    timestamp: new Date().toISOString(),
  });

  // Safe invocation wrapping export.sh (POSIX) or export.bat (Windows) without interpolating user strings
  const child =
    process.platform === 'win32'
      ? spawn(
          'cmd.exe',
          ['/d', '/s', '/c', `call "${path.join(env.idfPath, 'export.bat')}" >nul 2>&1 && idf.py ${args.join(' ')}`],
          { cwd: safeDir, shell: false }
        )
      : spawn(
          '/usr/bin/env',
          [
            'bash',
            '-c',
            'source "$1" >/dev/null 2>&1 && shift && exec idf.py "$@"',
            'esp32-code-symphony',
            path.join(env.idfPath, 'export.sh'),
            ...args,
          ],
          { cwd: safeDir, shell: false }
        );

  activeChild = child;
  let errorCount = 0;
  let snippet = '';

  const handleChunk = (stream: 'stdout' | 'stderr', buf: Buffer) => {
    const text = buf.toString('utf-8');
    snippet = (snippet + text).slice(-4000);
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      broadcast({
        type: 'log',
        command: commandLabel,
        stream,
        text: line,
        timestamp: new Date().toISOString(),
      });
      const diag = parseGccDiagnostic(line);
      if (diag) {
        if (diag.severity === 'error') errorCount++;
        broadcast({
          type: 'diagnostic',
          diagnostic: diag,
          timestamp: new Date().toISOString(),
        });
      }
      const pctMatch = line.match(/\((\d+)\s*%\)/);
      if (pctMatch) {
        broadcast({
          type: 'progress',
          progress: Math.min(100, Number(pctMatch[1])),
          timestamp: new Date().toISOString(),
        });
      }
    }
  };

  child.stdout?.on('data', (b: Buffer) => handleChunk('stdout', b));
  child.stderr?.on('data', (b: Buffer) => handleChunk('stderr', b));

  child.on('close', (code) => {
    activeChild = null;
    const status = code === 0 ? 'success' : 'error';
    const durationMs = Date.now() - startTime;
    logger.info('idfRunner', 'idf.py exited', { projectId, commandLabel, code, durationMs, errorCount });
    broadcast({
      type: 'log',
      command: commandLabel,
      stream: 'system',
      text:
        code === 0
          ? `[SUCCESS] ${commandLabel} finished in ${(durationMs / 1000).toFixed(1)}s`
          : `[FAILED] ${commandLabel} exited with code ${code} (${errorCount} error(s))`,
      timestamp: new Date().toISOString(),
    });
    broadcast({
      type: 'status',
      command: commandLabel,
      status,
      projectId,
      timestamp: new Date().toISOString(),
    });
    db.insert(schema.buildLogs)
      .values({
        id: uid(),
        projectId,
        command: commandLabel,
        status,
        durationMs,
        errorCount,
        outputSnippet: snippet,
        createdAt: new Date().toISOString(),
      })
      .run();
  });

  child.on('error', (err) => {
    activeChild = null;
    const durationMs = Date.now() - startTime;
    logger.error('idfRunner', 'idf.py spawn error', { projectId, commandLabel, error: err.message });
    broadcast({
      type: 'log',
      command: commandLabel,
      stream: 'stderr',
      text: `[SPAWN ERROR] ${err.message}`,
      timestamp: new Date().toISOString(),
    });
    broadcast({
      type: 'status',
      command: commandLabel,
      status: 'error',
      projectId,
      timestamp: new Date().toISOString(),
    });
    db.insert(schema.buildLogs)
      .values({
        id: uid(),
        projectId,
        command: commandLabel,
        status: 'error',
        durationMs,
        errorCount: 1,
        outputSnippet: err.message,
        createdAt: new Date().toISOString(),
      })
      .run();
  });

  return { started: true };
}
