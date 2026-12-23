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
## v0.3 — Transaction Guard (offline policy check)

A local, server-side static checker for serialized legacy and v0 transactions. It never signs, broadcasts, calls an RPC or asks for wallet access. The hosted UI sends transaction bytes to the SolTrace server; run locally for privacy. Use unsigned transactions and never paste keys or recovery phrases.

Open the **Transaction Guard** tab after `bun install` and `bun run dev` (port 3005). Three synthetic, unfunded demo transactions demonstrate memo-only `NO_FLAGS`, a 1 SOL transfer that exceeds the default 0.1 SOL cap (`BLOCK`), and a sensitive token delegate approval (`BLOCK`). Set a custom cap to experiment. `NO_FLAGS` is not a safety guarantee; transfers within the cap and unknown instructions still require manual review.

API: `GET /api/guard/demo/memo` (also `transfer` or `approval`) returns a synthetic base64 transaction. `POST /api/guard` accepts JSON `{ "transaction": "...", "maxTransferSol": "0.1" }`. The cap is a nonnegative decimal string, compared as exact lamports against the aggregate of explicit decoded System transfers. It is not a total-loss or fee limit. The result includes verdict, findings, decoded accounts, signature-slot counts, and limitations; no signature verification or on-chain state/lookup-table/CPI simulation occurs. Unsupported versions and malformed input are rejected.

Run `bun run typecheck`, `bun test`, and `bun run build:vercel` before deploying. Tests use synthetic transaction bytes and never need blockchain funds.

