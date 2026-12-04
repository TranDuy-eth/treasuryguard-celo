import { NextResponse } from 'next/server';
import {
  handleMcpRequest,
  MCP_SERVER_INFO,
  MCP_TOOLS,
  type JsonRpcRequest,
} from '@/lib/mcp-server';

export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Mcp-Session-Id, X-Self-Agent-Address, X-Self-Agent-Signature, X-Self-Agent-Timestamp',
  'Cache-Control': 'no-store',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      ...MCP_SERVER_INFO,
      transport: 'streamable-http',
      tools: MCP_TOOLS,
    },
    { headers: CORS_HEADERS },
  );
}

export async function POST(request: Request) {
  let payload: JsonRpcRequest;
  try {
    payload = (await request.json()) as JsonRpcRequest;
  } catch {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const rpcResponse = await handleMcpRequest(payload);
  return NextResponse.json(rpcResponse, { headers: CORS_HEADERS });
}
