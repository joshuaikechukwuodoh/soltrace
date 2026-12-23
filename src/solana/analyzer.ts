import { analyzeComputeOptimization, OptimizationTip } from "./advisor.js";
import { ClusterId, getExplorerTxUrl, resolveRpcUrl } from "./clusters.js";
import { decodeSolanaError, ErrorDiagnosis } from "./errors.js";
import { ParsedLogTrace, parseExecutionLogs } from "./logs.js";
import { getProgramInfo } from "./programs.js";
import {
  buildUnsignedV0Base64,
  decodeWireTransaction,
  encodeSetComputeUnitLimit,
  encodeSetComputeUnitPrice,
  encodeSystemTransfer,
  randomPubkeyBase58,
  SimpleInstructionInput,
} from "./wire.js";

const LAMPORTS_PER_SOL = 1_000_000_000;
const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";
const COMPUTE_BUDGET_PROGRAM_ID = "ComputeBudget111111111111111111111111111111";
const MEMO_V2_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export interface DecodedInstruction {
  index: number;
  programId: string;
  programName: string;
  category: string;
  parsedType: string | null;
  parsedInfo: Record<string, unknown> | null;
  accountCount: number;
}

export interface SolBalanceDiff {
  address: string;
  beforeLamports: number;
  afterLamports: number;
  deltaLamports: number;
  deltaSol: number;
  isSigner: boolean;
  isWritable: boolean;
}

export interface TokenBalanceDiff {
  owner: string;
  mint: string;
  decimals: number;
  beforeAmount: string;
  afterAmount: string;
  deltaAmount: number;
}

export interface InspectResult {
  mode: "inspect";
  signature: string;
  cluster: ClusterId;
  explorerUrl: string;
  slot: number;
  blockTime: string | null;
  version: string;
  status: "success" | "failed";
  feeLamports: number;
  feeSol: number;
  computeUnitsConsumed: number;
  instructions: DecodedInstruction[];
  solDiffs: SolBalanceDiff[];
  tokenDiffs: TokenBalanceDiff[];
  trace: ParsedLogTrace;
  errorDiagnosis: ErrorDiagnosis | null;
  optimizations: OptimizationTip[];
  rawLogs: string[];
}

export interface SimulateResult {
  mode: "simulate";
  cluster: ClusterId;
  version: string;
  status: "success" | "failed";
  computeUnitsConsumed: number;
  instructions: DecodedInstruction[];
  trace: ParsedLogTrace;
  errorDiagnosis: ErrorDiagnosis | null;
  optimizations: OptimizationTip[];
  rawLogs: string[];
  returnData: { programId: string; dataBase64: string } | null;
  base64Transaction?: string;
  scenarioLabel?: string;
}

export interface LiveSampleTx {
  signature: string;
  slot: number;
  explorerUrl: string;
}

export type SandboxScenario =
  | "memo_and_compute_budget"
  | "insufficient_sol_error"
  | "unfunded_fee_payer";

interface RpcResponse<T> {
  result?: T;
  error?: { code: number; message: string };
}

