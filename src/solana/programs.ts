export interface ProgramInfo {
  id: string;
  name: string;
  category: "native" | "spl" | "defi" | "nft" | "infra" | "unknown";
  verified: boolean;
}

const KNOWN_PROGRAMS: Record<string, Omit<ProgramInfo, "id" | "verified">> = {
  "11111111111111111111111111111111": { name: "System Program", category: "native" },
  "ComputeBudget111111111111111111111111111111": { name: "Compute Budget", category: "native" },
  "Vote111111111111111111111111111111111111111": { name: "Vote Program", category: "native" },
  "Stake11111111111111111111111111111111111111": { name: "Stake Program", category: "native" },
  "Config1111111111111111111111111111111111111": { name: "Config Program", category: "native" },
  "AddressLookupTab1e1111111111111111111111111": { name: "Address Lookup Table", category: "native" },
  "BPFLoaderUpgradeab1e11111111111111111111111": { name: "BPF Upgradeable Loader", category: "native" },
  "Ed25519SigVerify111111111111111111111111111": { name: "Ed25519 SigVerify", category: "native" },
  "KeccakSecp256k11111111111111111111111111111": { name: "Secp256k1 SigVerify", category: "native" },

  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA": { name: "SPL Token", category: "spl" },
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb": { name: "SPL Token-2022", category: "spl" },
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL": { name: "Associated Token Account", category: "spl" },
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr": { name: "SPL Memo v2", category: "spl" },
  "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo": { name: "SPL Memo v1", category: "spl" },
  "namesLPneVptA9Z5rqUDD9tMTWEJwofgaYwp8cawRkX": { name: "Solana Name Service", category: "spl" },

  "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4": { name: "Jupiter v6 Aggregator", category: "defi" },
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": { name: "Raydium AMM v4", category: "defi" },
  "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK": { name: "Raydium CLMM", category: "defi" },
  "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo": { name: "Meteora DLMM", category: "defi" },
  "Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB": { name: "Meteora Dynamic Pools", category: "defi" },
  "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc": { name: "Orca Whirlpool", category: "defi" },
  "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD": { name: "Kamino Lending", category: "defi" },
  "dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH": { name: "Drift Protocol", category: "defi" },
  "PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY": { name: "Phoenix DEX", category: "defi" },
  "MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD": { name: "Marinade Finance", category: "defi" },

  "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s": { name: "Metaplex Token Metadata", category: "nft" },
  "CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d": { name: "Metaplex Core", category: "nft" },
  "BGUMAp9Gq7iTEuizy4pqaxsTyUCBK68MDfK752saRPUY": { name: "Metaplex Bubblegum (cNFT)", category: "nft" },

  "T1pyyaTNZsKv2WcRAB8oVnk93mLJw2XzjtVYqCsaHqt": { name: "Jito Tip Payment", category: "infra" },
  "pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT": { name: "Pyth Price Oracle", category: "infra" },
};

export function getProgramInfo(programId: string): ProgramInfo {
  const entry = KNOWN_PROGRAMS[programId];
  if (entry) {
    return {
      id: programId,
      name: entry.name,
      category: entry.category,
      verified: true,
    };
  }
  return {
    id: programId,
    name: `${programId.slice(0, 4)}...${programId.slice(-4)}`,
    category: "unknown",
    verified: false,
  };
}
