import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { ShrinkToApiApp } from '@shrinkto/api';
import { MB, getAllTools } from '@shrinkto/tools';

export const MAX_MCP_BASE64_BYTES = 2 * MB;

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export function buildMcpToolDefinitions(): McpToolDefinition[] {
  const registryTools: McpToolDefinition[] = getAllTools().map((tool) => {
    const mcpName = tool.id.replace(/-/g, '_');
    const properties: Record<string, unknown> = {
      file_url: {
        type: 'string',
        description: `Public HTTPS URL of input ${tool.acceptLabel} file (preferred).`,
      },
      file_base64: {
        type: 'string',
        description: 'Optional base64 file content (strictly under 2 MB).',
      },
    };

    if (tool.category === 'compress') {
      properties.target_kb = {
        type: 'number',
        description: 'Exact target ceiling in KB (e.g. 50, 100, 200).',
      };
    }
    if (tool.id === 'compress-image' || tool.id === 'convert-image' || tool.id === 'resize-image') {
      properties.format = {
        type: 'string',
        enum: ['jpeg', 'webp', 'png', 'auto'],
        description: 'Optional output image format.',
      };
    }
    if (tool.id === 'resize-image') {
      properties.width = { type: 'number', description: 'Target width in pixels.' };
      properties.height = { type: 'number', description: 'Target height in pixels.' };
    }

    return {
      name: mcpName,
      description: `${tool.name}: ${tool.benefit}`,
      inputSchema: {
        type: 'object',
        properties,
      },
    };
  });

  const utilityTools: McpToolDefinition[] = [
    {
      name: 'get_upload_url',
      description: 'Get a signed upload URL for a local file before calling a tool.',
      inputSchema: {
        type: 'object',
        properties: {
          filename: { type: 'string', description: 'Original filename with extension.' },
          size_bytes: { type: 'number', description: 'Exact byte size of the file.' },
          tool: { type: 'string', description: 'Target tool id (default compress-image).' },
        },
        required: ['filename', 'size_bytes'],
      },
    },
    {
      name: 'get_usage',
      description: 'Return current plan, daily jobs used, data processed, and per-tool file limits.',
      inputSchema: {
        type: 'object',
        properties: {},
      },
    },
  ];

  return [...registryTools, ...utilityTools];
}

export class ShrinkToMcpServer {
  private readonly api: ShrinkToApiApp;

  constructor(api: ShrinkToApiApp = new ShrinkToApiApp()) {
    this.api = api;
  }

  public async handleJsonRpc(
    rpc: JsonRpcRequest,
    headers: Record<string, string | undefined> = {},
  ): Promise<JsonRpcResponse> {
    const id = rpc.id ?? null;

    if (rpc.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          serverInfo: { name: 'shrinkto-mcp', version: '0.1.0' },
          capabilities: { tools: {} },
        },
      };
    }

    if (rpc.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: buildMcpToolDefinitions() },
      };
    }

    if (rpc.method === 'tools/call') {
      const name = String(rpc.params?.name ?? '');
      const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;

      if (name === 'get_usage') {
        const res = await this.api.handleRequest({
          method: 'GET',
          url: '/v1/usage',
          headers,
        });
        const payload = JSON.parse(String(res.body));
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(payload) }],
            structuredContent: payload,
            isError: res.status >= 400,
          },
        };
      }

      if (name === 'get_upload_url') {
        const res = await this.api.handleRequest({
          method: 'POST',
          url: '/v1/uploads',
          headers,
          bodyBytes: Buffer.from(
            JSON.stringify({
              tool: typeof args.tool === 'string' ? args.tool : 'compress-image',
              sizeBytes: Number(args.size_bytes ?? 0),
              mimeType: 'application/octet-stream',
            }),
          ),
        });
        const payload = JSON.parse(String(res.body));
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(payload) }],
            structuredContent: payload,
            isError: res.status >= 400,
          },
        };
      }

      const toolId = name.replace(/_/g, '-');
      const fileUrl = typeof args.file_url === 'string' ? args.file_url : undefined;
      const fileBase64 = typeof args.file_base64 === 'string' ? args.file_base64 : undefined;

      if (!fileUrl && !fileBase64) {
        const errPayload = {
          error: {
            code: 'INVALID_INPUT',
            message: 'Provide file_url (preferred) or file_base64 under 2 MB. Call get_upload_url for larger local files.',
          },
        };
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(errPayload) }],
            structuredContent: errPayload,
            isError: true,
          },
        };
      }

      if (fileBase64) {
        const decodedBytes = Buffer.from(fileBase64, 'base64').byteLength;
        if (decodedBytes >= MAX_MCP_BASE64_BYTES) {
          const errPayload = {
            error: {
              code: 'FILE_TOO_LARGE',
              message: 'Base64 input must be under 2 MB. Call get_upload_url and pass file_url instead.',
            },
          };
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(errPayload) }],
              structuredContent: errPayload,
              isError: true,
            },
          };
        }
      }

      const options: Record<string, unknown> = {};
      if (typeof args.target_kb === 'number') options.targetKB = args.target_kb;
      if (typeof args.format === 'string') options.format = args.format;
      if (typeof args.width === 'number') options.width = args.width;
      if (typeof args.height === 'number') options.height = args.height;

      const res = await this.api.handleRequest({
        method: 'POST',
        url: '/v1/jobs?wait=true',
        headers,
        bodyBytes: Buffer.from(
          JSON.stringify({
            tool: toolId,
            fileUrl,
            inlineBase64: fileBase64,
            options,
          }),
        ),
      });

      const raw = JSON.parse(String(res.body)) as Record<string, unknown>;
      if (res.status >= 400) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(raw) }],
            structuredContent: raw,
            isError: true,
          },
        };
      }

      const mcpOutput = {
        download_url: raw.downloadUrl,
        original_kb: raw.originalKB,
        final_kb: raw.finalKB,
        target_met: raw.targetMet,
        notes: raw.notes ?? [],
      };
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(mcpOutput) }],
          structuredContent: mcpOutput,
        },
      };
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${rpc.method}` },
    };
  }
}

export function createMcpHttpServer(mcp: ShrinkToMcpServer = new ShrinkToMcpServer()): Server {
  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/mcp') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Use /mcp for streamable HTTP MCP requests.' }));
      return;
    }

    if (req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ name: 'shrinkto-mcp', transport: 'streamable-http', tools: buildMcpToolDefinitions().length }));
      return;
    }

    if (req.method !== 'POST') {
      res.writeHead(405);
      res.end();
      return;
    }

    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    const bodyText = Buffer.concat(chunks).toString('utf8');
    const headers: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      headers[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : v;
    }

    try {
      const rpc = JSON.parse(bodyText) as JsonRpcRequest;
      const out = await mcp.handleJsonRpc(rpc, headers);
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(out));
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }));
    }
  });
}
