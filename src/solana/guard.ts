import { base58Encode, buildUnsignedV0Base64, encodeSystemTransfer } from "./wire.js";
import { getProgramInfo } from "./programs.js";

const SYSTEM = "11111111111111111111111111111111";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const BUDGET = "ComputeBudget111111111111111111111111111111";
const MAX_TX_BYTES = 1232;

type Severity = "review" | "block";
interface Finding { severity: Severity; code: string; instruction: number | null; message: string }
interface WireIx { program: string; accounts: number[]; data: Buffer }

// Strict, bounded parsing for an offline policy check; unlike a best-effort
// debugger, a signing gate must reject truncated and unsupported input.
function parseTransaction(input: string) {
  const clean = input.trim().replace(/\s/g, "");
  if (!clean || clean.length > Math.ceil(MAX_TX_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) throw new Error("Invalid or oversized base64 transaction.");
  const bytes = Buffer.from(clean, "base64");
  if (bytes.length > MAX_TX_BYTES || bytes.toString("base64").replace(/=+$/, "") !== clean.replace(/=+$/, "")) throw new Error("Invalid base64 encoding.");
  let pos = 0;
  function take(n: number) {
    if (!Number.isInteger(n) || n < 0 || pos + n > bytes.length) throw new Error("Truncated transaction.");
    const part = bytes.subarray(pos, pos + n); pos += n; return part;
  }
  const byte = () => take(1)[0]!;
  function compact() {
    let value = 0;
    for (let i = 0; i < 3; i++) {
      const b = byte();
      if (i === 2 && b > 3) throw new Error("Invalid compact-u16.");
      value |= (b & 127) << (7 * i);
      if (!(b & 128)) {
        if (i && b === 0) throw new Error("Noncanonical compact-u16.");
        return value;
      }
    }
    throw new Error("Invalid compact-u16.");
  }
  const signatures = compact();
  const sigBytes = take(signatures * 64);
  if (pos >= bytes.length) throw new Error("Missing transaction message.");
  const version = bytes[pos]! & 128 ? byte() & 127 : "legacy";
  if (version !== "legacy" && version !== 0) throw new Error("Unsupported transaction version; only legacy and v0 are checked.");
  const required = byte(), readonlySigned = byte(), readonlyUnsigned = byte();
  const count = compact();
  if (!required || signatures !== required || required > count || readonlySigned >= required || readonlyUnsigned > count-required || count > 256) throw new Error("Invalid message header or signature count.");
  const keys = Array.from({length: count}, () => base58Encode(take(32)));
  if (new Set(keys).size !== count) throw new Error("Duplicate static account keys.");
  take(32); // recent blockhash
  const ixCount = compact();
  const instructions: WireIx[] = [];
  for (let i = 0; i < ixCount; i++) {
    const program = byte();
    if (program >= count || program === 0) throw new Error("Invalid program account index.");
    const accounts = Array.from(take(compact()));
    const data = take(compact());
    instructions.push({program:keys[program]!, accounts, data});
  }
  let lookups = 0, loaded = 0;
  if (version === 0) {
    lookups = compact();
    for (let i = 0; i < lookups; i++) {
      take(32);
      const writable = compact(); take(writable);
      const readonly = compact(); take(readonly);
      if (!writable && !readonly) throw new Error("Empty lookup table entry.");
      loaded += writable + readonly;
    }
  }
  if (pos !== bytes.length || count + loaded > 256 || instructions.some(ix => ix.accounts.some(a => a >= count + loaded))) throw new Error("Invalid trailing bytes or account index.");
  return {version, keys, required, signaturesPresent: Array.from({length:required}, (_,i) => sigBytes.subarray(i*64,(i+1)*64).some(b=>b!==0)).filter(Boolean).length, lookups, instructions};
}

export function guardTransaction(transaction: string, maxTransferSol: string = "0.1") {
  if (!/^\d{1,10}(?:\.\d{1,9})?$/.test(maxTransferSol)) throw new Error("SOL transfer limit must be a nonnegative decimal with at most 9 decimal places.");
  const [whole, fraction = ""] = maxTransferSol.split(".");
  const limit = BigInt(whole!) * 1_000_000_000n + BigInt(fraction.padEnd(9,"0"));
  const tx = parseTransaction(transaction);
  const findings: Finding[] = [];
  const add = (severity: Severity, code: string, instruction: number | null, message: string) => findings.push({severity, code, instruction, message});
  let total = 0n;
  if (tx.lookups) add("review", "UNRESOLVED_LOOKUPS", null, "Address lookup tables are not resolved offline. Review every loaded account using a trusted RPC before signing.");
  const instructions = tx.instructions.map((ix, index) => {
    const name = getProgramInfo(ix.program).name;
    const data = ix.data;
    let action = "Unreviewed instruction";
    if (ix.program === SYSTEM && data.length === 12 && data.readUInt32LE(0) === 2 && ix.accounts.length >= 2) {
      const amount = data.readBigUInt64LE(4); total += amount;
      action = "System SOL transfer";
      add("review", "SOL_TRANSFER", index, `Transfers ${amount} lamports to ${tx.keys[ix.accounts[1]!] ?? "an unresolved lookup-table account"}. Verify the recipient.`);
    } else if (ix.program === TOKEN || ix.program === TOKEN_2022) {
      const sensitive: Record<number,string> = {4:"Approve delegate",6:"Set authority",8:"Burn tokens",9:"Close token account",13:"Approve checked",15:"Burn checked"};
      const op = data[0];
      if (op !== undefined && sensitive[op]) {
        action = sensitive[op]!;
        add("block", "TOKEN_SENSITIVE", index, `${action}: this default policy blocks sensitive token permission or destructive operations.`);
      } else {
        action = "Token operation";
        add("review", "TOKEN_REVIEW", index, "Token instruction requires manual verification of assets, amounts, accounts and extensions.");
      }
    } else if (ix.program === MEMO && ix.accounts.length === 0) {
      action = "Memo (no accounts)";
    } else if (ix.program === BUDGET && data.length === 5 && data[0] === 2) {
      action = `Compute unit limit: ${data.readUInt32LE(1)}`;
      add("review", "COMPUTE_LIMIT", index, "Compute unit limit can affect the priority fee; check it against the price.");
    } else if (ix.program === BUDGET && data.length === 9 && data[0] === 3) {
      action = `Compute price: ${data.readBigUInt64LE(1)} micro-lamports/CU`;
      add("review", "COMPUTE_PRICE", index, "A priority-fee price is set; check the estimated fee before signing.");
    } else {
      add("review", "UNREVIEWED_PROGRAM", index, `${name}: this operation is not decoded by the guard. It may have additional effects, including CPI.`);
    }
    return {index, programId:ix.program, programName:name, action, accounts:ix.accounts.map(a=>tx.keys[a] ?? `Lookup account #${a}`)};
  });
  if (total > limit) add("block", "TRANSFER_LIMIT", null, `Total explicit SOL transfers (${total} lamports) exceed the configured cap (${limit} lamports).`);
  if (!instructions.length) add("review", "EMPTY_MESSAGE", null, "No instructions were found; verify transaction intent and fees.");
  return {
    verdict: findings.some(f=>f.severity==="block") ? "BLOCK" : findings.length ? "REVIEW" : "NO_FLAGS",
    version: tx.version,feePayer:tx.keys[0], requiredSignatures:tx.required, signaturesPresent:tx.signaturesPresent,
    lookupTables:tx.lookups, totalExplicitTransferLamports:total.toString(), transferLimitLamports:limit.toString(), findings,instructions,
    limitations:"Static check only, not a safety guarantee. Signatures are not verified; fees, account state, mint details, CPI, lookup table contents and runtime effects are not fully assessed. Never sign solely on this result. No RPC, wallet connection or broadcasting is performed."
  };
}

export function guardDemo(scenario: "memo" | "transfer" | "approval") {
  const key = (n:number) => base58Encode(new Uint8Array(32).fill(n));
  const payer = key(1), recipient = key(2), blockhash = key(3);
  const signer = {pubkey:payer,isSigner:true,isWritable:true};
  const destination = {pubkey:recipient,isSigner:false,isWritable:true};
  const approval = Buffer.alloc(9); approval[0]=4; approval.writeBigUInt64LE(1_000_000n,1);
  const instructions = scenario === "memo" ? [{programId:MEMO,accounts:[],data:Buffer.from("SolTrace offline demo")}]
    : scenario === "transfer" ? [{programId:SYSTEM,accounts:[signer,destination],data:encodeSystemTransfer(1_000_000_000n)}]
    : [{programId:TOKEN,accounts:[destination,{pubkey:key(4),isSigner:false,isWritable:false},signer],data:approval}];
  return buildUnsignedV0Base64(payer,blockhash,instructions);
}
