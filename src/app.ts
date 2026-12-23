import { Hono } from "hono";
import { CLUSTERS, ClusterId, isClusterId } from "./solana/clusters.js";
import {
  fetchLiveSamples,
  inspectTransaction,
  runDevnetSandbox,
  SandboxScenario,
  simulateBase64Transaction,
} from "./solana/analyzer.js";
import {
  computeAnchorDiscriminatorHex,
  matchIdlAgainstData,
  parseAnchorIdl,
  SAMPLE_ANCHOR_IDL,
} from "./solana/idl.js";
import { decodeWireTransaction } from "./solana/wire.js";
import { guardDemo, guardTransaction } from "./solana/guard.js";
import { APP_JS, INDEX_HTML, STYLES_CSS } from "./ui.js";

function parseCluster(value: unknown): ClusterId {
  if (typeof value === "string" && isClusterId(value)) {
    return value;
  }
  return "devnet";
}

export function createApp() {
  const app = new Hono();

  app.get("/api/health", (c) =>
    c.json({
      status: "ok",
      service: "soltrace",
      version: "0.3.0",
      clusters: Object.values(CLUSTERS).map(({ id, label }) => ({ id, label })),
    })
  );

  app.post("/api/guard", async (c) => {
    try {
      const body = await c.req.json();
      if (!body || typeof body.transaction !== "string") throw new Error("Field `transaction` (base64) is required.");
      if (body.maxTransferSol !== undefined && typeof body.maxTransferSol !== "string") throw new Error("Field `maxTransferSol` must be a decimal string.");
      return c.json({data:guardTransaction(body.transaction,body.maxTransferSol)});
    } catch (error) {
      return c.json({error:{message:error instanceof Error ? error.message : "Unable to check transaction."}},400);
    }
  });

  app.get("/api/guard/demo/:scenario", (c) => {
    const scenario = c.req.param("scenario");
    if (scenario !== "memo" && scenario !== "transfer" && scenario !== "approval") return c.json({error:{message:"Unknown demo."}},400);
    return c.json({data:{transaction:guardDemo(scenario)}});
  });

  app.get("/api/samples", async (c) => {
    const cluster = parseCluster(c.req.query("cluster"));
    const customRpcUrl = c.req.query("rpcUrl");
    try {
      const samples = await fetchLiveSamples(cluster, customRpcUrl);
      return c.json({ data: samples });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to fetch live cluster samples.";
      return c.json({ error: { message } }, 502);
    }
  });

  app.post("/api/inspect", async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ error: { message: "Invalid JSON request body." } }, 400);
    }

    const signature = typeof body.signature === "string" ? body.signature.trim() : "";
    if (!signature) {
      return c.json({ error: { message: "Field `signature` is required." } }, 400);
    }

    const cluster = parseCluster(body.cluster);
    const customRpcUrl = typeof body.rpcUrl === "string" ? body.rpcUrl : undefined;

    try {
      const result = await inspectTransaction(signature, cluster, customRpcUrl);
      return c.json({ data: result });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to inspect transaction.";
      const status = message.includes("not found") ? 404 : message.includes("Invalid") ? 400 : 502;
      return c.json({ error: { message } }, status);
    }
  });

  app.post("/api/simulate", async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ error: { message: "Invalid JSON request body." } }, 400);
    }

    const base64Tx = typeof body.transaction === "string" ? body.transaction.trim() : "";
    if (!base64Tx) {
      return c.json({ error: { message: "Field `transaction` (base64) is required." } }, 400);
    }

    const cluster = parseCluster(body.cluster);
    const customRpcUrl = typeof body.rpcUrl === "string" ? body.rpcUrl : undefined;
    const replaceRecentBlockhash =
      typeof body.replaceRecentBlockhash === "boolean" ? body.replaceRecentBlockhash : true;

    try {
      const result = await simulateBase64Transaction(
        base64Tx,
        cluster,
        customRpcUrl,
        replaceRecentBlockhash
      );
      return c.json({ data: result });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to simulate transaction.";
      const status =
        message.includes("Invalid") || message.includes("empty") || message.includes("short")
          ? 400
          : 502;
      return c.json({ error: { message } }, status);
    }
  });

  app.post("/api/sandbox", async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ error: { message: "Invalid JSON request body." } }, 400);
    }

    const scenario = body.scenario;
    if (
      scenario !== "memo_and_compute_budget" &&
      scenario !== "insufficient_sol_error" &&
      scenario !== "unfunded_fee_payer"
    ) {
      return c.json(
        {
          error: {
            message:
              "Invalid `scenario`. Expected one of: memo_and_compute_budget, insufficient_sol_error, unfunded_fee_payer.",
          },
        },
        400
      );
    }

    try {
      const result = await runDevnetSandbox(scenario as SandboxScenario);
      return c.json({ data: result });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Sandbox simulation failed.";
      return c.json({ error: { message } }, 502);
    }
  });

  app.get("/api/idl/sample", (c) => {
    const sampleInstructions = (SAMPLE_ANCHOR_IDL.instructions ?? []).map((ix) => ({
      name: ix.name,
      discriminatorHex: computeAnchorDiscriminatorHex(ix.name),
      accounts: (ix.accounts ?? []).map((a) => a.name),
    }));
    return c.json({
      data: {
        idl: SAMPLE_ANCHOR_IDL,
        sampleErrorCode: 6002,
        sampleInstructions,
      },
    });
  });

  app.post("/api/idl/decode", async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ error: { message: "Invalid JSON request body." } }, 400);
    }

    if (!body.idl) {
      return c.json({ error: { message: "Field `idl` (JSON object or string) is required." } }, 400);
    }

    try {
      const parsedIdl = parseAnchorIdl(body.idl);
      let ixDataList: Array<{ index: number; dataHex: string }> = [];

      if (typeof body.transaction === "string" && body.transaction.trim()) {
        const decoded = decodeWireTransaction(body.transaction);
        ixDataList = decoded.instructions.map((ix, index) => ({
          index,
          dataHex: ix.dataHex,
        }));
      }

      const rawErrCode = body.errorCode;
      const customErrorCode =
        typeof rawErrCode === "number"
          ? rawErrCode
          : typeof rawErrCode === "string" && rawErrCode.trim()
            ? rawErrCode.trim().startsWith("0x")
              ? parseInt(rawErrCode.trim(), 16)
              : Number(rawErrCode.trim())
            : undefined;

      const report = matchIdlAgainstData(
        parsedIdl,
        ixDataList,
        Number.isFinite(customErrorCode) ? customErrorCode : undefined
      );

      const allInstructions = Array.from(parsedIdl.instructionByDiscHex.entries()).map(
        ([discriminatorHex, info]) => ({
          name: info.name,
          discriminatorHex,
          accounts: info.accounts,
        })
      );

      const allErrors = Array.from(parsedIdl.errorByCode.entries()).map(([code, info]) => ({
        code,
        hex: `0x${code.toString(16)}`,
        name: info.name,
        msg: info.msg,
      }));

      return c.json({
        data: {
          ...report,
          allInstructions,
          allErrors,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to decode Anchor IDL.";
      return c.json({ error: { message } }, 400);
    }
  });

  // Frontend assets (bundled in-memory — zero filesystem dependency on Vercel/serverless)
  app.get("/", (c) => c.html(INDEX_HTML));
  app.get("/styles.css", (c) => {
    c.header("Content-Type", "text/css; charset=utf-8");
    return c.body(STYLES_CSS);
  });
  app.get("/app.js", (c) => {
    c.header("Content-Type", "application/javascript; charset=utf-8");
    return c.body(APP_JS);
  });
  app.get("/favicon.ico", (c) => c.body(null, 204));

  app.onError((err, c) => {
    console.error("SolTrace error:", err);
    return c.json({ error: { message: err.message || "Internal server error" } }, 500);
  });

  return app;
}
