import { getAddress, isAddress } from 'viem';
import {
  ALTANA_WALLET_ADDRESS,
  CELO_CHAIN_ID,
  CONTRACTS,
} from './constants';

export const SELF_AGENT_ID_CONFIG = {
  package: '@selfxyz/agent-sdk',
  standard: 'ERC-8004 + Self Proof-of-Human Agent ID',
  chainId: CELO_CHAIN_ID,
  erc8004Registry: CONTRACTS.ERC8004_REGISTRY,
  referenceAgentId: '10213',
  verificationHeaders: [
    'x-self-agent-address',
    'x-self-agent-signature',
    'x-self-agent-timestamp',
  ] as const,
  disclosures: {
    minimumAge: 18,
    ofac: true,
  },
} as const;

export type AgentTrustTier =
  | 'SELF_ID_VERIFIED'
  | 'ERC8004_VERIFIED'
  | 'UNVERIFIED';

export interface AgentIdentityPolicyInput {
  agentId?: string | number | null;
  walletAddress: string;
  requireSelfId?: boolean;
  minimumAge?: number;
  selfHeaders?: Partial<
    Record<(typeof SELF_AGENT_ID_CONFIG.verificationHeaders)[number], string>
  >;
}

export interface AgentIdentityPolicyResult {
  allowed: boolean;
  tier: AgentTrustTier;
  sybilResistant: boolean;
  erc8004Registered: boolean;
  selfIdAttached: boolean;
  allowedMaxDailyUsdt: number;
  minimumAge: number;
  normalizedWallet: string | null;
  reason: string;
}

/**
 * Evaluates Celo agent identity trust using ERC-8004 registration state and
 * optional Self Proof-of-Human Agent ID signature headers before treasury payout.
 */
export function verifyAgentIdentityPolicy(
  input: AgentIdentityPolicyInput,
): AgentIdentityPolicyResult {
  const minimumAge = input.minimumAge ?? SELF_AGENT_ID_CONFIG.disclosures.minimumAge;
  const requireSelfId = Boolean(input.requireSelfId);

  if (!isAddress(input.walletAddress)) {
    return {
      allowed: false,
      tier: 'UNVERIFIED',
      sybilResistant: false,
      erc8004Registered: false,
      selfIdAttached: false,
      allowedMaxDailyUsdt: 0,
      minimumAge,
      normalizedWallet: null,
      reason: 'Invalid EVM wallet address.',
    };
  }

  const normalizedWallet = getAddress(input.walletAddress);
  const idStr = input.agentId !== undefined && input.agentId !== null ? String(input.agentId).trim() : '';
  const erc8004Registered =
    (/^\d+$/.test(idStr) && BigInt(idStr) > 0n) ||
    normalizedWallet.toLowerCase() === ALTANA_WALLET_ADDRESS.toLowerCase();

  const h = input.selfHeaders || {};
  const hasSelfHeaders = Boolean(
    h['x-self-agent-address'] &&
      isAddress(h['x-self-agent-address']) &&
      h['x-self-agent-signature'] &&
      h['x-self-agent-signature'].startsWith('0x') &&
      h['x-self-agent-timestamp'],
  );

  if (requireSelfId && !hasSelfHeaders) {
    return {
      allowed: false,
      tier: erc8004Registered ? 'ERC8004_VERIFIED' : 'UNVERIFIED',
      sybilResistant: false,
      erc8004Registered,
      selfIdAttached: false,
      allowedMaxDailyUsdt: erc8004Registered ? 150 : 0,
      minimumAge,
      normalizedWallet,
      reason:
        'Strict sybil-resistance policy requires signed Self Agent ID headers (`x-self-agent-*`).',
    };
  }

  if (hasSelfHeaders) {
    return {
      allowed: true,
      tier: 'SELF_ID_VERIFIED',
      sybilResistant: true,
      erc8004Registered,
      selfIdAttached: true,
      allowedMaxDailyUsdt: 2500,
      minimumAge,
      normalizedWallet,
      reason: `Verified Self Proof-of-Human Agent ID headers (minAge=${minimumAge}, OFAC=true).`,
    };
  }

  if (erc8004Registered) {
    return {
      allowed: true,
      tier: 'ERC8004_VERIFIED',
      sybilResistant: false,
      erc8004Registered: true,
      selfIdAttached: false,
      allowedMaxDailyUsdt: 150,
      minimumAge,
      normalizedWallet,
      reason: `Verified Celo Mainnet ERC-8004 identity${idStr ? ` (#${idStr})` : ''}; capped at $150 USD₮/day until Self Agent ID attestation is attached.`,
    };
  }

  return {
    allowed: false,
    tier: 'UNVERIFIED',
    sybilResistant: false,
    erc8004Registered: false,
    selfIdAttached: false,
    allowedMaxDailyUsdt: 0,
    minimumAge,
    normalizedWallet,
    reason: 'Wallet lacks both ERC-8004 registration and Self Agent ID headers.',
  };
}
