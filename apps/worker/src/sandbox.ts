import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const JOB_DIR_PREFIX = 'shrinkto-job-';

export async function createJobTempDir(baseDir: string = tmpdir()): Promise<string> {
  return mkdtemp(join(baseDir, JOB_DIR_PREFIX));
}

export async function removeJobTempDir(dirPath: string): Promise<void> {
  await rm(dirPath, { recursive: true, force: true });
}

/**
 * Startup cleanup removes any leftover per-job temp directories from prior crashes.
 */
export async function cleanupOrphanTempDirs(baseDir: string = tmpdir()): Promise<number> {
  let removed = 0;
  try {
    const entries = await readdir(baseDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name.startsWith(JOB_DIR_PREFIX)) {
        await rm(join(baseDir, entry.name), { recursive: true, force: true });
        removed += 1;
      }
    }
  } catch {
    return removed;
  }
  return removed;
}

export async function runWithJobTempDir<T>(
  fn: (workDir: string) => Promise<T>,
  baseDir?: string,
): Promise<T> {
  const workDir = await createJobTempDir(baseDir);
  try {
    return await fn(workDir);
  } finally {
    await removeJobTempDir(workDir);
  }
}

export interface SandboxedCliOptions {
  command: string;
  args: string[];
  cwd: string;
  timeoutMs: number;
}

export async function runSandboxedCommand(opts: SandboxedCliOptions): Promise<{
  code: number;
  stdout: string;
  stderr: string;
}> {
  return new Promise((resolve, reject) => {
    const child = spawn(opts.command, opts.args, {
      cwd: opts.cwd,
      env: {
        PATH: process.env.PATH ?? '',
        HOME: opts.cwd,
        TMPDIR: opts.cwd,
        TEMP: opts.cwd,
        TMP: opts.cwd,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Worker command timed out after ${opts.timeoutMs}ms`));
    }, opts.timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}
