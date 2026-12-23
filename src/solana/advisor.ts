import type { DecodedInstruction } from "./analyzer.js";
import type { ParsedLogTrace } from "./logs.js";

export interface OptimizationTip {
  severity: "info" | "warn" | "good";
  title: string;
  detail: string;
}

const COMPUTE_BUDGET_ID = "ComputeBudget111111111111111111111111111111";

export function analyzeComputeOptimization(params: {
  computeUnitsConsumed: number;
  version: string;
  instructions: DecodedInstruction[];
  trace: ParsedLogTrace;
  status: "success" | "failed";
}): OptimizationTip[] {
  const tips: OptimizationTip[] = [];
  const { computeUnitsConsumed, version, instructions, trace, status } = params;

  const hasComputeBudget = instructions.some((ix) => ix.programId === COMPUTE_BUDGET_ID);
  const recommendedCu = Math.max(5_000, Math.ceil(computeUnitsConsumed * 1.15));

  if (status === "success" && computeUnitsConsumed > 0) {
    if (!hasComputeBudget && computeUnitsConsumed < 150_000) {
      const savedBudget = 200_000 - recommendedCu;
      tips.push({
        severity: "warn",
        title: `Missing ComputeBudget Limit (Over-Allocating ~${savedBudget.toLocaleString()} CU)`,
        detail: `Without SetComputeUnitLimit, Solana reserves the default 200,000 CU per instruction. Setting ComputeBudgetProgram.setComputeUnitLimit({ units: ${recommendedCu.toLocaleString()} }) improves block-packing priority and lowers priority-fee costs.`,
      });
    } else if (hasComputeBudget) {
      tips.push({
        severity: "good",
        title: "ComputeBudget Program Configured",
        detail: `Transaction explicitly manages compute budget. Consumed ${computeUnitsConsumed.toLocaleString()} CU; safe 15% headroom target is ${recommendedCu.toLocaleString()} CU.`,
      });
    }

    if (computeUnitsConsumed > 140_000) {
      tips.push({
        severity: "warn",
        title: "High Compute-Unit Consumption (>70% of Default 200k Limit)",
        detail:
          "Consider requesting a higher CU limit (up to 1,400,000 CU) or reducing inner CPI calls / serialization loops to prevent ComputationalBudgetExceeded under worst-case inputs.",
      });
    }
  }

  if (version === "legacy" && instructions.length >= 4) {
    tips.push({
      severity: "info",
      title: "Upgrade Candidate: Legacy Transaction → Versioned (v0)",
      detail:
        "This transaction uses the legacy format. Migrating to VersionedTransaction (v0) unlocks Address Lookup Tables (ALTs), shrinking transaction byte size and supporting more accounts.",
    });
  }

  if (trace.maxDepth >= 3) {
    tips.push({
      severity: "info",
      title: `Deep CPI Nesting Detected (Depth ${trace.maxDepth} of 4 Max)`,
      detail:
        "Solana enforces a strict maximum CPI call depth of 4. Keep an eye on nested token/AMM invocations to avoid CallDepth failures.",
    });
  }

  if (tips.length === 0) {
    tips.push({
      severity: "good",
      title: "Execution Profile Looks Lean",
      detail: `Low CPI depth (${trace.maxDepth}) and clean instruction footprint (${instructions.length} instruction(s)).`,
    });
  }

  return tips;
}
