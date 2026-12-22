import { getProgramInfo } from "./programs.js";

export interface ErrorDiagnosis {
  code: string;
  title: string;
  explanation: string;
  suggestion: string;
  instructionIndex?: number;
  programId?: string;
  programName?: string;
  rawError: unknown;
}

const TOP_LEVEL_ERRORS: Record<string, { title: string; explanation: string; suggestion: string }> = {
  AccountNotFound: {
    title: "Fee Payer Account Not Found",
    explanation:
      "The fee-payer account does not exist on-chain (0 SOL balance), so the Solana runtime cannot deduct the transaction fee.",
    suggestion:
      "Fund the fee-payer wallet with SOL (on Devnet, request free SOL from the Solana faucet or `solana airdrop 1`).",
  },
  InsufficientFundsForFee: {
    title: "Insufficient SOL for Transaction Fee",
    explanation:
      "The fee-payer account exists, but does not have enough lamports to cover the base fee + priority fee.",
    suggestion:
      "Top up the fee payer with SOL or reduce the ComputeBudget priority fee (`SetComputeUnitPrice`).",
  },
  BlockhashNotFound: {
    title: "Expired or Unknown Recent Blockhash",
    explanation:
      "The transaction's `recentBlockhash` is older than ~150 blocks (~60–90 seconds) or belongs to a different cluster.",
    suggestion:
      "Fetch a fresh blockhash via `getLatestBlockhash('confirmed')` right before signing and simulating.",
  },
  AlreadyProcessed: {
    title: "Transaction Already Processed",
    explanation: "An identical transaction signature with the same recent blockhash was already executed.",
    suggestion:
      "Fetch a new recent blockhash or change instruction data (e.g., add a unique Memo nonce) if sending again.",
  },
  InsufficientFundsForRent: {
    title: "Insufficient Lamports for Rent Exemption",
    explanation:
      "A post-transaction account balance dropped below the minimum rent-exempt threshold without reaching 0 lamports.",
    suggestion:
      "Leave at least the rent-exempt minimum (~0.00089 SOL for a 0-byte account) or transfer the entire remaining balance.",
  },
  AccountInUse: {
    title: "Account Locked / In Use",
    explanation: "Two instructions or parallel transactions attempted to write-lock the same account simultaneously.",
    suggestion: "Retry the transaction or avoid duplicate writable account references.",
  },
  AccountLoadedTwice: {
    title: "Duplicate Account Loaded",
    explanation: "The same public key appears more than once in the transaction's account keys or lookup tables.",
    suggestion: "Deduplicate account keys before compiling the transaction message.",
  },
  MaxLoadedAccountsDataSizeExceeded: {
    title: "Loaded Accounts Data Size Exceeded (64 MB Limit)",
    explanation: "The total byte size of accounts referenced by this transaction exceeded the runtime limit.",
    suggestion: "Reduce the number of large accounts loaded or split the operation across two transactions.",
  },
};

const INSTRUCTION_ERROR_STRINGS: Record<
  string,
  { title: string; explanation: string; suggestion: string }
