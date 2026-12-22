import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { ClusterId, getExplorerTxUrl, resolveRpcUrl } from "./clusters.js";
import { decodeSolanaError, ErrorDiagnosis } from "./errors.js";
import { ParsedLogTrace, parseExecutionLogs } from "./logs.js";
import { getProgramInfo } from "./programs.js";

const MEMO_V2_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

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

function createConnection(cluster: ClusterId, customRpcUrl?: string): Connection {
  const rpcUrl = resolveRpcUrl(cluster, customRpcUrl);
  return new Connection(rpcUrl, "confirmed");
}

function lamportsToSol(lamports: number): number {
  return Math.round((lamports / LAMPORTS_PER_SOL) * 1e9) / 1e9;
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

  const connection = createConnection(cluster, customRpcUrl);
  const tx = await connection.getParsedTransaction(trimmed, {
    maxSupportedTransactionVersion: 0,
    commitment: "confirmed",
  });

  if (!tx || !tx.meta) {
    throw new Error(
      `Transaction not found on ${cluster}. Verify the signature and selected cluster (Devnet vs. Mainnet-Beta).`
    );
  }

  const accountKeys = tx.transaction.message.accountKeys;
  const instructions: DecodedInstruction[] = tx.transaction.message.instructions.map((ix, index) => {
    const programId = ix.programId.toBase58();
    const info = getProgramInfo(programId);
    if ("parsed" in ix && ix.parsed && typeof ix.parsed === "object") {
      const parsedObj = ix.parsed as { type?: string; info?: Record<string, unknown> };
      return {
        index,
        programId,
        programName: info.name,
        category: info.category,
        parsedType: parsedObj.type ?? null,
        parsedInfo: parsedObj.info ?? null,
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
      accountCount: "accounts" in ix ? ix.accounts.length : 0,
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
        address: key.pubkey.toBase58(),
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

  return {
    mode: "inspect",
    signature: trimmed,
    cluster,
    explorerUrl: getExplorerTxUrl(trimmed, cluster),
    slot: tx.slot,
    blockTime: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
    version: tx.version === undefined ? "legacy" : String(tx.version),
    status: tx.meta.err ? "failed" : "success",
    feeLamports: tx.meta.fee,
    feeSol: lamportsToSol(tx.meta.fee),
    computeUnitsConsumed: tx.meta.computeUnitsConsumed ?? trace.totalComputeUnitsFromLogs,
    instructions,
    solDiffs,
    tokenDiffs,
    trace,
    errorDiagnosis,
    rawLogs,
  };
}

function deserializeBase64Transaction(base64Tx: string): {
  tx: VersionedTransaction;
  version: string;
  instructions: DecodedInstruction[];
} {
  const cleaned = base64Tx.trim().replace(/\s+/g, "");
  if (!cleaned) {
    throw new Error("Base64 transaction payload is empty.");
  }

  const bytes = Buffer.from(cleaned, "base64");
  if (bytes.length < 32) {
    throw new Error("Decoded transaction is too short to be a valid Solana transaction.");
  }

  try {
    const versioned = VersionedTransaction.deserialize(bytes);
    const staticKeys = versioned.message.staticAccountKeys;
    const instructions: DecodedInstruction[] = versioned.message.compiledInstructions.map(
      (ix, index) => {
        const programKey = staticKeys[ix.programIdIndex];
        const programId = programKey ? programKey.toBase58() : `UnknownIndex(${ix.programIdIndex})`;
        const info = getProgramInfo(programId);
        return {
          index,
          programId,
          programName: info.name,
          category: info.category,
          parsedType: null,
          parsedInfo: null,
          accountCount: ix.accountKeyIndexes.length,
        };
      }
    );
    return {
      tx: versioned,
      version: String(versioned.version),
      instructions,
    };
  } catch {
    // Fallback for legacy Transaction wire format
    const legacy = Transaction.from(bytes);
    const message = legacy.compileMessage();
    const versioned = new VersionedTransaction(message, legacy.signatures.map((s) => s.signature ?? new Uint8Array(64)));
    const instructions: DecodedInstruction[] = legacy.instructions.map((ix, index) => {
      const programId = ix.programId.toBase58();
      const info = getProgramInfo(programId);
      return {
        index,
        programId,
        programName: info.name,
        category: info.category,
        parsedType: null,
        parsedInfo: null,
        accountCount: ix.keys.length,
      };
    });
    return {
      tx: versioned,
      version: "legacy",
      instructions,
    };
  }
}

export async function simulateBase64Transaction(
  base64Tx: string,
  cluster: ClusterId,
  customRpcUrl?: string,
  replaceRecentBlockhash = true
): Promise<SimulateResult> {
  const { tx, version, instructions } = deserializeBase64Transaction(base64Tx);
  const connection = createConnection(cluster, customRpcUrl);

  const sim = await connection.simulateTransaction(tx, {
    sigVerify: false,
    replaceRecentBlockhash,
  });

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

  return {
    mode: "simulate",
    cluster,
    version,
    status: sim.value.err ? "failed" : "success",
    computeUnitsConsumed: sim.value.unitsConsumed ?? trace.totalComputeUnitsFromLogs,
    instructions,
    trace,
    errorDiagnosis,
    rawLogs,
    returnData,
  };
}

let cachedDevnetFundedPubkey: { pubkey: PublicKey; fetchedAt: number } | null = null;

async function findActiveFundedAccount(connection: Connection): Promise<PublicKey> {
  if (cachedDevnetFundedPubkey && Date.now() - cachedDevnetFundedPubkey.fetchedAt < 10 * 60 * 1000) {
    return cachedDevnetFundedPubkey.pubkey;
  }

  // Fetch a recent confirmed Memo v2 tx and read its fee payer (guaranteed funded System-owned account)
  try {
    const sigs = await connection.getSignaturesForAddress(MEMO_V2_PROGRAM_ID, { limit: 1 }, "confirmed");
    const firstSig = sigs[0]?.signature;
    if (firstSig) {
      const tx = await connection.getParsedTransaction(firstSig, {
        maxSupportedTransactionVersion: 0,
        commitment: "confirmed",
      });
      const payer = tx?.transaction.message.accountKeys[0]?.pubkey;
      if (payer) {
        cachedDevnetFundedPubkey = { pubkey: payer, fetchedAt: Date.now() };
        return payer;
      }
    }
  } catch {
    // Ignore and fall back
  }

  return Keypair.generate().publicKey;
}

export async function runDevnetSandbox(scenario: SandboxScenario): Promise<SimulateResult> {
  const cluster: ClusterId = "devnet";
  const connection = createConnection(cluster);
  const { blockhash } = await connection.getLatestBlockhash("confirmed");

  let payer: PublicKey;
  let instructions: TransactionInstruction[];
  let scenarioLabel: string;

  if (scenario === "memo_and_compute_budget") {
    payer = await findActiveFundedAccount(connection);
    scenarioLabel = "ComputeBudget + SPL Memo v2 (Live Devnet Pre-Flight)";
    instructions = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 40_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 5_000 }),
      new TransactionInstruction({
        programId: MEMO_V2_PROGRAM_ID,
        keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
        data: Buffer.from("SolTrace Pre-Flight Devnet Verification", "utf8"),
      }),
    ];
  } else if (scenario === "insufficient_sol_error") {
    payer = await findActiveFundedAccount(connection);
    const recipient = Keypair.generate().publicKey;
    scenarioLabel = "System Program Transfer Overflow (Error Diagnosis Demo)";
    instructions = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 20_000 }),
      SystemProgram.transfer({
        fromPubkey: payer,
        toPubkey: recipient,
        lamports: 999_999_999 * LAMPORTS_PER_SOL,
      }),
    ];
  } else {
    payer = Keypair.generate().publicKey;
    scenarioLabel = "Unfunded Fee Payer (AccountNotFound Diagnosis Demo)";
    instructions = [
      new TransactionInstruction({
        programId: MEMO_V2_PROGRAM_ID,
        keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
        data: Buffer.from("Hello from an unfunded keypair", "utf8"),
      }),
    ];
  }

  const messageV0 = new TransactionMessage({
    payerKey: payer,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message();

  const vtx = new VersionedTransaction(messageV0);
  const base64Transaction = Buffer.from(vtx.serialize()).toString("base64");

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
  const connection = createConnection(cluster, customRpcUrl);
  const sigs = await connection.getSignaturesForAddress(MEMO_V2_PROGRAM_ID, { limit: 5 }, "confirmed");
  return sigs.map((item) => ({
    signature: item.signature,
    slot: item.slot,
    explorerUrl: getExplorerTxUrl(item.signature, cluster),
  }));
}
