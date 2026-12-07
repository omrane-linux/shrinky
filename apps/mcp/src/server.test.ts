import { describe, expect, it } from 'vitest';
import { ShrinkToApiApp } from '@shrinkto/api';
import { MB, RATE_LIMITS } from '@shrinkto/tools';
import { createSampleJpegBytes } from '@shrinkto/worker';
import { ShrinkToMcpServer, buildMcpToolDefinitions } from './index';

describe('@shrinkto/mcp streamable HTTP server', () => {
  it('generates MCP tools from registry plus get_upload_url and get_usage', async () => {
    const defs = buildMcpToolDefinitions();
    const names = defs.map((d) => d.name);
    expect(names).toContain('compress_image');
    expect(names).toContain('compress_pdf');
    expect(names).toContain('compress_docx');
    expect(names).toContain('get_upload_url');
    expect(names).toContain('get_usage');

    const mcp = new ShrinkToMcpServer(new ShrinkToApiApp());
    const listRes = await mcp.handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect((listRes.result as { tools: unknown[] }).tools.length).toBe(defs.length);
  });

  it('runs compress_image under 2 MB base64, rejects >=2 MB base64, and returns get_usage limits', async () => {
    const mcp = new ShrinkToMcpServer(new ShrinkToApiApp());
    const jpg = await createSampleJpegBytes(48, 48);

    const callRes = await mcp.handleJsonRpc({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'compress_image',
        arguments: {
          file_base64: Buffer.from(jpg).toString('base64'),
          target_kb: 20,
        },
      },
    });
    const structured = (callRes.result as { structuredContent: Record<string, unknown> })
      .structuredContent;
    expect(structured.target_met).toBe(true);
    expect(typeof structured.download_url).toBe('string');
    expect(Number(structured.final_kb)).toBeLessThanOrEqual(20);

    // >= 2 MB base64 rejected cleanly
    const tooBigBase64 = Buffer.alloc(2 * MB + 64, 0x41).toString('base64');
    const bigRes = await mcp.handleJsonRpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'compress_image',
        arguments: { file_base64: tooBigBase64 },
      },
    });
    expect((bigRes.result as { isError: boolean }).isError).toBe(true);

    // get_usage returns plan and limits from config
    const usageRes = await mcp.handleJsonRpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'get_usage', arguments: {} },
    });
    const usageData = (usageRes.result as { structuredContent: Record<string, unknown> })
      .structuredContent;
    expect(usageData.plan).toBe('free');
    expect(usageData.dailyJobsLimit).toBe(RATE_LIMITS.free.jobsPerDay);
  });
});