async function rpcCall<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params,
    }),
  });

  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status} (${res.statusText})`);
  }

  const json = (await res.json()) as RpcResponse<T>;
  if (json.error) {
    throw new Error(`Solana RPC error ${json.error.code}: ${json.error.message}`);
  }
  return json.result as T;
}

function lamportsToSol(lamports: number): number {
  return Math.round((lamports / LAMPORTS_PER_SOL) * 1e9) / 1e9;
}

interface ParsedTxRpcResult {
  slot: number;
  blockTime?: number | null;
  version?: number | "legacy";
  meta?: {
    err: unknown;
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: Array<{
      accountIndex: number;
      mint: string;
      owner?: string;
      uiTokenAmount: {
        decimals: number;
        uiAmount: number | null;
        uiAmountString?: string;
      };
    }>;
    postTokenBalances?: Array<{
      accountIndex: number;
      mint: string;
      owner?: string;
      uiTokenAmount: {
        decimals: number;
        uiAmount: number | null;
        uiAmountString?: string;
      };
    }>;
    logMessages?: string[] | null;
    computeUnitsConsumed?: number;
  } | null;
  transaction: {
    message: {
      accountKeys: Array<{ pubkey: string; signer: boolean; writable: boolean }>;
      instructions: Array<{
        programId: string;
        accounts?: string[];
        parsed?: { type?: string; info?: Record<string, unknown> } | string;
      }>;
    };
  };
}

export async function inspectTransaction(
  signature: string,
  cluster: ClusterId,
  customRpcUrl?: string
): Promise<InspectResult> {
  const trimmed = signature.trim();
  if (!trimmed || trimmed.length < 32 || trimmed.length > 100) {
    throw new Error("Please provide a valid Solana transaction signature.");
  }

  const rpcUrl = resolveRpcUrl(cluster, customRpcUrl);
  const tx = await rpcCall<ParsedTxRpcResult | null>(rpcUrl, "getTransaction", [
    trimmed,
    {
      encoding: "jsonParsed",
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed",
    },
  ]);

  if (!tx || !tx.meta) {
    throw new Error(
      `Transaction not found on ${cluster}. Verify the signature and selected cluster (Devnet vs. Mainnet-Beta).`
    );
  }

  const accountKeys = tx.transaction.message.accountKeys;
  const instructions: DecodedInstruction[] = tx.transaction.message.instructions.map((ix, index) => {
    const programId = ix.programId;
    const info = getProgramInfo(programId);
    if (ix.parsed && typeof ix.parsed === "object") {
      return {
        index,
        programId,
        programName: info.name,
        category: info.category,
        parsedType: ix.parsed.type ?? null,
        parsedInfo: ix.parsed.info ?? null,
        accountCount: 0,
      };
    }
    return {
      index,
      programId,
      programName: info.name,
      category: info.category,
      parsedType: null,
      parsedInfo: null,
      accountCount: Array.isArray(ix.accounts) ? ix.accounts.length : 0,
    };
  });

  const solDiffs: SolBalanceDiff[] = [];
  const preBalances = tx.meta.preBalances;
  const postBalances = tx.meta.postBalances;

  for (let i = 0; i < accountKeys.length; i++) {
    const key = accountKeys[i];
    const beforeLamports = preBalances[i] ?? 0;
    const afterLamports = postBalances[i] ?? 0;
    const deltaLamports = afterLamports - beforeLamports;
    if (!key) continue;
    if (deltaLamports !== 0 || i === 0) {
      solDiffs.push({
        address: key.pubkey,
        beforeLamports,
        afterLamports,
        deltaLamports,
        deltaSol: lamportsToSol(deltaLamports),
        isSigner: key.signer,
        isWritable: key.writable,
      });
    }
  }

  const preTokenMap = new Map<
    string,
    { owner: string; mint: string; decimals: number; amount: number; uiString: string }
  >();
  for (const tb of tx.meta.preTokenBalances ?? []) {
    const key = `${tb.accountIndex}:${tb.mint}`;
    preTokenMap.set(key, {
      owner: tb.owner ?? "Unknown",
      mint: tb.mint,
      decimals: tb.uiTokenAmount.decimals,
      amount: tb.uiTokenAmount.uiAmount ?? 0,
      uiString: tb.uiTokenAmount.uiAmountString ?? "0",
    });
  }

  const tokenDiffs: TokenBalanceDiff[] = [];
  const seenTokenKeys = new Set<string>();

  for (const tb of tx.meta.postTokenBalances ?? []) {
    const key = `${tb.accountIndex}:${tb.mint}`;
    seenTokenKeys.add(key);
    const pre = preTokenMap.get(key);
    const beforeAmt = pre?.amount ?? 0;
    const afterAmt = tb.uiTokenAmount.uiAmount ?? 0;
    const delta = Math.round((afterAmt - beforeAmt) * 1e9) / 1e9;
    if (delta !== 0) {
      tokenDiffs.push({
        owner: tb.owner ?? pre?.owner ?? "Unknown",
        mint: tb.mint,
        decimals: tb.uiTokenAmount.decimals,
        beforeAmount: pre?.uiString ?? "0",
        afterAmount: tb.uiTokenAmount.uiAmountString ?? "0",
        deltaAmount: delta,
      });
    }
  }

  for (const [key, pre] of preTokenMap.entries()) {
    if (!seenTokenKeys.has(key) && pre.amount !== 0) {
      tokenDiffs.push({
        owner: pre.owner,
        mint: pre.mint,
        decimals: pre.decimals,
        beforeAmount: pre.uiString,
        afterAmount: "0",
        deltaAmount: -pre.amount,
      });
    }
  }

  const rawLogs = tx.meta.logMessages ?? [];
  const trace = parseExecutionLogs(rawLogs);
  const instructionPrograms = instructions.map((ix) => ix.programId);
  const errorDiagnosis = decodeSolanaError(tx.meta.err, rawLogs, instructionPrograms);

  const status: "success" | "failed" = tx.meta.err ? "failed" : "success";
  const version = tx.version === undefined ? "legacy" : String(tx.version);
  const computeUnitsConsumed = tx.meta.computeUnitsConsumed ?? trace.totalComputeUnitsFromLogs;
  const optimizations = analyzeComputeOptimization({
    computeUnitsConsumed,
    version,
    instructions,
    trace,
    status,
  });

  return {
    mode: "inspect",
    signature: trimmed,
    cluster,
    explorerUrl: getExplorerTxUrl(trimmed, cluster),
    slot: tx.slot,
    blockTime: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
    version,
    status,
    feeLamports: tx.meta.fee,
    feeSol: lamportsToSol(tx.meta.fee),
    computeUnitsConsumed,
    instructions,
    solDiffs,
    tokenDiffs,
    trace,
    errorDiagnosis,
    optimizations,
    rawLogs,
  };
}

interface SimulateRpcResult {
  value: {
    err: unknown;
    logs: string[] | null;
    unitsConsumed?: number;
    returnData?: { programId: string; data: [string, string] } | null;
  };
}

export async function simulateBase64Transaction(
  base64Tx: string,
  cluster: ClusterId,
  customRpcUrl?: string,
  replaceRecentBlockhash = true
): Promise<SimulateResult> {
  const cleaned = base64Tx.trim().replace(/\s+/g, "");
  const decoded = decodeWireTransaction(cleaned);
  const instructions: DecodedInstruction[] = decoded.instructions.map((ix, index) => {
    const info = getProgramInfo(ix.programId);
    return {
      index,
      programId: ix.programId,
      programName: info.name,
      category: info.category,
      parsedType: null,
      parsedInfo: null,
      accountCount: ix.accountCount,
    };
  });

  const rpcUrl = resolveRpcUrl(cluster, customRpcUrl);
  const sim = await rpcCall<SimulateRpcResult>(rpcUrl, "simulateTransaction", [
    cleaned,
    {
      encoding: "base64",
      sigVerify: false,
      replaceRecentBlockhash,
      commitment: "confirmed",
    },
  ]);

  const rawLogs = sim.value.logs ?? [];
  const trace = parseExecutionLogs(rawLogs);
  const instructionPrograms = instructions.map((ix) => ix.programId);
  const errorDiagnosis = decodeSolanaError(sim.value.err, rawLogs, instructionPrograms);

  const returnData = sim.value.returnData
    ? {
        programId: sim.value.returnData.programId,
        dataBase64: sim.value.returnData.data[0] ?? "",
      }
    : null;

  const status: "success" | "failed" = sim.value.err ? "failed" : "success";
  const computeUnitsConsumed = sim.value.unitsConsumed ?? trace.totalComputeUnitsFromLogs;
  const optimizations = analyzeComputeOptimization({
    computeUnitsConsumed,
    version: decoded.version,
    instructions,
    trace,
    status,
  });

  return {
    mode: "simulate",
    cluster,
    version: decoded.version,
    status,
    computeUnitsConsumed,
    instructions,
    trace,
    errorDiagnosis,
    optimizations,
    rawLogs,
    returnData,
  };
}

let cachedDevnetFundedPubkey: { pubkey: string; fetchedAt: number } | null = null;

async function findActiveFundedAccount(rpcUrl: string): Promise<string> {
  if (cachedDevnetFundedPubkey && Date.now() - cachedDevnetFundedPubkey.fetchedAt < 10 * 60 * 1000) {
    return cachedDevnetFundedPubkey.pubkey;
  }

  try {
    const sigs = await rpcCall<Array<{ signature: string; slot: number }>>(
      rpcUrl,
      "getSignaturesForAddress",
      [MEMO_V2_PROGRAM_ID, { limit: 1, commitment: "confirmed" }]
    );
    const firstSig = sigs[0]?.signature;
    if (firstSig) {
      const tx = await rpcCall<ParsedTxRpcResult | null>(rpcUrl, "getTransaction", [
        firstSig,
        { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" },
      ]);
      const payer = tx?.transaction.message.accountKeys[0]?.pubkey;
      if (payer) {
        cachedDevnetFundedPubkey = { pubkey: payer, fetchedAt: Date.now() };
        return payer;
      }
    }
  } catch {
    // Ignore and fall back
  }

  return randomPubkeyBase58();
}

export async function runDevnetSandbox(scenario: SandboxScenario): Promise<SimulateResult> {
  const cluster: ClusterId = "devnet";
  const rpcUrl = resolveRpcUrl(cluster);
  const bhRes = await rpcCall<{ value: { blockhash: string } }>(rpcUrl, "getLatestBlockhash", [
    { commitment: "confirmed" },
  ]);
  const blockhash = bhRes.value.blockhash;

  let payer: string;
  let instructions: SimpleInstructionInput[];
  let scenarioLabel: string;

  if (scenario === "memo_and_compute_budget") {
    payer = await findActiveFundedAccount(rpcUrl);
    scenarioLabel = "ComputeBudget + SPL Memo v2 (Live Devnet Pre-Flight)";
    instructions = [
      {
        programId: COMPUTE_BUDGET_PROGRAM_ID,
        accounts: [],
        data: encodeSetComputeUnitLimit(40_000),
      },
      {
        programId: COMPUTE_BUDGET_PROGRAM_ID,
        accounts: [],
        data: encodeSetComputeUnitPrice(5_000n),
      },
      {
        programId: MEMO_V2_PROGRAM_ID,
        accounts: [{ pubkey: payer, isSigner: true, isWritable: false }],
        data: new TextEncoder().encode("SolTrace Pre-Flight Devnet Verification"),
      },
    ];
  } else if (scenario === "insufficient_sol_error") {
    payer = await findActiveFundedAccount(rpcUrl);
    const recipient = randomPubkeyBase58();
    scenarioLabel = "System Program Transfer Overflow (Error Diagnosis Demo)";
    instructions = [
      {
        programId: COMPUTE_BUDGET_PROGRAM_ID,
        accounts: [],
        data: encodeSetComputeUnitLimit(20_000),
      },
      {
        programId: SYSTEM_PROGRAM_ID,
        accounts: [
          { pubkey: payer, isSigner: true, isWritable: true },
          { pubkey: recipient, isSigner: false, isWritable: true },
        ],
        data: encodeSystemTransfer(999_999_999n * BigInt(LAMPORTS_PER_SOL)),
      },
    ];
  } else {
    payer = randomPubkeyBase58();
    scenarioLabel = "Unfunded Fee Payer (AccountNotFound Diagnosis Demo)";
    instructions = [
      {
        programId: MEMO_V2_PROGRAM_ID,
        accounts: [{ pubkey: payer, isSigner: true, isWritable: false }],
        data: new TextEncoder().encode("Hello from an unfunded keypair"),
      },
    ];
  }

  const base64Transaction = buildUnsignedV0Base64(payer, blockhash, instructions);
  const result = await simulateBase64Transaction(base64Transaction, cluster, undefined, true);
  return {
    ...result,
    base64Transaction,
    scenarioLabel,
  };
}

export async function fetchLiveSamples(
  cluster: ClusterId,
  customRpcUrl?: string
): Promise<LiveSampleTx[]> {
  const rpcUrl = resolveRpcUrl(cluster, customRpcUrl);
  const sigs = await rpcCall<Array<{ signature: string; slot: number }>>(
    rpcUrl,
    "getSignaturesForAddress",
    [MEMO_V2_PROGRAM_ID, { limit: 5, commitment: "confirmed" }]
  );
  return sigs.map((item) => ({
    signature: item.signature,
    slot: item.slot,
    explorerUrl: getExplorerTxUrl(item.signature, cluster),
  }));
}