> = {
  InsufficientFunds: {
    title: "Insufficient Funds in Instruction",
    explanation:
      "An account inside this instruction did not have enough lamports or token balance to complete the transfer or debit.",
    suggestion:
      "Verify the source account's SOL/token balance before submitting, and account for rent-exemption minimums.",
  },
  MissingRequiredSignature: {
    title: "Missing Required Signer",
    explanation: "The program expected an account to be marked as a signer (`isSigner: true`), but it did not sign.",
    suggestion:
      "Ensure the authority/owner keypair is included in `signers` and marked as a signer in the instruction AccountMeta.",
  },
  InvalidAccountData: {
    title: "Invalid Account Data",
    explanation: "The program could not deserialize the account bytes into the expected layout or discriminator.",
    suggestion:
      "Check that you passed the right account address (e.g., token account vs. wallet address, or initialized PDA).",
  },
  UninitializedAccount: {
    title: "Uninitialized Account",
    explanation: "The program tried to read an account that has not been created/initialized yet.",
    suggestion:
      "Add an initialization instruction (such as `createAssociatedTokenAccountInstruction`) earlier in the transaction.",
  },
  AccountAlreadyInitialized: {
    title: "Account Already Initialized",
    explanation: "The instruction attempted to initialize an account or PDA that already exists on-chain.",
    suggestion:
      "Check if the account exists first (or use `createAssociatedTokenAccountIdempotentInstruction` for ATAs).",
  },
  PrivilegeEscalation: {
    title: "CPI Privilege Escalation Denied",
    explanation:
      "A Cross-Program Invocation (CPI) tried to elevate an account to writable or signer when it was not marked as such in the outer transaction.",
    suggestion:
      "Mark the account as `isWritable: true` / `isSigner: true` in the parent instruction, or sign with `invoke_signed` for PDAs.",
  },
  ComputationalBudgetExceeded: {
    title: "Compute Unit (CU) Budget Exceeded",
    explanation: "Execution ran out of compute units before the instruction finished.",
    suggestion:
      "Prepend `ComputeBudgetProgram.setComputeUnitLimit({ units: ... })` (up to 1,400,000 CU) or optimize program loops/CPIs.",
  },
  ProgramFailedToComplete: {
    title: "Program Failed to Complete (Panic / CU / Stack Overflow)",
    explanation:
      "The BPF program aborted unexpectedly — most commonly due to running out of Compute Units, a Rust panic, or exceeding the 4 KB stack frame limit.",
    suggestion:
      "Check the execution logs right before failure; increase ComputeBudget limit or box large structs in Rust (`Box<Account<...>>`).",
  },
  InvalidSeeds: {
    title: "Invalid PDA Seeds",
    explanation: "The derived Program Derived Address (PDA) does not match the seeds and bump supplied.",
    suggestion: "Verify exact seed byte order, string encoding, and canonical bump used by `findProgramAddressSync`.",
  },
  IncorrectProgramId: {
    title: "Incorrect Program ID / Owner",
    explanation: "An account passed to the instruction is not owned by the expected program.",
    suggestion: "Confirm you are passing the right program ID (e.g., SPL Token vs. Token-2022) and valid account addresses.",
  },
  InvalidInstructionData: {
    title: "Invalid Instruction Data",
    explanation: "The program rejected the serialized instruction arguments or discriminator.",
    suggestion: "Verify the instruction schema/IDL, integer widths (u64 vs u32), and Borsh serialization order.",
  },
  NotEnoughAccountKeys: {
    title: "Not Enough Account Keys",
    explanation: "Fewer accounts were supplied to the instruction than the program requires.",
    suggestion: "Check the program IDL/docs and include every required account (including System/Rent/Token programs).",
  },
};

const SYSTEM_CUSTOM_ERRORS: Record<number, { title: string; explanation: string; suggestion: string }> = {
  0: {
    title: "System Program: Account Already In Use",
    explanation: "Attempted to create a new account at an address that already has lamports or data.",
    suggestion: "Use a fresh keypair/PDA or check if the account is already initialized before calling `createAccount`.",
  },
  1: {
    title: "System Program: Insufficient Lamports",
    explanation:
      "The source account does not have enough SOL to cover the transfer amount (or would drop below rent-exemption).",
    suggestion:
      "Lower the transfer amount, fund the sender wallet, or leave enough SOL for fees and rent.",
  },
};

const SPL_TOKEN_ERRORS: Record<number, { title: string; explanation: string; suggestion: string }> = {
  0: {
    title: "SPL Token: Not Rent Exempt",
    explanation: "Lamport balance is below the rent-exempt threshold for a token account or mint.",
    suggestion: "Fund the account with `getMinimumBalanceForRentExemptAccount` lamports.",
  },
  1: {
    title: "SPL Token: Insufficient Token Balance",
    explanation: "The source token account does not hold enough tokens for this transfer or burn.",
    suggestion: "Check the token balance and decimals (e.g., 6 decimals for USDC means 1 USDC = 1,000,000 raw units).",
  },
  2: {
    title: "SPL Token: Invalid Mint",
    explanation: "The supplied mint address is not a valid SPL Token Mint account.",
    suggestion: "Verify the token mint address and ensure you are using the right cluster (Devnet vs. Mainnet).",
  },
  3: {
    title: "SPL Token: Mint Mismatch",
    explanation: "Source and destination token accounts belong to different token mints.",
    suggestion: "Ensure both Associated Token Accounts (ATAs) are derived for the exact same token mint.",
  },
  4: {
    title: "SPL Token: Owner Mismatch",
    explanation: "The signer does not match the owner/delegate of the source token account.",
    suggestion: "Sign with the token account's owner wallet or approve a delegate first.",
  },
  9: {
    title: "SPL Token: Uninitialized State",
    explanation: "The token account or mint has not been initialized.",
    suggestion: "Create the Associated Token Account (ATA) before transferring tokens to it.",
  },
  17: {
    title: "SPL Token: Account Frozen",
    explanation: "This token account is frozen by the mint's freeze authority and cannot transfer tokens.",
    suggestion: "The mint's freeze authority must thaw the account before transfers are allowed.",
  },
};

