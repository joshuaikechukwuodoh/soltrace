# SolTrace

**Pre-flight Solana transaction simulator, compute-unit profiler, Anchor IDL decoder, and human-readable debugger that explains account diffs and program errors before you sign.**

**Live Demo:** https://soltrace-weld.vercel.app/

Built for **Superteam Vietnam — Build Station: Winter Challenge** (100% free to run on Solana Devnet with zero SOL required, zero external Solana SDK dependencies).

## Features

- **Zero-Cost Live Devnet Sandbox:** Construct real Solana `VersionedTransaction` (`v0`) payloads (`ComputeBudget + SPL Memo v2`, System Program overflow error, or Unfunded Fee Payer) and pre-flight simulate them against live Solana Devnet RPC without spending a single lamport.
- **On-Chain Signature Inspector:** Inspect any confirmed Devnet/Testnet/Mainnet-Beta signature (or fetch live Devnet signatures in one click) to view decoded instructions, SOL & SPL token balance diffs, and full execution traces.
- **Pre-Flight Base64 Simulator:** Paste any unsigned or signed legacy/`v0` base64 Solana transaction to run `simulateTransaction` with optional automatic recent-blockhash replacement.
- **Compute-Unit (CU) Profiler & Nested CPI Tree:** Parses Solana runtime logs into a nested Cross-Program Invocation (CPI) tree with per-program compute unit breakdowns.
- **Anchor IDL Decoder (v2):** Paste any Anchor IDL JSON (v0.29 or v0.30+) to compute 8-byte SHA-256 instruction discriminators, match raw Base64 transactions, and decode custom `6000+` Anchor error codes with exact messages from the IDL.
- **Compute-Unit (CU) Optimization Advisor (v2):** Automatically detects missing `SetComputeUnitLimit` instructions, calculates recommended CU headroom (`consumed × 1.15`), and flags Legacy-to-v0 ALT and CPI-depth optimizations.
- **Plain-English Error Decoder:** Translates opaque Solana runtime errors (`AccountNotFound`, `InsufficientFundsForRent`, `ComputationalBudgetExceeded`, etc.), System Program, SPL Token, and Anchor framework error codes (`0x1`, `2006 ConstraintSeeds`, `3007 AccountNotInitialized`, `6000+`) into actionable fix suggestions.

## Quick Start

```bash
bun install
bun run dev
```

Open `http://localhost:3005` in your browser.

## Scripts

- `bun run dev` — Start the server with watch mode on port `3005`
- `bun run typecheck` — Run strict TypeScript typechecking
- `bun test` — Run unit and HTTP route tests

## API Endpoints

- `GET /api/health` — Service health & supported clusters
- `GET /api/samples?cluster=devnet` — Fetch recent live confirmed signatures from the cluster
- `POST /api/inspect` — `{ signature, cluster, rpcUrl? }`
- `POST /api/simulate` — `{ transaction, cluster, rpcUrl?, replaceRecentBlockhash? }`
- `POST /api/sandbox` — `{ scenario: "memo_and_compute_budget" | "insufficient_sol_error" | "unfunded_fee_payer" }`
