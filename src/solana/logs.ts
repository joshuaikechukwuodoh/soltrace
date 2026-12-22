import { getProgramInfo } from "./programs.js";

export interface InvocationNode {
  id: string;
  programId: string;
  programName: string;
  category: string;
  depth: number;
  status: "success" | "failed" | "unknown";
  computeUnitsConsumed: number | null;
  computeUnitsAllocated: number | null;
  errorMessage: string | null;
  logs: string[];
  children: InvocationNode[];
}

export interface ProgramComputeSummary {
  programId: string;
  programName: string;
  category: string;
  invocations: number;
  totalComputeUnits: number;
  sharePercent: number;
}

export interface ParsedLogTrace {
  invocations: InvocationNode[];
  programCompute: ProgramComputeSummary[];
  totalComputeUnitsFromLogs: number;
  maxDepth: number;
  rawLogCount: number;
}

const INVOKE_RE = /^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) invoke \[(\d+)\]$/;
const SUCCESS_RE = /^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) success$/;
const FAILED_RE = /^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) failed: (.+)$/;
const CONSUMED_RE = /^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) consumed (\d+) of (\d+) compute units$/;

export function parseExecutionLogs(rawLogs: string[] | null | undefined): ParsedLogTrace {
  const logs = rawLogs ?? [];
  const roots: InvocationNode[] = [];
  const stack: InvocationNode[] = [];
  let nextId = 1;
  let maxDepth = 0;

  for (const line of logs) {
    const invokeMatch = line.match(INVOKE_RE);
    if (invokeMatch) {
      const programId = invokeMatch[1]!;
      const depth = Number(invokeMatch[2]!);
      if (depth > maxDepth) maxDepth = depth;

      const info = getProgramInfo(programId);
      const node: InvocationNode = {
        id: `inv-${nextId++}`,
        programId,
        programName: info.name,
        category: info.category,
        depth,
        status: "unknown",
        computeUnitsConsumed: null,
        computeUnitsAllocated: null,
        errorMessage: null,
        logs: [],
        children: [],
      };

      const parent = stack[stack.length - 1];
      if (parent && depth > parent.depth) {
        parent.children.push(node);
      } else {
        roots.push(node);
      }
      stack.push(node);
      continue;
    }

    const consumedMatch = line.match(CONSUMED_RE);
    if (consumedMatch) {
      const consumed = Number(consumedMatch[2]!);
      const allocated = Number(consumedMatch[3]!);
      const current = stack[stack.length - 1];
      if (current) {
        current.computeUnitsConsumed = consumed;
        current.computeUnitsAllocated = allocated;
      }
      continue;
    }

    const successMatch = line.match(SUCCESS_RE);
    if (successMatch) {
      const current = stack.pop();
      if (current) {
        current.status = "success";
      }
      continue;
    }

    const failedMatch = line.match(FAILED_RE);
    if (failedMatch) {
      const errMsg = failedMatch[2]!;
      const current = stack.pop();
      if (current) {
        current.status = "failed";
        current.errorMessage = errMsg;
      }
      continue;
    }

    const current = stack[stack.length - 1];
    if (current) {
      current.logs.push(line);
    }
  }

  // Aggregate top-level CU (avoid double-counting child CPIs since parent CU includes child CU)
  const totalComputeUnitsFromLogs = roots.reduce(
    (sum, node) => sum + (node.computeUnitsConsumed ?? 0),
    0
  );

  // Per-program summary across top-level invocations for clean profiling
  const byProgram = new Map<
    string,
    { programId: string; programName: string; category: string; invocations: number; totalComputeUnits: number }
  >();

  function collectCounts(nodes: InvocationNode[], isTopLevel: boolean) {
    for (const node of nodes) {
      const existing = byProgram.get(node.programId);
      const addedCu = isTopLevel ? node.computeUnitsConsumed ?? 0 : 0;
      if (existing) {
        existing.invocations += 1;
        existing.totalComputeUnits += addedCu;
      } else {
        byProgram.set(node.programId, {
          programId: node.programId,
          programName: node.programName,
          category: node.category,
          invocations: 1,
          totalComputeUnits: addedCu,
        });
      }
      collectCounts(node.children, false);
    }
  }
  collectCounts(roots, true);

  const programCompute: ProgramComputeSummary[] = Array.from(byProgram.values())
    .map((entry) => ({
      ...entry,
      sharePercent:
        totalComputeUnitsFromLogs > 0
          ? Math.round((entry.totalComputeUnits / totalComputeUnitsFromLogs) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.totalComputeUnits - a.totalComputeUnits || b.invocations - a.invocations);

  return {
    invocations: roots,
    programCompute,
    totalComputeUnitsFromLogs,
    maxDepth,
    rawLogCount: logs.length,
  };
}