const ANCHOR_ERRORS: Record<number, { title: string; explanation: string; suggestion: string }> = {
  100: {
    title: "Anchor 100: InstructionMissing",
    explanation: "An 8-byte Anchor instruction discriminator was not provided.",
    suggestion: "Ensure your instruction data starts with the 8-byte Anchor discriminator.",
  },
  101: {
    title: "Anchor 101: InstructionFallbackNotFound",
    explanation: "The 8-byte discriminator did not match any instruction in the Anchor program.",
    suggestion: "Verify your client IDL matches the deployed program version on this cluster.",
  },
  102: {
    title: "Anchor 102: InstructionDidNotDeserialize",
    explanation: "Anchor failed to Borsh-deserialize the instruction arguments.",
    suggestion: "Check argument types, optionals, and byte order against the program IDL.",
  },
  2000: {
    title: "Anchor 2000: ConstraintMut",
    explanation: "An account marked `#[account(mut)]` in the program was passed as read-only.",
    suggestion: "Set `isWritable: true` for this account in your transaction instruction.",
  },
  2001: {
    title: "Anchor 2001: ConstraintHasOne",
    explanation: "A `has_one` relationship check failed between the state account and a linked account.",
    suggestion: "Pass the exact authority/mint/config pubkey stored inside the parent account.",
  },
  2002: {
    title: "Anchor 2002: ConstraintSigner",
    explanation: "An account required to be a signer did not sign the transaction.",
    suggestion: "Include the account's keypair in transaction signers.",
  },
  2003: {
    title: "Anchor 2003: ConstraintRaw",
    explanation: "A custom `#[account(constraint = ...)]` assertion evaluated to false.",
    suggestion: "Inspect the Anchor log line right above this error to see which account failed validation.",
  },
  2004: {
    title: "Anchor 2004: ConstraintOwner",
    explanation: "The account is not owned by the expected program.",
    suggestion: "Double-check the account address and program ID.",
  },
  2006: {
    title: "Anchor 2006: ConstraintSeeds",
    explanation: "The passed PDA address does not match the program's `seeds = [...]` derivation.",
    suggestion: "Recalculate the PDA with the exact seed order, pubkeys, and integer endianness (little-endian).",
  },
  3003: {
    title: "Anchor 3003: AccountDiscriminatorMismatch",
    explanation: "The 8-byte account discriminator doesn't match the Rust struct expected by the instruction.",
    suggestion: "You likely passed the wrong account type in that slot — check account order in the IDL.",
  },
  3007: {
    title: "Anchor 3007: AccountNotInitialized",
    explanation: "Anchor expected an already-initialized account, but the account is empty (0 bytes / owned by System Program).",
    suggestion: "Initialize the account first in a prior instruction or use `init_if_needed`.",
  },
  3012: {
    title: "Anchor 3012: AccountNotSigner",
    explanation: "The account was expected to sign the transaction but did not.",
    suggestion: "Add the account as a signer when signing the transaction.",
  },
};

