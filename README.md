# OPEN TRACE
**Every Contribution Counts. Every Distribution Is Transparent.**

OPEN TRACE is an open-source contribution intelligence and blockchain fund distribution platform where organisers manually record projects, participating organisations, developer work profiles, and scoring assessments, verify distribution mathematics on a trusted backend, and settle approved payouts via MetaMask and the `OpenTraceDistribution` Solidity smart contract on Ethereum Sepolia.

## Environment Variables

Configure via `.env` or deployment secrets (see `.env.example`):

- `PORT`: Express server port (default `3000`).
- `APP_URL`: Public application URL.
- `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`: Optional external Supabase connection. When not configured, the trusted Express backend persists records in `.data/opentrace-db.json` (starting completely empty).

## Gemini AI (Free Tier)

- Set `OPEN_TRACE_GEMINI_API_KEY` in your local `.env` file or deployment secrets. Keep this key server-side; do not add it to frontend variables.
- The backend defaults to `gemini-3.5-flash-lite`, a cost-efficient Gemini model with free-tier availability. Google may change free-tier eligibility and quotas by project, model, and account.
- The app applies conservative local request pacing (5 requests/minute per server process) to reduce bursts. This is not a promise of Google's quota and cannot restore a Google daily quota after it has been exhausted.
- If Google returns `429 RESOURCE_EXHAUSTED`, check the exact project and model in [Google AI Studio Usage](https://aistudio.google.com/usage). If the daily allowance is exhausted, wait for the reset; code changes cannot bypass Google's quota.

## Local Setup & Commands

```bash
npm install
npm run dev      # Starts Express + Vite on http://localhost:3000
npm run lint     # TypeScript check
npm run build    # Production Vite build
npm run test     # Runs automated contribution, financial, MetaMask & contract tests
```

## Smart Contracts (`contracts/`)

- `contracts/OpenTraceDistribution.sol`: OpenZeppelin-secured escrow and manifest-committed payout contract (`createDistribution`, `fundDistribution`, `approveDistribution`, `executeDistribution`, `executeBatch`, `cancelDistribution`, `refundUnusedFunds`).
- `contracts/OpenTraceTestToken.sol`: Sepolia test ERC-20 token (`OTINR`) for testing without real monetary value.
- Deploy both contracts to **Ethereum Sepolia (Chain ID `11155111`)** using Hardhat/Foundry/Remix, then enter the deployed contract and token addresses in **Settings** or **MetaMask & Blockchain**.
