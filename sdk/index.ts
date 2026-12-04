import { type Hex } from 'viem';
import {
  ALTANA_WALLET_ADDRESS,
  CELO_CHAIN_ID,
  CONTRACTS,
  LOOPS_ATTRIBUTION_CODE,
  PAYOUT_WALLET_ADDRESS,
} from '../lib/constants';
import {
  evaluateSessionGuardrails,
  parseNaturalLanguageInvoice,
  type CorridorSymbol,
  type GuardrailVerdict,
  type ParsedInvoiceIntent,
} from '../lib/invoices';
import { appendLoopsAttributionSuffix, getCorridorQuotes, type CorridorQuote } from '../lib/textile';
import { buildX402Challenge } from '../lib/x402';
import {
  verifyAgentIdentityPolicy,
  type AgentIdentityPolicyInput,
  type AgentIdentityPolicyResult,
} from '../lib/self-agent-id';

export interface TreasuryGuardClientConfig {
  chainId?: number;
  attributionCode?: string;
  agentWallet?: string;
  payoutWallet?: string;
}

/**
 * Composable TypeScript SDK for Celo autonomous agents to price Textile FX v2
 * local-stablecoin corridors, validate non-custodial KeyStore spend policies,
 * enforce ERC-8004 / Self Agent ID trust tiers, and append ERC-8021 suffixes.
 */
export class TreasuryGuardClient {
  public readonly chainId: number;
  public readonly attributionCode: string;
  public readonly agentWallet: string;
  public readonly payoutWallet: string;

  constructor(config: TreasuryGuardClientConfig = {}) {
    this.chainId = config.chainId ?? CELO_CHAIN_ID;
    this.attributionCode = config.attributionCode ?? LOOPS_ATTRIBUTION_CODE;
    this.agentWallet = config.agentWallet ?? ALTANA_WALLET_ADDRESS;
    this.payoutWallet = config.payoutWallet ?? PAYOUT_WALLET_ADDRESS;
  }

  async getCorridorQuote(
    corridorSymbol: CorridorSymbol | string,
    amountUsdt = 25,
  ): Promise<{ takerFeeBps: number; corridor: CorridorQuote | null; allCorridors: CorridorQuote[] }> {
    const quotes = await getCorridorQuotes(amountUsdt);
    const upper = corridorSymbol.trim().toUpperCase();
    const corridor =
      quotes.corridors.find((c) => c.symbol.toUpperCase() === upper || c.currency.toUpperCase() === upper) ??
      null;
    return {
      takerFeeBps: quotes.takerFeeBps,
      corridor,
      allCorridors: quotes.corridors,
    };
  }

  parseContractorInvoice(prompt: string): ParsedInvoiceIntent {
    return parseNaturalLanguageInvoice(prompt);
  }

  evaluateSpendPolicy(opts: {
    amountUsdt: number;
    dailyCapUsdt: number;
    spentTodayUsdt?: number;
    targetContract?: string;
    allowlistedContracts?: string[];
    recipientAddress: string;
    sessionRevoked?: boolean;
  }): GuardrailVerdict {
    return evaluateSessionGuardrails({
      ...opts,
      targetContract: opts.targetContract ?? CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
    });
  }

  tagCalldataWithErc8021(calldata: Hex, code: string = this.attributionCode): Hex {
    return appendLoopsAttributionSuffix(calldata, code);
  }

  getX402Challenge(resourcePath = '/api/x402/vendor-audit', currency = 'ALL') {
    return buildX402Challenge(resourcePath, currency);
  }

  verifyAgentIdentity(input: AgentIdentityPolicyInput): AgentIdentityPolicyResult {
    return verifyAgentIdentityPolicy(input);
  }
}

export {
  evaluateSessionGuardrails,
  parseNaturalLanguageInvoice,
  appendLoopsAttributionSuffix,
  getCorridorQuotes,
  buildX402Challenge,
  verifyAgentIdentityPolicy,
  CONTRACTS,
  CELO_CHAIN_ID,
  LOOPS_ATTRIBUTION_CODE,
};
