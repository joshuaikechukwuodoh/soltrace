import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app.js";
import { analyzeComputeOptimization } from "../src/solana/advisor.js";
import { decodeSolanaError } from "../src/solana/errors.js";
import { computeAnchorDiscriminatorHex, parseAnchorIdl, SAMPLE_ANCHOR_IDL } from "../src/solana/idl.js";
import { parseExecutionLogs } from "../src/solana/logs.js";
import { resolveRpcUrl } from "../src/solana/clusters.js";
import { base58Decode, base58Encode } from "../src/solana/wire.js";

describe("parseExecutionLogs", () => {
  test("parses nested CPI calls and computes top-level CU without double counting", () => {
    const logs = [
      "Program ComputeBudget111111111111111111111111111111 invoke [1]",
      "Program ComputeBudget111111111111111111111111111111 success",
      "Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 invoke [1]",
      "Program log: Instruction: Route",
      "Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [2]",
      "Program log: Instruction: Transfer",
      "Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA consumed 4645 of 195000 compute units",
      "Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA success",
      "Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 consumed 42100 of 200000 compute units",
      "Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 success",
    ];

    const trace = parseExecutionLogs(logs);
    expect(trace.invocations).toHaveLength(2);
    expect(trace.maxDepth).toBe(2);
    expect(trace.totalComputeUnitsFromLogs).toBe(42100);
    expect(trace.invocations[1]?.programName).toBe("Jupiter v6 Aggregator");
    expect(trace.invocations[1]?.children).toHaveLength(1);
    expect(trace.invocations[1]?.children[0]?.programName).toBe("SPL Token");
    expect(trace.invocations[1]?.children[0]?.computeUnitsConsumed).toBe(4645);
  });

  test("records failed program status and error message", () => {
    const logs = [
      "Program 11111111111111111111111111111111 invoke [1]",
      "Transfer: insufficient lamports 1000, need 999999999",
      "Program 11111111111111111111111111111111 failed: custom program error: 0x1",
    ];

    const trace = parseExecutionLogs(logs);
    expect(trace.invocations[0]?.status).toBe("failed");
    expect(trace.invocations[0]?.errorMessage).toBe("custom program error: 0x1");
  });
});

describe("decodeSolanaError", () => {
  test("decodes top-level AccountNotFound runtime error", () => {
    const diag = decodeSolanaError("AccountNotFound");
    expect(diag?.code).toBe("AccountNotFound");
    expect(diag?.title).toContain("Fee Payer");
  });

  test("decodes System Program custom error 0x1", () => {
    const diag = decodeSolanaError(
      { InstructionError: [0, { Custom: 1 }] },
      [],
      ["11111111111111111111111111111111"]
    );
    expect(diag?.code).toBe("System:0x1 (1)");
    expect(diag?.title).toContain("Insufficient Lamports");
  });

  test("decodes Anchor log error with ConstraintSeeds", () => {
    const diag = decodeSolanaError(
      { InstructionError: [0, { Custom: 2006 }] },
      [
        "Program log: AnchorError caused by account: vault. Error Code: ConstraintSeeds. Error Number: 2006. Error Message: A seeds constraint was violated.",
      ],
      ["CustomProg111111111111111111111111111111111"]
    );
    expect(diag?.title).toContain("ConstraintSeeds");
    expect(diag?.suggestion).toContain("PDA");
  });
});

describe("resolveRpcUrl", () => {
  test("allows https and localhost, rejects plain http remote URLs", () => {
    expect(resolveRpcUrl("devnet")).toBe("https://api.devnet.solana.com");
    expect(resolveRpcUrl("devnet", "http://localhost:8899")).toBe("http://localhost:8899/");
    expect(() => resolveRpcUrl("devnet", "http://evil.example.com")).toThrow();
  });
});

describe("HTTP routes", () => {
  const app = createApp();

  test("GET /api/health returns service info", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; service: string };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("soltrace");
  });

  test("GET / serves the HTML frontend", async () => {
    const res = await app.request("/");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("SolTrace");
  });

  test("POST /api/inspect rejects missing signature with 400", async () => {
    const res = await app.request("/api/inspect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cluster: "devnet" }),
    });
    expect(res.status).toBe(400);
  });

  test("POST /api/sandbox rejects unknown scenario with 400", async () => {
    const res = await app.request("/api/sandbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenario: "not_a_real_scenario" }),
    });
    expect(res.status).toBe(400);
  });

  test("GET /api/idl/sample returns sample escrow IDL and discriminators", async () => {
    const res = await app.request("/api/idl/sample");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { sampleErrorCode: number; sampleInstructions: Array<{ name: string; discriminatorHex: string }> };
    };
    expect(body.data.sampleErrorCode).toBe(6002);
    expect(body.data.sampleInstructions).toHaveLength(2);
    expect(body.data.sampleInstructions[0]?.discriminatorHex).toHaveLength(16);
  });

  test("POST /api/idl/decode decodes custom Anchor error code 6002", async () => {
    const res = await app.request("/api/idl/decode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idl: SAMPLE_ANCHOR_IDL, errorCode: "0x1772" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { matchedError: { code: number; name: string; msg: string } | null };
    };
    expect(body.data.matchedError?.code).toBe(6002);
    expect(body.data.matchedError?.name).toBe("UnauthorizedSigner");
  });
});

describe("SolTrace v2 wire codec, IDL, and CU advisor", () => {
  test("base58 round-trips all-zero System Program pubkey cleanly", () => {
    const systemId = "11111111111111111111111111111111";
    const decoded = base58Decode(systemId);
    expect(decoded).toHaveLength(32);
    expect(base58Encode(decoded)).toBe(systemId);
  });

  test("computes deterministic 8-byte Anchor discriminators", () => {
    const parsed = parseAnchorIdl(SAMPLE_ANCHOR_IDL);
    const expected = computeAnchorDiscriminatorHex("initialize_escrow");
    expect(parsed.instructionByDiscHex.get(expected)?.name).toBe("initialize_escrow");
  });

  test("recommends SetComputeUnitLimit when ComputeBudget is missing", () => {
    const tips = analyzeComputeOptimization({
      computeUnitsConsumed: 25_000,
      version: "0",
      status: "success",
      instructions: [
        {
          index: 0,
          programId: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
          programName: "SPL Memo v2",
          category: "spl",
          parsedType: null,
          parsedInfo: null,
          accountCount: 1,
        },
      ],
      trace: {
        invocations: [],
        programCompute: [],
        totalComputeUnitsFromLogs: 25_000,
        maxDepth: 1,
        rawLogCount: 3,
      },
    });
    expect(tips.some((t) => t.title.includes("Missing ComputeBudget"))).toBe(true);
  });
});
