const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map<string, number>(
  BASE58_ALPHABET.split("").map((ch, idx) => [ch, idx])
);

export function base58Encode(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  const digits: number[] = [0];
  for (let i = 0; i < bytes.length; i++) {
    let carry = bytes[i]!;
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j]! << 8;
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let leadingZeros = 0;
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) {
    leadingZeros++;
  }
  let result = "1".repeat(leadingZeros);
  if (leadingZeros < bytes.length) {
    for (let i = digits.length - 1; i >= 0; i--) {
      result += BASE58_ALPHABET[digits[i]!]!;
    }
  }
  return result;
}

export function base58Decode(str: string): Uint8Array {
  if (!str) return new Uint8Array(0);
  const bytes: number[] = [0];
  for (let i = 0; i < str.length; i++) {
    const val = BASE58_MAP.get(str[i]!);
    if (val === undefined) {
      throw new Error(`Invalid base58 character: ${str[i]}`);
    }
    let carry = val;
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j]! * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let leadingZeros = 0;
  for (let i = 0; i < str.length && str[i] === "1"; i++) {
    leadingZeros++;
  }
  const payload = leadingZeros === str.length ? [] : bytes;
  const out = new Uint8Array(leadingZeros + payload.length);
  for (let i = 0; i < payload.length; i++) {
    out[leadingZeros + i] = payload[payload.length - 1 - i]!;
  }
  return out;
}

export function randomPubkeyBase58(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base58Encode(bytes);
}

function encodeCompactU16(value: number): number[] {
  const out: number[] = [];
  let rem = value;
  while (true) {
    let elem = rem & 0x7f;
    rem >>= 7;
    if (rem === 0) {
      out.push(elem);
      break;
    }
    elem |= 0x80;
    out.push(elem);
  }
  return out;
}

function decodeCompactU16(bytes: Uint8Array, offset: number): { value: number; nextOffset: number } {
  let value = 0;
  let shift = 0;
  let pos = offset;
  while (pos < bytes.length) {
    const byte = bytes[pos++]!;
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value, nextOffset: pos };
    }
    shift += 7;
  }
  throw new Error("Truncated compact-u16 in Solana transaction.");
}

export interface CompiledWireInstruction {
  programId: string;
  accountCount: number;
  dataHex: string;
}

export interface DecodedWireTransaction {
  version: string;
  accountKeys: string[];
  instructions: CompiledWireInstruction[];
}

export function decodeWireTransaction(base64Tx: string): DecodedWireTransaction {
  const cleaned = base64Tx.trim().replace(/\s+/g, "");
  if (!cleaned) {
    throw new Error("Base64 transaction payload is empty.");
  }
  const bytes = Uint8Array.from(Buffer.from(cleaned, "base64"));
  if (bytes.length < 32) {
    throw new Error("Decoded transaction is too short to be a valid Solana transaction.");
  }

  let pos = 0;
  const sigCount = decodeCompactU16(bytes, pos);
  pos = sigCount.nextOffset + sigCount.value * 64;
  if (pos >= bytes.length) {
    throw new Error("Invalid Solana transaction: truncated signature array.");
  }

  let version = "legacy";
  const prefix = bytes[pos]!;
  if ((prefix & 0x80) !== 0) {
    version = String(prefix & 0x7f);
    pos += 1;
  }

  // Message header: 3 bytes (numRequiredSignatures, numReadonlySigned, numReadonlyUnsigned)
  pos += 3;
  if (pos >= bytes.length) {
    throw new Error("Invalid Solana transaction: truncated message header.");
  }

  const keyCount = decodeCompactU16(bytes, pos);
  pos = keyCount.nextOffset;
  const accountKeys: string[] = [];
  for (let i = 0; i < keyCount.value; i++) {
    if (pos + 32 > bytes.length) {
      throw new Error("Invalid Solana transaction: truncated account keys.");
    }
    accountKeys.push(base58Encode(bytes.subarray(pos, pos + 32)));
    pos += 32;
  }

  // Recent blockhash: 32 bytes
  pos += 32;
  if (pos > bytes.length) {
    throw new Error("Invalid Solana transaction: truncated blockhash.");
  }

  const ixCount = decodeCompactU16(bytes, pos);
  pos = ixCount.nextOffset;
  const instructions: CompiledWireInstruction[] = [];
  for (let i = 0; i < ixCount.value; i++) {
    if (pos >= bytes.length) break;
    const programIdIndex = bytes[pos++]!;
    const accCount = decodeCompactU16(bytes, pos);
    pos = accCount.nextOffset + accCount.value;
    const dataLen = decodeCompactU16(bytes, pos);
    const dataStart = dataLen.nextOffset;
    const dataEnd = Math.min(bytes.length, dataStart + dataLen.value);
    const dataHex = Buffer.from(bytes.subarray(dataStart, dataEnd)).toString("hex");
    pos = dataEnd;

    const programId = accountKeys[programIdIndex] ?? `UnknownIndex(${programIdIndex})`;
    instructions.push({
      programId,
      accountCount: accCount.value,
      dataHex,
    });
  }

  return { version, accountKeys, instructions };
}

