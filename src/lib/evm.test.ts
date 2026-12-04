import { describe, expect, it } from 'vitest';
import {
  EvmConfigError,
  TRANSFER_TOPIC,
  decodeTransferLog,
  explorerTxUrl,
  isEvmConfigured,
  isValidTxHash,
  readEvmConfig,
  safeExplorerUrl,
  verifyTransaction,
} from './evm';

const HASH = `0x${'a'.repeat(64)}`;

describe('readEvmConfig', () => {
  it('reads and trims environment values', () => {
    const config = readEvmConfig({
      VITE_EVM_RPC_URL: '  https://rpc.example.org  ',
      VITE_EVM_EXPLORER_URL: 'https://explorer.example.org',
      VITE_EVM_CHAIN_LABEL: 'Ethereum mainnet',
      VITE_EVM_CHAIN_ID: '1',
    });
    expect(config.rpcUrl).toBe('https://rpc.example.org');
    expect(config.chainId).toBe(1);
    expect(config.chainLabel).toBe('Ethereum mainnet');
  });

  it('defaults to unconfigured, never a fake endpoint', () => {
    const config = readEvmConfig({});
    expect(config.rpcUrl).toBe('');
    expect(isEvmConfigured(config)).toBe(false);
    expect(config.chainLabel).toBe('EVM chain');
  });

  it('ignores an invalid chain id', () => {
    expect(readEvmConfig({ VITE_EVM_CHAIN_ID: 'abc' }).chainId).toBeUndefined();
    expect(readEvmConfig({ VITE_EVM_CHAIN_ID: '-1' }).chainId).toBeUndefined();
  });

  it('rejects a non-http RPC URL so a key-like value cannot be smuggled in', () => {
    expect(isEvmConfigured(readEvmConfig({ VITE_EVM_RPC_URL: 'wss://example.org' }))).toBe(false);
    expect(isEvmConfigured(readEvmConfig({ VITE_EVM_RPC_URL: 'ftp://example.org' }))).toBe(false);
    expect(isEvmConfigured(readEvmConfig({ VITE_EVM_RPC_URL: 'https://example.org' }))).toBe(true);
  });
});

describe('isValidTxHash', () => {
  it('accepts a 32-byte hex hash and nothing else', () => {
    expect(isValidTxHash(HASH)).toBe(true);
    expect(isValidTxHash(HASH.toUpperCase().replace('0X', '0x'))).toBe(true);
    expect(isValidTxHash('0x123')).toBe(false);
    expect(isValidTxHash('a'.repeat(64))).toBe(false);
    expect(isValidTxHash(`0x${'z'.repeat(64)}`)).toBe(false);
  });
});

describe('explorer links', () => {
  it('builds a transaction URL only when an explorer is configured', () => {
    const config = readEvmConfig({ VITE_EVM_EXPLORER_URL: 'https://explorer.example.org/' });
    expect(explorerTxUrl(config, HASH)).toBe(`https://explorer.example.org/tx/${HASH}`);
    expect(explorerTxUrl(readEvmConfig({}), HASH)).toBeUndefined();
  });

  it('refuses a non-http explorer URL', () => {
    expect(safeExplorerUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeExplorerUrl('data:text/html,x')).toBeUndefined();
    expect(safeExplorerUrl('https://ok.example.org')).toBe('https://ok.example.org');
  });
});

describe('decodeTransferLog', () => {
  const fromTopic = `0x${'0'.repeat(24)}${'11'.repeat(20)}` as `0x${string}`;
  const toTopic = `0x${'0'.repeat(24)}${'22'.repeat(20)}` as `0x${string}`;

  it('decodes an ERC-20 Transfer log', () => {
    const result = decodeTransferLog(
      [TRANSFER_TOPIC as `0x${string}`, fromTopic, toTopic],
      '0x0000000000000000000000000000000000000000000000000000000000000064',
    );
    expect(result).toBeDefined();
    expect(result!.from).toBe(`0x${'11'.repeat(20)}`);
    expect(result!.to).toBe(`0x${'22'.repeat(20)}`);
    expect(result!.rawValue).toBe('100');
  });

  it('ignores logs that are not Transfers', () => {
    expect(
      decodeTransferLog([`0x${'f'.repeat(64)}` as `0x${string}`, fromTopic, toTopic], '0x'),
    ).toBeUndefined();
    expect(decodeTransferLog([TRANSFER_TOPIC as `0x${string}`], '0x')).toBeUndefined();
  });
});

describe('verifyTransaction without configuration', () => {
  it('refuses to run and explains how to enable it', async () => {
    await expect(verifyTransaction(HASH, readEvmConfig({}))).rejects.toBeInstanceOf(EvmConfigError);
    await expect(verifyTransaction(HASH, readEvmConfig({}))).rejects.toThrow(/VITE_EVM_RPC_URL/);
  });
});
