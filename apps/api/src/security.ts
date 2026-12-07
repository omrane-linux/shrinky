import { createHash, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { makeApiError } from '@shrinkto/tools';
import type { ApiErrorShape } from '@shrinkto/types';

export interface MagicDetectResult {
  ok: boolean;
  mimeType?: string;
  error?: ApiErrorShape;
}

function startsWithBytes(buf: Uint8Array, prefix: number[]): boolean {
  if (buf.byteLength < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (buf[i] !== prefix[i]) return false;
  }
  return true;
}

/**
 * Validates file type by magic bytes, not file extension.
 * Rejects executables and generic archives while allowing valid DOCX OOXML containers.
 */
export function validateMagicBytes(
  bytes: Uint8Array,
  declaredName?: string,
): MagicDetectResult {
  if (bytes.byteLength < 4) {
    return {
      ok: false,
      error: makeApiError('UNSUPPORTED_TYPE', 'File is empty or truncated.'),
    };
  }

  // Reject executables: PE/MZ, ELF, Mach-O, shebang scripts
  if (
    startsWithBytes(bytes, [0x4d, 0x5a]) || // MZ (.exe / .dll)
    startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46]) || // ELF
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(bytes, [0xcf, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(bytes, [0x23, 0x21]) // #! script
  ) {
    return {
      ok: false,
      error: makeApiError('UNSUPPORTED_TYPE', 'Executable files are not supported.'),
    };
  }

  // Reject generic compressed archives (RAR, 7z, GZIP, BZIP2)
  if (
    startsWithBytes(bytes, [0x52, 0x61, 0x72, 0x21]) || // RAR
    startsWithBytes(bytes, [0x37, 0x7a, 0xbc, 0xaf]) || // 7z
    startsWithBytes(bytes, [0x1f, 0x8b]) || // gzip
    startsWithBytes(bytes, [0x42, 0x5a, 0x68]) // bzip2
  ) {
    return {
      ok: false,
      error: makeApiError('UNSUPPORTED_TYPE', 'Archive files are not supported. Upload individual PDF, image, or DOCX files.'),
    };
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { ok: true, mimeType: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { ok: true, mimeType: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.byteLength >= 12 &&
    startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ok: true, mimeType: 'image/webp' };
  }

  // PDF: %PDF-
  if (startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { ok: true, mimeType: 'application/pdf' };
  }

  // ZIP container: only allow OOXML (.docx / .pptx / .xlsx) — reject plain .zip archives
  if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    const asciiScan = Buffer.from(bytes.subarray(0, Math.min(bytes.byteLength, 65_536))).toString('latin1');
    const lowerName = (declaredName ?? '').toLowerCase();
    if (asciiScan.includes('word/') || lowerName.endsWith('.docx')) {
      return {
        ok: true,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
    }
    if (asciiScan.includes('ppt/') || lowerName.endsWith('.pptx')) {
      return {
        ok: true,
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      };
    }
    if (asciiScan.includes('xl/') || lowerName.endsWith('.xlsx')) {
      return {
        ok: true,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      };
    }
    return {
      ok: false,
      error: makeApiError('UNSUPPORTED_TYPE', 'ZIP archives are not supported. Upload a valid .docx, PDF, or image file.'),
    };
  }

  return {
    ok: false,
    error: makeApiError('UNSUPPORTED_TYPE', 'Unsupported file format. Upload PDF, JPG, PNG, WebP, or DOCX.'),
  };
}

export function isPrivateIpAddress(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^::ffff:/, '');
  const version = isIP(normalized);
  if (version === 4) {
    const parts = normalized.split('.').map(Number);
    const [a = 0, b = 0] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  if (version === 6) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80')) return true;
    return false;
  }
  return false;
}

export async function assertSafeRemoteUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid file_url.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https URLs are allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or internal hostnames are blocked.');
  }

  if (isIP(host)) {
    if (isPrivateIpAddress(host)) {
      throw new Error('Private IP ranges are blocked.');
    }
    return parsed;
  }

  const resolved = await lookup(host, { all: true });
  if (resolved.length === 0) {
    throw new Error('Hostname could not be resolved.');
  }
  for (const addr of resolved) {
    if (isPrivateIpAddress(addr.address)) {
      throw new Error('Target URL resolves to a blocked private IP address.');
    }
  }
  return parsed;
}

/**
 * Fetches a remote URL with SSRF protection, max 3 redirects, HEAD Content-Length check,
 * and a streaming byte counter that aborts immediately above `maxBytes`.
 */
export async function fetchSafeFileUrl(
  rawUrl: string,
  maxBytes: number,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  let currentUrl = rawUrl;
  for (let hops = 0; hops <= 3; hops += 1) {
    const safeUrl = await assertSafeRemoteUrl(currentUrl);
    try {
      const headRes = await fetch(safeUrl, { method: 'HEAD', redirect: 'manual' });
      if (headRes.status >= 300 && headRes.status < 400) {
        const loc = headRes.headers.get('location');
        if (!loc) throw new Error('Redirect missing location header.');
        currentUrl = new URL(loc, safeUrl).toString();
        continue;
      }
      const cl = Number(headRes.headers.get('content-length') ?? '0');
      if (Number.isFinite(cl) && cl > maxBytes) {
        throw new Error(`Remote file exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('limit')) throw err;
      // Some hosts disallow HEAD; continue to GET with streaming byte guard
    }

    const res = await fetch(safeUrl, { method: 'GET', redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Redirect missing location header.');
      if (hops === 3) throw new Error('Too many redirects (max 3).');
      currentUrl = new URL(loc, safeUrl).toString();
      continue;
    }

    if (!res.ok) {
      throw new Error(`Remote host returned HTTP ${res.status}.`);
    }

    const reader = res.body?.getReader();
    if (!reader) {
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength > maxBytes) {
        throw new Error(`Remote file exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
      }
      return { bytes: buf, contentType: res.headers.get('content-type') ?? '' };
    }

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error(`Remote file exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
        }
        chunks.push(value);
      }
    }

    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return { bytes: out, contentType: res.headers.get('content-type') ?? '' };
  }
  throw new Error('Too many redirects (max 3).');
}

export function hashApiKey(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

export function generateApiKeySecret(): { secret: string; prefix: string; hash: string } {
  const token = randomBytes(20).toString('hex');
  const secret = `sk_shrink_${token}`;
  return {
    secret,
    prefix: secret.slice(0, 14),
    hash: hashApiKey(secret),
  };
}
