/**
 * Read-only EVM transaction verification.
 *
 * This panel exists to make the "On-chain verified" label earnable. It fetches a
 * transaction and its receipt from a configured RPC and reports precisely what
 * came back. If no RPC is configured it says so and disables the control rather
 * than faking a result.
 *
 * Security posture: read-only, no keys, no signing, no sending. The RPC URL is
 * a public client-side endpoint; the panel warns against putting secrets in it.
 */
import { useMemo, useState } from 'react';
import { ExternalLink, KeyRound, Loader2, Search, ShieldCheck, ShieldX } from 'lucide-react';
import type { EvmVerification } from '../../types';
import {
  EvmConfigError,
  EvmVerificationError,
  isEvmConfigured,
  isValidTxHash,
  readEvmConfig,
  verifyTransaction,
} from '../../lib/evm';
import { formatWei } from '../../lib/money';
import { Callout } from '../primitives';

export function EvmVerifier({
  onRecord,
}: {
  onRecord: (verification: EvmVerification) => void;
}) {
  const config = useMemo(() => readEvmConfig(), []);
  const configured = isEvmConfigured(config);
  const [hash, setHash] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [result, setResult] = useState<EvmVerification | undefined>();
  const [recorded, setRecorded] = useState(false);

  async function verify() {
    setError(undefined);
    setResult(undefined);
    setRecorded(false);
    if (!isValidTxHash(hash)) {
      setError('Enter a transaction hash: 0x followed by 64 hex characters.');
      return;
    }
    setBusy(true);
    try {
      const verification = await verifyTransaction(hash, config);
      setResult(verification);
    } catch (err) {
      if (err instanceof EvmConfigError || err instanceof EvmVerificationError) {
        setError(err.message);
      } else {
        setError(
          'The RPC did not return a usable transaction and receipt. Check the hash, the network, and that the endpoint allows browser requests (CORS).',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  function record() {
    if (!result) return;
    onRecord(result);
    setRecorded(true);
  }

  return (
    <div>
      <div className="note-box" style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 7 }}>
          <KeyRound size={13} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Read-only.</strong> This panel never asks for a private key and never signs or sends a
            transaction. It reads a public transaction and its receipt.
            {configured ? (
              <>
                {' '}
                Using RPC <span className="mono">{maskRpc(config.rpcUrl)}</span>
                {config.chainId ? ` · expected chain ${config.chainId}` : ''}.
              </>
            ) : null}
          </div>
        </div>
      </div>

      {!configured ? (
        <Callout tone="warn" title="No RPC configured.">
          Set <code>VITE_EVM_RPC_URL</code> in <code>.env</code> to enable live verification. Until then
          every transfer stays Inferred or Source verified, and nothing in this app will be labelled
          on-chain verified.
        </Callout>
      ) : null}

      <div className="form-row" style={{ marginTop: 12 }}>
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="tx-hash">Transaction hash</label>
          <input
            id="tx-hash"
            className="input input--mono"
            value={hash}
            onChange={(event) => setHash(event.target.value.trim())}
            placeholder="0x…"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && configured && !busy) void verify();
            }}
          />
        </div>
        <button type="button" className="btn btn--primary" onClick={verify} disabled={!configured || busy}>
          {busy ? <Loader2 size={12} className="spin" /> : <Search size={12} />}
          {busy ? 'Verifying…' : 'Verify'}
        </button>
      </div>

      {error ? (
        <div className="note-box note-box--danger" style={{ marginTop: 10 }} role="alert">
          {error}
        </div>
      ) : null}

      {result ? (
        <div style={{ marginTop: 12, border: '1px solid var(--ink-200)', borderRadius: 6 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '8px 12px',
              borderBottom: '1px solid var(--ink-200)',
              background: result.status === 'success' ? 'var(--verified-100)' : 'var(--signal-100)',
            }}
          >
            {result.status === 'success' ? (
              <ShieldCheck size={14} color="var(--verified-700)" />
            ) : (
              <ShieldX size={14} color="var(--signal-700)" />
            )}
            <strong style={{ fontSize: 12 }}>
              {result.status === 'success' ? 'Transaction verified' : 'Transaction reverted'}
            </strong>
            <span className="inline-note">chain {result.chainId}</span>
            <span style={{ flex: 1 }} />
            {result.explorerUrl ? (
              <a href={result.explorerUrl} target="_blank" rel="noopener noreferrer" className="btn btn--sm">
                Explorer <ExternalLink size={10} />
              </a>
            ) : null}
          </div>
          <div style={{ padding: 12 }}>
            <dl className="kv">
              <dt>Hash</dt>
              <dd className="mono" style={{ wordBreak: 'break-all' }}>{result.hash}</dd>
              <dt>From</dt>
              <dd className="mono">{result.from}</dd>
              <dt>To</dt>
              <dd className="mono">{result.to ?? 'contract creation'}</dd>
              <dt>Value</dt>
              <dd>{formatWei(result.valueWei)} native</dd>
              <dt>Block</dt>
              <dd className="mono">{result.blockNumber}</dd>
              <dt>Gas used</dt>
              <dd className="mono">{result.gasUsed}</dd>
              {result.timestamp ? (
                <>
                  <dt>Block time</dt>
                  <dd>{new Date(result.timestamp * 1000).toLocaleString()}</dd>
                </>
              ) : null}
            </dl>

            {result.tokenTransfers.length > 0 ? (
              <>
                <div className="kv-block-title" style={{ marginTop: 12 }}>
                  ERC-20 Transfer logs ({result.tokenTransfers.length})
                </div>
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Token</th>
                        <th>From</th>
                        <th>To</th>
                        <th className="num">Raw value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.tokenTransfers.map((transfer, index) => (
                        <tr key={`${transfer.token}-${index}`}>
                          <td className="mono">{transfer.token}</td>
                          <td className="mono">{short(transfer.from)}</td>
                          <td className="mono">{short(transfer.to)}</td>
                          <td className="num mono">{transfer.rawValue}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="field-hint" style={{ marginTop: 6 }}>
                  Raw token units are shown because decimals are not read from the token contract. Do not
                  convert them without the token’s own metadata.
                </p>
              </>
            ) : null}

            <div className="toolbar" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn--sm" onClick={record} disabled={recorded}>
                {recorded ? 'Recorded on project' : 'Attach as project transaction'}
              </button>
              <span className="inline-note">
                Attaching records the transfer and its evidence; it does not change any allocation.
              </span>
            </div>
            {recorded ? (
              <p className="field-hint" style={{ marginTop: 6 }}>
                Attached to this project. Review it in the transaction list below.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function maskRpc(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : '/…'}`;
  } catch {
    return url;
  }
}

function short(address: string): string {
  return address.length > 14 ? `${address.slice(0, 8)}…${address.slice(-4)}` : address;
}