export interface SimpleInstructionInput {
  programId: string;
  accounts: Array<{ pubkey: string; isSigner: boolean; isWritable: boolean }>;
  data: Uint8Array;
}

export function buildUnsignedV0Base64(
  payerPubkey: string,
  recentBlockhash: string,
  instructions: SimpleInstructionInput[]
): string {
  // Collect unique accounts with merged privileges
  const metaMap = new Map<string, { pubkey: string; isSigner: boolean; isWritable: boolean }>();
  metaMap.set(payerPubkey, { pubkey: payerPubkey, isSigner: true, isWritable: true });

  for (const ix of instructions) {
    for (const acc of ix.accounts) {
      const prev = metaMap.get(acc.pubkey);
      if (prev) {
        prev.isSigner = prev.isSigner || acc.isSigner;
        prev.isWritable = prev.isWritable || acc.isWritable;
      } else {
        metaMap.set(acc.pubkey, { ...acc });
      }
    }
    if (!metaMap.has(ix.programId)) {
      metaMap.set(ix.programId, { pubkey: ix.programId, isSigner: false, isWritable: false });
    }
  }

  // Sort: payer first, then writable signers, readonly signers, writable non-signers, readonly non-signers
  const all = Array.from(metaMap.values());
  const payer = all.find((a) => a.pubkey === payerPubkey)!;
  const rest = all.filter((a) => a.pubkey !== payerPubkey);
  const writableSigners = rest.filter((a) => a.isSigner && a.isWritable);
  const readonlySigners = rest.filter((a) => a.isSigner && !a.isWritable);
  const writableNonSigners = rest.filter((a) => !a.isSigner && a.isWritable);
  const readonlyNonSigners = rest.filter((a) => !a.isSigner && !a.isWritable);

  const ordered = [
    payer,
    ...writableSigners,
    ...readonlySigners,
    ...writableNonSigners,
    ...readonlyNonSigners,
  ];
  const indexByKey = new Map<string, number>(ordered.map((a, i) => [a.pubkey, i]));

  const numRequiredSignatures = 1 + writableSigners.length + readonlySigners.length;
  const numReadonlySigned = readonlySigners.length;
  const numReadonlyUnsigned = readonlyNonSigners.length;

  const out: number[] = [];

  // Signature array (zeroed 64-byte placeholders for sigVerify: false simulation)
  out.push(...encodeCompactU16(numRequiredSignatures));
  for (let i = 0; i < numRequiredSignatures * 64; i++) {
    out.push(0);
  }

  // Version 0 message prefix (0x80)
  out.push(0x80);

  // Header
  out.push(numRequiredSignatures, numReadonlySigned, numReadonlyUnsigned);

  // Static account keys
  out.push(...encodeCompactU16(ordered.length));
  for (const acc of ordered) {
    const keyBytes = base58Decode(acc.pubkey);
    if (keyBytes.length !== 32) {
      throw new Error(`Expected 32-byte public key, got ${keyBytes.length} for ${acc.pubkey}`);
    }
    out.push(...keyBytes);
  }

  // Recent blockhash
  const bhBytes = base58Decode(recentBlockhash);
  if (bhBytes.length !== 32) {
    throw new Error("Invalid recentBlockhash length.");
  }
  out.push(...bhBytes);

  // Compiled instructions
  out.push(...encodeCompactU16(instructions.length));
  for (const ix of instructions) {
    out.push(indexByKey.get(ix.programId)!);
    out.push(...encodeCompactU16(ix.accounts.length));
    for (const acc of ix.accounts) {
      out.push(indexByKey.get(acc.pubkey)!);
    }
    out.push(...encodeCompactU16(ix.data.length));
    out.push(...ix.data);
  }

  // Address table lookups (0)
  out.push(0);

  return Buffer.from(out).toString("base64");
}

// Helper instruction builders
export function encodeSetComputeUnitLimit(units: number): Uint8Array {
  const buf = new Uint8Array(5);
  buf[0] = 2; // ComputeBudgetInstruction::SetComputeUnitLimit
  new DataView(buf.buffer).setUint32(1, units, true);
  return buf;
}

export function encodeSetComputeUnitPrice(microLamports: bigint): Uint8Array {
  const buf = new Uint8Array(9);
  buf[0] = 3; // ComputeBudgetInstruction::SetComputeUnitPrice
  new DataView(buf.buffer).setBigUint64(1, microLamports, true);
  return buf;
}

export function encodeSystemTransfer(lamports: bigint): Uint8Array {
  const buf = new Uint8Array(12);
  const view = new DataView(buf.buffer);
  view.setUint32(0, 2, true); // SystemInstruction::Transfer
  view.setBigUint64(4, lamports, true);
  return buf;
}
