import {describe, expect, test} from "bun:test";
import {guardDemo, guardTransaction} from "../src/solana/guard.js";
import {createApp} from "../src/app.js";
import {base58Encode, buildUnsignedV0Base64, encodeSystemTransfer} from "../src/solana/wire.js";

describe("Guard offline policy", () => {
  test("memo has no flags, not a safety guarantee", () => {
    const report = guardTransaction(guardDemo("memo"));
    expect(report.verdict).toBe("NO_FLAGS");
    expect(report.signaturesPresent).toBe(0);
    expect(report.limitations).toContain("not a safety guarantee");
  });
  test("blocks transfer above cap and reports exact lamports", () => {
    const report = guardTransaction(guardDemo("transfer"));
    expect(report.verdict).toBe("BLOCK");
    expect(report.totalExplicitTransferLamports).toBe("1000000000");
    expect(report.findings.some(f=>f.code==="TRANSFER_LIMIT")).toBe(true);
  });
  test("within-cap transfer requires recipient review", () => {
    expect(guardTransaction(guardDemo("transfer"),"1").verdict).toBe("REVIEW");
  });
  test("blocks delegate approval", () => {
    expect(guardTransaction(guardDemo("approval")).findings[0]?.code).toBe("TOKEN_SENSITIVE");
    expect(guardTransaction(guardDemo("approval")).verdict).toBe("BLOCK");
  });
  test("sums explicit transfers precisely", () => {
    const k = (n:number) => base58Encode(new Uint8Array(32).fill(n));
    const ix = {programId:"11111111111111111111111111111111",accounts:[{pubkey:k(1),isSigner:true,isWritable:true},{pubkey:k(2),isSigner:false,isWritable:true}], data:encodeSystemTransfer(60_000_000n)};
    const tx = buildUnsignedV0Base64(k(1),k(3),[ix,ix]);
    expect(guardTransaction(tx).totalExplicitTransferLamports).toBe("120000000");
    expect(guardTransaction(tx).verdict).toBe("BLOCK");
  });
  test("flags unknown programs", () => {
    const k=(n:number)=>base58Encode(new Uint8Array(32).fill(n));
    const b64=buildUnsignedV0Base64(k(1),k(2),[{programId:k(3),accounts:[],data:new Uint8Array([0])}]);
    expect(guardTransaction(b64).verdict).toBe("REVIEW");
    expect(guardTransaction(b64).findings[0]?.code).toBe("UNREVIEWED_PROGRAM");
  });
  test("rejects malformed, truncated and trailing data", () => {
    const b=Buffer.from(guardDemo("memo"),"base64");
    for (const x of ["!notbase64",b.subarray(0,-1).toString("base64"),Buffer.concat([b,Buffer.from([0])]).toString("base64")]) expect(()=>guardTransaction(x)).toThrow();
    expect(()=>guardTransaction(guardDemo("memo"),"0.0000000001")).toThrow();
  });
  test("requires review for unresolved address lookup table", () => {
    const original=Buffer.from(guardDemo("memo"),"base64");
    const modified=Buffer.concat([original.subarray(0,-1),Buffer.from([1]),Buffer.alloc(32,7),Buffer.from([1,0,0])]);
    const report=guardTransaction(modified.toString("base64"));
    expect(report.verdict).toBe("REVIEW");
    expect(report.findings[0]?.code).toBe("UNRESOLVED_LOOKUPS");
  });
  test("accepts legacy message without lookups", () => {
    const v0=Buffer.from(guardDemo("memo"),"base64");
    const legacy=Buffer.concat([v0.subarray(0,65),v0.subarray(66,-1)]);
    expect(guardTransaction(legacy.toString("base64")).version).toBe("legacy");
  });
  test("HTTP demo, check and invalid body", async () => {
    const app=createApp();
    const demo=await app.request("/api/guard/demo/approval");
    expect(demo.status).toBe(200);
    const {data}=await demo.json();
    const response=await app.request("/api/guard",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({transaction:data.transaction})});
    expect(response.status).toBe(200);
    expect((await response.json()).data.verdict).toBe("BLOCK");
    expect((await app.request("/api/guard",{method:"POST",body:"null"})).status).toBe(400);
  });
});
