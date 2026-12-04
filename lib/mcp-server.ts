import { type Hex } from 'viem';
import { CONTRACTS, LOOPS_ATTRIBUTION_CODE } from './constants';
import { TreasuryGuardClient } from '../sdk/index';

export const MCP_SERVER_INFO = {
  name: 'treasuryguard-celo-mcp',
  version: '3.0.0',
  protocolVersion: '2025-03-26',
  chainId: 42220,
} as const;

export const MCP_TOOLS = [
  {
    name: 'get_corridor_quote',
    description:
      'Quote live Textile FX v2 local-stablecoin conversion on Celo Mainnet (IDRX, cNGN, wBRL, wARS, wMXN, wCOP) with 2 bps taker fee.',
    inputSchema: {
      type: 'object',
      properties: {
        corridor: { type: 'string', description: 'Corridor symbol such as IDRX, cNGN, wBRL, wARS, wMXN, wCOP' },
        amountUsdt: { type: 'number', description: 'Amount in USDT (>= 1.00 for mainnet RFQ preview)' },
      },
      required: ['corridor'],
    },
  },
  {
    name: 'evaluate_spend_policy',
    description:
      'Validate an autonomous payout or swap against Altana KeyStore allowlists, daily USD₮ spend cap, external-recipient guard, and revocation state.',
    inputSchema: {
      type: 'object',
      properties: {
        amountUsdt: { type: 'number' },
        dailyCapUsdt: { type: 'number' },
        spentTodayUsdt: { type: 'number' },
        targetContract: { type: 'string' },
        recipientAddress: { type: 'string' },
        sessionRevoked: { type: 'boolean' },
      },
      required: ['amountUsdt', 'dailyCapUsdt', 'recipientAddress'],
    },
  },
  {
    name: 'parse_contractor_invoice',
    description:
      'Parse a natural-language contractor invoice instruction into structured corridor, USDT amount, recipient address, and memo.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'tag_erc8021_calldata',
    description:
      'Idempotently append an ERC-8021 builder/agent attribution suffix (default celo_0c1065e6c683) to EVM calldata.',
    inputSchema: {
      type: 'object',
      properties: {
        calldata: { type: 'string', description: '0x-prefixed hex calldata' },
        code: { type: 'string', description: 'Optional attribution code string' },
      },
      required: ['calldata'],
    },
  },
  {
    name: 'get_x402_challenge',
    description:
      'Generate a Celo Mainnet x402 v2 multi-currency HTTP 402 payment requirement payload (USDT, wBRL, wARS, cNGN, wMXN, wCOP).',
    inputSchema: {
      type: 'object',
      properties: {
        currency: { type: 'string', description: 'USDT | wBRL | wARS | cNGN | wMXN | wCOP | ALL' },
        resourcePath: { type: 'string' },
      },
    },
  },
  {
    name: 'verify_celo_agent_identity',
    description:
      'Check ERC-8004 agent registration and optional Self Agent ID proof-of-human headers to assign treasury spend tier.',
    inputSchema: {
      type: 'object',
      properties: {
        walletAddress: { type: 'string' },
        agentId: { type: 'string' },
        requireSelfId: { type: 'boolean' },
      },
      required: ['walletAddress'],
    },
  },
] as const;

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const client = new TreasuryGuardClient();

/**
 * Processes a single JSON-RPC 2.0 MCP request without framework coupling so both
 * Next.js Route Handlers and automated Node test suites execute the exact code path.
 */
export async function handleMcpRequest(req: JsonRpcRequest) {
  const id = req.id ?? null;
  const method = req.method;

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: MCP_SERVER_INFO.protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: MCP_SERVER_INFO.name,
          version: MCP_SERVER_INFO.version,
        },
      },
    };
  }

  if (method === 'notifications/initialized' || method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
  }

  if (method === 'tools/call') {
    const params = req.params || {};
    const toolName = String(params.name || '');
    const args = (params.arguments || {}) as Record<string, unknown>;

    let output: unknown;
    switch (toolName) {
      case 'get_corridor_quote':
        output = await client.getCorridorQuote(
          String(args.corridor || 'IDRX'),
          typeof args.amountUsdt === 'number' ? args.amountUsdt : 25,
        );
        break;
      case 'evaluate_spend_policy':
        output = client.evaluateSpendPolicy({
          amountUsdt: Number(args.amountUsdt ?? 0),
          dailyCapUsdt: Number(args.dailyCapUsdt ?? 150),
          spentTodayUsdt: typeof args.spentTodayUsdt === 'number' ? args.spentTodayUsdt : 0,
          targetContract:
            typeof args.targetContract === 'string'
              ? args.targetContract
              : CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
          recipientAddress: String(args.recipientAddress || ''),
          sessionRevoked: Boolean(args.sessionRevoked),
        });
        break;
      case 'parse_contractor_invoice':
        output = client.parseContractorInvoice(String(args.prompt || ''));
        break;
      case 'tag_erc8021_calldata':
        output = {
          taggedCalldata: client.tagCalldataWithErc8021(
            String(args.calldata || '0x') as Hex,
            typeof args.code === 'string' ? args.code : LOOPS_ATTRIBUTION_CODE,
          ),
        };
        break;
      case 'get_x402_challenge':
        output = client.getX402Challenge(
          typeof args.resourcePath === 'string' ? args.resourcePath : '/api/x402/vendor-audit',
          typeof args.currency === 'string' ? args.currency : 'ALL',
        );
        break;
      case 'verify_celo_agent_identity':
        output = client.verifyAgentIdentity({
          walletAddress: String(args.walletAddress || ''),
          agentId: args.agentId as string | undefined,
          requireSelfId: Boolean(args.requireSelfId),
        });
        break;
      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown MCP tool: ${toolName}` },
        };
    }

    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
        structuredContent: output,
      },
    };
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${String(method)}` },
  };
}
