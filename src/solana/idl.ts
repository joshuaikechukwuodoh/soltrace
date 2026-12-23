import { createHash } from "node:crypto";

export interface AnchorIdlInstruction {
  name: string;
  discriminator?: number[];
  accounts?: Array<{ name: string }>;
}

export interface AnchorIdlError {
  code: number;
  name: string;
  msg?: string;
}

export interface AnchorIdl {
  name?: string;
  metadata?: { name?: string; version?: string };
  address?: string;
  instructions?: AnchorIdlInstruction[];
  errors?: AnchorIdlError[];
}

export interface ParsedAnchorIdl {
  programName: string;
  programAddress?: string;
  instructionByDiscHex: Map<string, { name: string; accounts: string[] }>;
  errorByCode: Map<number, { name: string; msg: string }>;
  instructionCount: number;
  errorCount: number;
}

function toSnakeCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[-\s]+/g, "_")
    .toLowerCase();
}

export function computeAnchorDiscriminatorHex(instructionName: string): string {
  const snake = toSnakeCase(instructionName);
  const hash = createHash("sha256").update(`global:${snake}`).digest();
  return Buffer.from(hash.subarray(0, 8)).toString("hex");
}

export function parseAnchorIdl(raw: unknown): ParsedAnchorIdl {
  let obj: AnchorIdl;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw) as AnchorIdl;
    } catch {
      throw new Error("Invalid Anchor IDL JSON: could not parse JSON.");
    }
  } else if (raw && typeof raw === "object") {
    obj = raw as AnchorIdl;
  } else {
    throw new Error("Anchor IDL must be a JSON object or JSON string.");
  }

  const programName = obj.metadata?.name || obj.name || "Anchor Program";
  const instructionByDiscHex = new Map<string, { name: string; accounts: string[] }>();

  for (const ix of obj.instructions ?? []) {
    if (!ix || typeof ix.name !== "string") continue;
    const discHex =
      Array.isArray(ix.discriminator) && ix.discriminator.length === 8
        ? Buffer.from(ix.discriminator).toString("hex")
        : computeAnchorDiscriminatorHex(ix.name);
    instructionByDiscHex.set(discHex, {
      name: ix.name,
      accounts: (ix.accounts ?? []).map((a) => a.name).filter(Boolean),
    });
  }

  const errorByCode = new Map<number, { name: string; msg: string }>();
  for (const err of obj.errors ?? []) {
    if (!err || typeof err.code !== "number" || typeof err.name !== "string") continue;
    errorByCode.set(err.code, {
      name: err.name,
      msg: err.msg || `Custom Anchor error ${err.name} (${err.code}).`,
    });
  }

  return {
    programName,
    programAddress: typeof obj.address === "string" ? obj.address : undefined,
    instructionByDiscHex,
    errorByCode,
    instructionCount: instructionByDiscHex.size,
    errorCount: errorByCode.size,
  };
}

export interface IdlDecodeReport {
  programName: string;
  programAddress?: string;
  instructionCount: number;
  errorCount: number;
  matchedInstructions: Array<{
    instructionIndex: number;
    anchorName: string;
    discriminatorHex: string;
    expectedAccounts: string[];
  }>;
  matchedError: {
    code: number;
    name: string;
    msg: string;
  } | null;
}

export function matchIdlAgainstData(
  idl: ParsedAnchorIdl,
  instructionDataHexList: Array<{ index: number; dataHex: string }>,
  customErrorCode?: number
): IdlDecodeReport {
  const matchedInstructions: IdlDecodeReport["matchedInstructions"] = [];

  for (const item of instructionDataHexList) {
    if (item.dataHex.length < 16) continue;
    const discHex = item.dataHex.slice(0, 16).toLowerCase();
    const match = idl.instructionByDiscHex.get(discHex);
    if (match) {
      matchedInstructions.push({
        instructionIndex: item.index,
        anchorName: match.name,
        discriminatorHex: discHex,
        expectedAccounts: match.accounts,
      });
    }
  }

  let matchedError: IdlDecodeReport["matchedError"] = null;
  if (typeof customErrorCode === "number") {
    const err = idl.errorByCode.get(customErrorCode);
    if (err) {
      matchedError = {
        code: customErrorCode,
        name: err.name,
        msg: err.msg,
      };
    }
  }

  return {
    programName: idl.programName,
    programAddress: idl.programAddress,
    instructionCount: idl.instructionCount,
    errorCount: idl.errorCount,
    matchedInstructions,
    matchedError,
  };
}

export const SAMPLE_ANCHOR_IDL: AnchorIdl = {
  address: "Escrow1111111111111111111111111111111111111",
  metadata: { name: "soltrace_escrow_demo", version: "0.1.0" },
  instructions: [
    {
      name: "initialize_escrow",
      accounts: [{ name: "maker" }, { name: "escrow_pda" }, { name: "mint_a" }, { name: "system_program" }],
    },
    {
      name: "release_funds",
      accounts: [{ name: "maker" }, { name: "taker" }, { name: "escrow_pda" }, { name: "token_program" }],
    },
  ],
  errors: [
    { code: 6000, name: "EscrowAlreadyFunded", msg: "This escrow vault has already been funded." },
    { code: 6001, name: "DeadlineExpired", msg: "The escrow release deadline has already passed." },
    { code: 6002, name: "UnauthorizedSigner", msg: "Only the designated maker or arbiter can release funds." },
  ],
};
