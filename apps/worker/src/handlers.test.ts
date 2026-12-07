import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  cleanupOrphanTempDirs,
  compressImageWithSharp,
  runWithJobTempDir,
} from './index';

describe('@shrinkto/worker handlers and sandbox cleanup', () => {
  it('compresses a real image with sharp under targetKB', async () => {
    const noisy = Buffer.alloc(120 * 120 * 3);
    for (let i = 0; i < noisy.length; i += 1) {
      noisy[i] = (i * 37) % 256;
    }
    const inputJpg = await sharp(noisy, {
      raw: { width: 120, height: 120, channels: 3 },
    })
      .jpeg({ quality: 98 })
      .toBuffer();

    const res = await compressImageWithSharp(new Uint8Array(inputJpg), {
      targetKB: 5,
      format: 'jpeg',
    });

    expect(res.finalKB).toBeLessThanOrEqual(5);
    expect(res.targetMet).toBe(true);
    expect(res.mimeType).toBe('image/jpeg');
  });

  it('cleans up per-job temp dir on both success and failure', async () => {
    let createdSuccessDir = '';
    await runWithJobTempDir(async (dir) => {
      createdSuccessDir = dir;
      await writeFile(join(dir, 'temp.bin'), Buffer.from('abc'));
      expect(existsSync(dir)).toBe(true);
    });
    expect(existsSync(createdSuccessDir)).toBe(false);

    let createdFailDir = '';
    await expect(
      runWithJobTempDir(async (dir) => {
        createdFailDir = dir;
        await writeFile(join(dir, 'temp.bin'), Buffer.from('abc'));
        throw new Error('simulated worker failure');
      }),
    ).rejects.toThrow('simulated worker failure');
    expect(existsSync(createdFailDir)).toBe(false);
  });

  it('removes orphan temp dirs on startup cleanup', async () => {
    const sandboxRoot = await mkdtemp(join(tmpdir(), 'shrinkto-test-root-'));
    try {
      const orphan = await mkdtemp(join(sandboxRoot, 'shrinkto-job-'));
      expect(existsSync(orphan)).toBe(true);
      const removed = await cleanupOrphanTempDirs(sandboxRoot);
      expect(removed).toBe(1);
      expect(existsSync(orphan)).toBe(false);
    } finally {
      await rm(sandboxRoot, { recursive: true, force: true });
    }
  });
});
