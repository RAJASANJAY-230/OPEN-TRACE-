/**
 * Read-only EVM verification.
 *
 * OPEN TRACE never signs, never sends, and never accepts a private key. It only
 * reads a transaction and its receipt from a configured RPC, then reports
 * exactly what the chain returned. If no RPC is configured, nothing here runs
 * and the UI must not claim any record is on-chain verified.
 *
 * Configuration is read from VITE_* variables, which are embedded in the
 * client bundle. Only a public, read-only RPC URL belongs there — never a key.
 */
import type { EvmConfig, EvmVerification, TokenTransfer } from '../types';

export function readEvmConfig(env: Record<string, string | undefined> = import.meta.env): EvmConfig {
  const chainIdRaw = env.VITE_EVM_CHAIN_ID?.trim();
  const chainId = chainIdRaw ? Number(chainIdRaw) : undefined;
  return {
    rpcUrl: env.VITE_EVM_RPC_URL?.trim() ?? '',
    explorerUrl: env.VITE_EVM_EXPLORER_URL?.trim() ?? '',
    chainLabel: env.VITE_EVM_CHAIN_LABEL?.trim() || 'EVM chain',
    chainId: Number.isFinite(chainId) && chainId! > 0 ? chainId : undefined,
  };
}

export function isEvmConfigured(config: EvmConfig): boolean {
  return /^https?:\/\//i.test(config.rpcUrl);
}

export function explorerTxUrl(config: EvmConfig, hash: string): string | undefined {
  if (!config.explorerUrl) return undefined;
  return `${config.explorerUrl.replace(/\/$/, '')}/tx/${hash}`;
}

export class EvmConfigError extends Error {}
export class EvmVerificationError extends Error {}

const TX_HASH_RE = /^0x[0-9a-fA-F]{64}$/;

export function isValidTxHash(value: string): boolean {
  return TX_HASH_RE.test(value.trim());
}

/** Normalise explorer URLs so a configured value cannot become a redirect hole. */
export function safeExplorerUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Fetch a transaction and its receipt, then report chain id, status, parties,
 * value and block. ERC-20 Transfer logs are decoded where present.
 *
 * A successful return only means the RPC answered consistently: the caller
 * still decides what to claim in the UI. `receiptStatus === 'reverted'` is a
 * valid verification result and must be surfaced, not swallowed.
 */
export async function verifyTransaction(hash: string, config: EvmConfig): Promise<EvmVerification> {
  if (!isEvmConfigured(config)) {
    throw new EvmConfigError(
      'No read-only EVM RPC is configured. Set VITE_EVM_RPC_URL in .env to enable live verification.',
    );
  }
  const trimmed = hash.trim();
  if (!isValidTxHash(trimmed)) {
    throw new EvmVerificationError('That is not a transaction hash. Expected 0x followed by 64 hex characters.');
  }

  // Dynamic import keeps viem (and its ~200 kB of ABI utilities) out of the
  // initial bundle; chain verification is an optional feature most sessions
  // never use.
  const { createPublicClient, http } = await import('viem');
  const client = createPublicClient({
    transport: http(config.rpcUrl, { timeout: 15_000, retryCount: 1 }),
  });

  const [tx, receipt] = await Promise.all([
    client.getTransaction({ hash: trimmed as `0x${string}` }),
    client.getTransactionReceipt({ hash: trimmed as `0x${string}` }),
  ]);

  const chainId = await client.getChainId();
  if (config.chainId && chainId !== config.chainId) {
    throw new EvmVerificationError(
      `RPC reports chain id ${chainId}, but VITE_EVM_CHAIN_ID is configured as ${config.chainId}. Refusing to mix chains.`,
    );
  }

  const tokenTransfers: TokenTransfer[] = [];
  for (const log of receipt.logs) {
    if (log.topics.length !== 3) continue;
    try {
      const decoded = decodeTransferLog(log.topics, log.data);
      if (decoded) {
        tokenTransfers.push({ token: log.address, ...decoded });
      }
    } catch {
      // Non-Transfer logs are expected; ignore anything that does not decode.
    }
  }

  const block = await client.getBlock({ blockNumber: receipt.blockNumber }).catch(() => undefined);

  return {
    hash: trimmed,
    chainId,
    status: receipt.status === 'success' ? 'success' : 'reverted',
    from: tx.from,
    to: tx.to,
    valueWei: tx.value.toString(),
    blockNumber: receipt.blockNumber.toString(),
    gasUsed: receipt.gasUsed.toString(),
    timestamp: block ? Number(block.timestamp) : undefined,
    explorerUrl: explorerTxUrl(config, trimmed),
    tokenTransfers,
    verifiedAt: new Date().toISOString(),
  };
}

/** keccak256("Transfer(address,address,uint256)") */
export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

/**
 * Decode an ERC-20 Transfer log: topic0 = Transfer, topic1 = from,
 * topic2 = to, data = uint256 value. Returns undefined for non-Transfer logs.
 */
export function decodeTransferLog(
  topics: readonly `0x${string}`[],
  data: `0x${string}`,
): { from: string; to: string; rawValue: string } | undefined {
  if (topics.length !== 3) return undefined;
  if (topics[0].toLowerCase() !== TRANSFER_TOPIC.toLowerCase()) return undefined;
  const from = `0x${topics[1].slice(-40)}`;
  const to = `0x${topics[2].slice(-40)}`;
  const raw = data && data !== '0x' ? BigInt(data) : 0n;
  return { from, to, rawValue: raw.toString() };
}
