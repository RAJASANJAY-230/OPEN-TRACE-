/**
 * Verifies the viem wiring itself, not just the pure helpers.
 *
 * We point viem at a local mock RPC so the test proves that `verifyTransaction`
 * actually issues `eth_getTransactionByHash` / `eth_getTransactionReceipt` /
 * `eth_chainId` / `eth_getBlockByNumber`, parses the responses into our own
 * `EvmVerification` shape, and enforces the configured chain id.
 *
 * No network access is required, and no real chain is contacted.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { EvmVerificationError, verifyTransaction } from './evm';
import type { EvmConfig } from '../types';

const HASH = `0x${'ab'.repeat(32)}`;
const FROM = `0x${'11'.repeat(20)}`;
const TO = `0x${'22'.repeat(20)}`;
const TOKEN = `0x${'33'.repeat(20)}`;
const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

let server: Server;
let baseUrl: string;
let seenMethods: string[];

function rpcResult(method: string): unknown {
  switch (method) {
    case 'eth_chainId':
      return '0x1';
    case 'eth_getTransactionByHash':
      return {
        hash: HASH,
        from: FROM,
        to: TO,
        value: '0xde0b6b3a7640000', // 1 ETH
        nonce: '0x1',
        gas: '0x5208',
        blockNumber: '0x10',
        blockHash: `0x${'44'.repeat(32)}`,
        transactionIndex: '0x0',
        input: '0x',
        type: '0x2',
        chainId: '0x1',
        gasPrice: '0x0',
        v: '0x0',
        r: '0x0',
        s: '0x0',
      };
    case 'eth_getTransactionReceipt':
      return {
        transactionHash: HASH,
        blockNumber: '0x10',
        blockHash: `0x${'44'.repeat(32)}`,
        status: '0x1',
        gasUsed: '0x5208',
        cumulativeGasUsed: '0x5208',
        logsBloom: `0x${'00'.repeat(256)}`,
        transactionIndex: '0x0',
        from: FROM,
        to: TO,
        effectiveGasPrice: '0x0',
        contractAddress: null,
        type: '0x2',
        logs: [
          {
            address: TOKEN,
            topics: [
              TRANSFER_TOPIC,
              `0x${'0'.repeat(24)}${'11'.repeat(20)}`,
              `0x${'0'.repeat(24)}${'22'.repeat(20)}`,
            ],
            data: '0x0000000000000000000000000000000000000000000000000000000000000064',
            blockNumber: '0x10',
            blockHash: `0x${'44'.repeat(32)}`,
            transactionHash: HASH,
            transactionIndex: '0x0',
            logIndex: '0x0',
            removed: false,
          },
        ],
      };
    case 'eth_getBlockByNumber':
      return {
        number: '0x10',
        hash: `0x${'44'.repeat(32)}`,
        parentHash: `0x${'55'.repeat(32)}`,
        timestamp: '0x6553f100',
        gasLimit: '0x1c9c380',
        gasUsed: '0x5208',
        baseFeePerGas: '0x0',
        miner: FROM,
        difficulty: '0x0',
        extraData: '0x',
        logsBloom: `0x${'00'.repeat(256)}`,
        mixHash: `0x${'66'.repeat(32)}`,
        nonce: '0x0000000000000000',
        receiptsRoot: `0x${'77'.repeat(32)}`,
        sha3Uncles: `0x${'88'.repeat(32)}`,
        size: '0x1',
        stateRoot: `0x${'99'.repeat(32)}`,
        totalDifficulty: '0x0',
        transactions: [],
        transactionsRoot: `0x${'aa'.repeat(32)}`,
        uncles: [],
      };
    default:
      return null;
  }
}

beforeEach(async () => {
  seenMethods = [];
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      const parsed = JSON.parse(body) as { id: number; method: string };
      seenMethods.push(parsed.method);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ jsonrpc: '2.0', id: parsed.id, result: rpcResult(parsed.method) }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function config(patch: Partial<EvmConfig> = {}): EvmConfig {
  return { rpcUrl: baseUrl, explorerUrl: '', chainLabel: 'test', chainId: 1, ...patch };
}

describe('verifyTransaction against a stub RPC', () => {
  it('reads the transaction and receipt and maps them to EvmVerification', async () => {
    const result = await verifyTransaction(HASH, config());

    expect(result.hash).toBe(HASH);
    expect(result.chainId).toBe(1);
    expect(result.status).toBe('success');
    expect(result.from.toLowerCase()).toBe(FROM);
    expect(result.to?.toLowerCase()).toBe(TO);
    expect(result.valueWei).toBe('1000000000000000000');
    expect(result.blockNumber).toBe('16');
    expect(result.gasUsed).toBe('21000');
    expect(result.timestamp).toBe(0x6553f100);
    // The core calls really happened.
    expect(seenMethods).toContain('eth_chainId');
    expect(seenMethods).toContain('eth_getTransactionByHash');
    expect(seenMethods).toContain('eth_getTransactionReceipt');
  });

  it('decodes an ERC-20 Transfer log from the receipt', async () => {
    const result = await verifyTransaction(HASH, config());
    expect(result.tokenTransfers).toHaveLength(1);
    expect(result.tokenTransfers[0].token.toLowerCase()).toBe(TOKEN);
    expect(result.tokenTransfers[0].rawValue).toBe('100');
  });

  it('builds an explorer link only when one is configured', async () => {
    expect((await verifyTransaction(HASH, config())).explorerUrl).toBeUndefined();
    const withExplorer = await verifyTransaction(
      HASH,
      config({ explorerUrl: 'https://explorer.example.org/' }),
    );
    expect(withExplorer.explorerUrl).toBe(`https://explorer.example.org/tx/${HASH}`);
  });

  it('refuses to mix chains when the expected chain id differs', async () => {
    await expect(verifyTransaction(HASH, config({ chainId: 5 }))).rejects.toBeInstanceOf(
      EvmVerificationError,
    );
    await expect(verifyTransaction(HASH, config({ chainId: 5 }))).rejects.toThrow(/chain id 1/);
  });

  it('rejects a malformed hash before making any request', async () => {
    await expect(verifyTransaction('0x123', config())).rejects.toBeInstanceOf(EvmVerificationError);
    expect(seenMethods).toHaveLength(0);
  });
});