export function decodeSolanaError(
  rawError: unknown,
  logs: string[] = [],
  instructionPrograms: string[] = []
): ErrorDiagnosis | null {
  if (!rawError) return null;

  // Check if logs include an explicit Anchor error message
  const anchorLogMatch = logs
    .map((line) => line.match(/AnchorError.*?Error Code:\s*(\w+)\.\s*Error Number:\s*(\d+)\.\s*Error Message:\s*(.+)$/i))
    .find(Boolean);

  if (typeof rawError === "string") {
    const known = TOP_LEVEL_ERRORS[rawError];
    if (known) {
      return {
        code: rawError,
        title: known.title,
        explanation: known.explanation,
        suggestion: known.suggestion,
        rawError,
      };
    }
    return {
      code: rawError,
      title: `Transaction Error: ${rawError}`,
      explanation: `The Solana runtime rejected the transaction with error code "${rawError}".`,
      suggestion: "Inspect the execution logs and account balances to identify the root cause.",
      rawError,
    };
  }

  if (typeof rawError === "object" && rawError !== null) {
    const obj = rawError as Record<string, unknown>;

    if ("InstructionError" in obj && Array.isArray(obj.InstructionError)) {
      const [ixIndex, ixErr] = obj.InstructionError as [number, unknown];
      const programId = instructionPrograms[ixIndex];
      const programInfo = programId ? getProgramInfo(programId) : undefined;

      if (typeof ixErr === "string") {
        const knownIx = INSTRUCTION_ERROR_STRINGS[ixErr];
        return {
          code: `InstructionError[${ixIndex}]:${ixErr}`,
          title: knownIx ? knownIx.title : `Instruction #${ixIndex + 1} Error: ${ixErr}`,
          explanation: knownIx
            ? knownIx.explanation
            : `Instruction #${ixIndex + 1} failed with runtime error "${ixErr}".`,
          suggestion: knownIx
            ? knownIx.suggestion
            : "Review the instruction logs and verify account permissions/data.",
          instructionIndex: ixIndex,
          programId,
          programName: programInfo?.name,
          rawError,
        };
      }

      if (typeof ixErr === "object" && ixErr !== null && "Custom" in (ixErr as Record<string, unknown>)) {
        const customCode = Number((ixErr as { Custom: number }).Custom);
        const hexCode = `0x${customCode.toString(16)}`;

        if (anchorLogMatch) {
          const [, errName, errNum, errMsg] = anchorLogMatch;
          const anchorHint = ANCHOR_ERRORS[Number(errNum)];
          return {
            code: `Anchor:${errName} (${errNum} / ${hexCode})`,
            title: `Anchor Error: ${errName} (${errNum})`,
            explanation: errMsg?.trim() || anchorHint?.explanation || "Anchor program returned a custom error.",
            suggestion:
              anchorHint?.suggestion ||
              "Inspect the Anchor program source/IDL for this error code and verify input accounts and constraints.",
            instructionIndex: ixIndex,
            programId,
            programName: programInfo?.name,
            rawError,
          };
        }

        if (programId === "11111111111111111111111111111111" && SYSTEM_CUSTOM_ERRORS[customCode]) {
          const entry = SYSTEM_CUSTOM_ERRORS[customCode]!;
          return {
            code: `System:${hexCode} (${customCode})`,
            ...entry,
            instructionIndex: ixIndex,
            programId,
            programName: programInfo?.name,
            rawError,
          };
        }

        if (
          (programId === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" ||
            programId === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb") &&
          SPL_TOKEN_ERRORS[customCode]
        ) {
          const entry = SPL_TOKEN_ERRORS[customCode]!;
          return {
            code: `SPLToken:${hexCode} (${customCode})`,
            ...entry,
            instructionIndex: ixIndex,
            programId,
            programName: programInfo?.name,
            rawError,
          };
        }

        if (ANCHOR_ERRORS[customCode]) {
          const entry = ANCHOR_ERRORS[customCode]!;
          return {
            code: `Anchor:${customCode} (${hexCode})`,
            ...entry,
            instructionIndex: ixIndex,
            programId,
            programName: programInfo?.name,
            rawError,
          };
        }

        const isUserAnchorRange = customCode >= 6000;
        return {
          code: `Custom:${customCode} (${hexCode})`,
          title: isUserAnchorRange
            ? `Custom Anchor Program Error #${customCode} (${hexCode})`
            : `Program Custom Error #${customCode} (${hexCode})`,
          explanation: isUserAnchorRange
            ? `Program ${programInfo?.name ?? "Unknown"} returned a custom Anchor error (offset ${customCode - 6000} in its #[error_code] enum).`
            : `Program ${programInfo?.name ?? "Unknown"} exited with custom error code ${customCode} (${hexCode}).`,
          suggestion:
            "Check the execution log lines immediately preceding this failure or look up error code " +
            `${customCode} (${hexCode}) in the program's IDL.`,
          instructionIndex: ixIndex,
          programId,
          programName: programInfo?.name,
          rawError,
        };
      }
    }

    const firstKey = Object.keys(obj)[0] ?? "UnknownError";
    const known = TOP_LEVEL_ERRORS[firstKey];
    return {
      code: firstKey,
      title: known ? known.title : `Transaction Error: ${firstKey}`,
      explanation: known
        ? known.explanation
        : `The Solana runtime returned error "${firstKey}": ${JSON.stringify(obj[firstKey])}.`,
      suggestion: known ? known.suggestion : "Check the raw RPC error and execution logs below.",
      rawError,
    };
  }

  return {
    code: "UnknownError",
    title: "Transaction Failed",
    explanation: `Unexpected error payload: ${String(rawError)}`,
    suggestion: "Inspect the raw execution logs for details.",
    rawError,
  };
}
