export type ClusterId = "devnet" | "testnet" | "mainnet-beta";

export interface ClusterConfig {
  id: ClusterId;
  label: string;
  rpcUrl: string;
  explorerParam: string;
}

export const CLUSTERS: Record<ClusterId, ClusterConfig> = {
  devnet: {
    id: "devnet",
    label: "Solana Devnet (Free)",
    rpcUrl: "https://api.devnet.solana.com",
    explorerParam: "?cluster=devnet",
  },
  testnet: {
    id: "testnet",
    label: "Solana Testnet",
    rpcUrl: "https://api.testnet.solana.com",
    explorerParam: "?cluster=testnet",
  },
  "mainnet-beta": {
    id: "mainnet-beta",
    label: "Solana Mainnet-Beta (Read-only)",
    rpcUrl: "https://api.mainnet-beta.solana.com",
    explorerParam: "",
  },
};

export function isClusterId(value: string): value is ClusterId {
  return value === "devnet" || value === "testnet" || value === "mainnet-beta";
}

export function resolveRpcUrl(cluster: ClusterId, customRpcUrl?: string): string {
  if (!customRpcUrl || !customRpcUrl.trim()) {
    return CLUSTERS[cluster].rpcUrl;
  }

  let parsed: URL;
  try {
    parsed = new URL(customRpcUrl.trim());
  } catch {
    throw new Error("Invalid custom RPC URL format.");
  }

  const isHttps = parsed.protocol === "https:";
  const isLocalHttp =
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");

  if (!isHttps && !isLocalHttp) {
    throw new Error("Custom RPC URL must use https:// (or http://localhost for local validator).");
  }

  return parsed.toString();
}

export function getExplorerTxUrl(signature: string, cluster: ClusterId): string {
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}${CLUSTERS[cluster].explorerParam}`;
}

export function getExplorerAddressUrl(address: string, cluster: ClusterId): string {
  return `https://explorer.solana.com/address/${encodeURIComponent(address)}${CLUSTERS[cluster].explorerParam}`;
}
