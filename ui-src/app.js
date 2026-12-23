const clusterSelect = document.getElementById("clusterSelect");
const customRpcInput = document.getElementById("customRpcInput");
const statusBanner = document.getElementById("statusBanner");
const resultsSection = document.getElementById("resultsSection");
const samplesBar = document.getElementById("samplesBar");

let lastSandboxBase64 = "";

// Tab switching
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`panel-${btn.dataset.tab}`).classList.add("active");
    if (btn.dataset.tab === "guard") resultsSection.classList.add("hidden");
  });
});

function showStatus(message, isError = false) {
  statusBanner.textContent = message;
  statusBanner.classList.remove("hidden", "error");
  if (isError) statusBanner.classList.add("error");
}

function hideStatus() {
  statusBanner.classList.add("hidden");
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shortAddr(addr) {
  if (!addr || addr.length < 12) return addr || "";
  return `${addr.slice(0, 6)}...${addr.slice(-6)}`;
}

async function postJson(url, payload) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.error?.message || `Request failed (${res.status})`);
  }
  return json.data;
}

// Transaction Guard: three deterministic offline samples; never signs/broadcasts.
const guardForm = document.getElementById("guardForm");
const guardTx = document.getElementById("guardTx");
const guardResult = document.getElementById("guardResult");
let guardCheckId = 0;
async function checkGuard() {
  const checkId = ++guardCheckId;
  guardResult.classList.remove("hidden");
  guardResult.textContent = "Checking transaction structure and policy...";
  try {
    const result = await postJson("/api/guard", {transaction:guardTx.value, maxTransferSol:document.getElementById("guardLimit").value.trim()});
    if (checkId !== guardCheckId) return;
    const verdict = {BLOCK:"Blocked by policy",REVIEW:"Manual review required",NO_FLAGS:"No flags in static check"}[result.verdict];
    const tone = {BLOCK:"tag-err",REVIEW:"tag-warn",NO_FLAGS:"tag-ok"}[result.verdict];
    guardResult.innerHTML = `<article class="card guard-report"><div class="card-header"><h3>${escapeHtml(verdict)}</h3><span class="scenario-tag ${tone}">${escapeHtml(result.verdict)}</span></div>
      <div class="guard-metrics"><div><span class="muted small">Explicit transfers (lamports)</span><strong>${escapeHtml(result.totalExplicitTransferLamports)}</strong></div><div><span class="muted small">Policy limit (lamports)</span><strong>${escapeHtml(result.transferLimitLamports)}</strong></div><div><span class="muted small">Signature slots populated</span><strong>${result.signaturesPresent} / ${result.requiredSignatures}</strong></div></div>
      <p class="muted small">Fee payer: <code>${escapeHtml(result.feePayer)}</code> · Version: ${escapeHtml(result.version)}</p>
      <h3>Policy findings</h3>${result.findings.length ? result.findings.map(f=>`<div class="guard-finding"><span class="scenario-tag ${f.severity==="block"?"tag-err":"tag-warn"}">${escapeHtml(f.severity.toUpperCase())}</span><div><strong>${escapeHtml(f.code)}${f.instruction===null? "" : ` · Instruction ${f.instruction+1}`}</strong><p>${escapeHtml(f.message)}</p></div></div>`).join("") : '<p class="muted">No configured policy flags were triggered.</p>'}
      <h3>Decoded instructions</h3>${result.instructions.map(ix=>`<div class="guard-instruction"><strong>${ix.index+1}. ${escapeHtml(ix.action)}</strong><p class="muted small">${escapeHtml(ix.programName)} · ${escapeHtml(ix.programId)}</p>${ix.accounts.map(a=>`<div class="muted small"><code>${escapeHtml(a)}</code></div>`).join("")}</div>`).join("")}
      <p class="muted small">${escapeHtml(result.limitations)}</p></article>`;
  } catch (e) {
    if (checkId === guardCheckId) guardResult.textContent = e.message;
  }
}
guardForm.addEventListener("submit", e=>{e.preventDefault();checkGuard();});
document.querySelectorAll("[data-guard-demo]").forEach(button=>button.addEventListener("click",async()=>{
  const id = ++guardCheckId;
  guardResult.classList.remove("hidden"); guardResult.textContent = "Loading synthetic sample...";
  try {
    const response = await fetch(`/api/guard/demo/${button.dataset.guardDemo}`);
    const raw = await response.json();
    if (id !== guardCheckId) return;
    if (!response.ok) throw new Error(raw.error?.message || "Demo failed.");
    guardTx.value = raw.data.transaction;
    await checkGuard();
  } catch (e) { if (id === guardCheckId) guardResult.textContent = e.message; }
}));

// Live Devnet Sandbox buttons
document.querySelectorAll("[data-scenario]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const scenario = btn.dataset.scenario;
    showStatus(`Building & pre-flight simulating "${scenario}" on live Solana Devnet RPC...`);
    try {
      const data = await postJson("/api/sandbox", { scenario });
      hideStatus();
      renderResult(data);
    } catch (err) {
      showStatus(err.message, true);
    }
  });
});

// Inspect Signature form
document.getElementById("inspectForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const signature = document.getElementById("signatureInput").value.trim();
  if (!signature) return;
  const cluster = clusterSelect.value;
  const rpcUrl = customRpcInput.value.trim() || undefined;
  showStatus(`Fetching and decoding transaction on ${cluster}...`);
  try {
    const data = await postJson("/api/inspect", { signature, cluster, rpcUrl });
    hideStatus();
    renderResult(data);
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Load Live Signatures
document.getElementById("loadSamplesBtn").addEventListener("click", async () => {
  const cluster = clusterSelect.value;
  const rpcUrl = customRpcInput.value.trim();
  showStatus(`Fetching latest confirmed transactions from ${cluster}...`);
  try {
    const query = new URLSearchParams({ cluster });
    if (rpcUrl) query.set("rpcUrl", rpcUrl);
    const res = await fetch(`/api/samples?${query.toString()}`);
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || "Could not load samples");
    hideStatus();

    const samples = json.data || [];
    if (!samples.length) {
      samplesBar.innerHTML = `<span class="muted small">No recent signatures returned from ${escapeHtml(cluster)}.</span>`;
      samplesBar.classList.remove("hidden");
      return;
    }

    samplesBar.innerHTML =
      `<span class="muted small">Live ${escapeHtml(cluster)} txs (click to inspect):</span>` +
      samples
        .map(
          (s) =>
            `<button type="button" class="sample-chip" data-sig="${escapeHtml(s.signature)}">${escapeHtml(
              shortAddr(s.signature)
            )} · slot ${s.slot}</button>`
        )
        .join("");
    samplesBar.classList.remove("hidden");

    samplesBar.querySelectorAll(".sample-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.getElementById("signatureInput").value = chip.dataset.sig;
        document.getElementById("inspectForm").dispatchEvent(new Event("submit"));
      });
    });
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Pre-flight Base64 Simulation form
document.getElementById("simulateForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const transaction = document.getElementById("base64Input").value.trim();
  if (!transaction) return;
  const cluster = clusterSelect.value;
  const rpcUrl = customRpcInput.value.trim() || undefined;
  const replaceRecentBlockhash = document.getElementById("replaceBlockhashCheck").checked;
  showStatus(`Running pre-flight simulateTransaction on ${cluster}...`);
  try {
    const data = await postJson("/api/simulate", {
      transaction,
      cluster,
      rpcUrl,
      replaceRecentBlockhash,
    });
    hideStatus();
    renderResult(data);
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Load Sample Anchor IDL
document.getElementById("loadSampleIdlBtn").addEventListener("click", async () => {
  showStatus("Loading sample Anchor Escrow IDL...");
  try {
    const res = await fetch("/api/idl/sample");
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || "Could not load sample IDL");
    hideStatus();
    document.getElementById("idlJsonInput").value = JSON.stringify(json.data.idl, null, 2);
    document.getElementById("idlErrorCodeInput").value = String(json.data.sampleErrorCode);
    document.getElementById("idlForm").dispatchEvent(new Event("submit"));
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Decode Anchor IDL form
document.getElementById("idlForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const idl = document.getElementById("idlJsonInput").value.trim();
  const errorCode = document.getElementById("idlErrorCodeInput").value.trim() || undefined;
  const transaction = document.getElementById("idlTxInput").value.trim() || undefined;
  if (!idl) return;

  showStatus("Decoding Anchor IDL discriminators & custom error codes...");
  try {
    const data = await postJson("/api/idl/decode", { idl, errorCode, transaction });
    hideStatus();
    const box = document.getElementById("idlResultBox");
    let html = "";

    if (data.matchedError) {
      html += `
        <div class="diagnosis-card">
          <h3>Matched Custom Anchor Error: ${escapeHtml(data.matchedError.name)} (${data.matchedError.code})</h3>
          <div class="mono muted">Program: ${escapeHtml(data.programName)} · Hex: 0x${data.matchedError.code.toString(16)}</div>
          <p>${escapeHtml(data.matchedError.msg)}</p>
        </div>`;
    }

    if (data.matchedInstructions && data.matchedInstructions.length) {
      html += `
        <div class="card">
          <div class="card-header"><h3>Matched Transaction Instructions</h3></div>
          ${data.matchedInstructions
            .map(
              (m) => `
            <div class="ix-item">
              <div class="ix-top">
                <strong>Instruction #${m.instructionIndex + 1} · ${escapeHtml(m.anchorName)}</strong>
                <span class="mono muted">disc: 0x${escapeHtml(m.discriminatorHex)}</span>
              </div>
              <div class="muted small">Accounts: ${escapeHtml(m.expectedAccounts.join(", ") || "none")}</div>
            </div>`
            )
            .join("")}
        </div>`;
    }

    html += `
      <div class="two-col">
        <div class="card">
          <div class="card-header">
            <h3>Instruction Discriminators (${escapeHtml(data.programName)})</h3>
            <span class="muted small">${data.instructionCount} instruction(s)</span>
          </div>
          ${
            (data.allInstructions || []).length
              ? `<table class="diff-table">
                  <thead><tr><th>Instruction</th><th>8-Byte Discriminator (Hex)</th><th>Accounts</th></tr></thead>
                  <tbody>
                    ${data.allInstructions
                      .map(
                        (ix) => `
                      <tr>
                        <td><strong>${escapeHtml(ix.name)}</strong></td>
                        <td class="mono">0x${escapeHtml(ix.discriminatorHex)}</td>
                        <td class="muted small">${escapeHtml(ix.accounts.join(", ") || "—")}</td>
                      </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>`
              : `<p class="muted">No instructions defined in IDL.</p>`
          }
        </div>
        <div class="card">
          <div class="card-header">
            <h3>Custom Error Catalog</h3>
            <span class="muted small">${data.errorCount} error(s)</span>
          </div>
          ${
            (data.allErrors || []).length
              ? `<table class="diff-table">
                  <thead><tr><th>Code</th><th>Name</th><th>Message</th></tr></thead>
                  <tbody>
                    ${data.allErrors
                      .map(
                        (er) => `
                      <tr>
                        <td class="mono">${er.code} (${escapeHtml(er.hex)})</td>
                        <td><strong>${escapeHtml(er.name)}</strong></td>
                        <td class="muted small">${escapeHtml(er.msg)}</td>
                      </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>`
              : `<p class="muted">No custom errors defined in IDL.</p>`
          }
        </div>
      </div>`;

    box.innerHTML = html;
    box.classList.remove("hidden");
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Copy generated sandbox tx into Simulator tab
document.getElementById("loadIntoSimBtn").addEventListener("click", () => {
  if (!lastSandboxBase64) return;
  document.getElementById("base64Input").value = lastSandboxBase64;
  document.querySelector('[data-tab="simulate"]').click();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

function renderCpiNode(node) {
  const statusTag =
    node.status === "success"
      ? `<span class="scenario-tag tag-ok">success</span>`
      : node.status === "failed"
        ? `<span class="scenario-tag tag-err">failed</span>`
        : `<span class="scenario-tag tag-warn">unknown</span>`;

  const cuText =
    node.computeUnitsConsumed !== null
      ? `<span class="mono muted">${node.computeUnitsConsumed.toLocaleString()} CU</span>`
      : "";

  const logsHtml = (node.logs || [])
    .map((line) => `<div class="cpi-log">${escapeHtml(line)}</div>`)
    .join("");

  const errHtml = node.errorMessage
    ? `<div class="cpi-log" style="color:#f87171;">Error: ${escapeHtml(node.errorMessage)}</div>`
    : "";

  const childrenHtml = (node.children || []).map(renderCpiNode).join("");

  return `
    <div class="cpi-node">
      <div class="cpi-header">
        <strong>${escapeHtml(node.programName)}</strong>
        <span class="mono muted">[depth ${node.depth}]</span>
        ${statusTag}
        ${cuText}
      </div>
      ${logsHtml}
      ${errHtml}
      ${childrenHtml}
    </div>
  `;
}

function renderResult(data) {
  resultsSection.classList.remove("hidden");

  document.getElementById("resultModeBadge").textContent =
    data.mode === "inspect" ? `ON-CHAIN · ${data.cluster}` : `PRE-FLIGHT SIMULATION · ${data.cluster}`;
  document.getElementById("resultTitle").textContent =
    data.scenarioLabel ||
    (data.signature ? `Signature ${shortAddr(data.signature)}` : "Pre-Flight Simulation Result");

  const actionsEl = document.getElementById("resultActions");
  actionsEl.innerHTML = data.explorerUrl
    ? `<a href="${escapeHtml(data.explorerUrl)}" target="_blank" rel="noreferrer">View on Solana Explorer ↗</a>`
    : "";

  // KPIs
  const cuPct = ((data.computeUnitsConsumed / 200000) * 100).toFixed(1);
  const kpis = [
    {
      label: "Execution Status",
      value: data.status === "success" ? "SUCCESS" : "FAILED",
      cls: data.status === "success" ? "ok" : "fail",
    },
    {
      label: "Compute Units",
      value: `${Number(data.computeUnitsConsumed || 0).toLocaleString()} CU`,
      cls: "",
    },
    {
      label: "Tx Version",
      value: data.version === "legacy" ? "Legacy" : `v${data.version}`,
      cls: "",
    },
    {
      label: "Max CPI Depth",
      value: String(data.trace?.maxDepth ?? 0),
      cls: "",
    },
  ];

  if (data.mode === "inspect") {
    kpis.splice(2, 0, {
      label: "Network Fee",
      value: `${data.feeSol} SOL`,
      cls: "",
    });
  }

  document.getElementById("kpiGrid").innerHTML = kpis
    .map(
      (k) => `
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(k.label)}</div>
        <div class="kpi-value ${k.cls}">${escapeHtml(k.value)}</div>
      </div>`
    )
    .join("");

  // Error Diagnosis
  const diagEl = document.getElementById("diagnosisCard");
  if (data.errorDiagnosis) {
    const d = data.errorDiagnosis;
    diagEl.innerHTML = `
      <h3>${escapeHtml(d.title)}</h3>
      <div class="mono muted">Code: ${escapeHtml(d.code)}${
        d.programName ? ` · Program: ${escapeHtml(d.programName)}` : ""
      }${typeof d.instructionIndex === "number" ? ` · Instruction #${d.instructionIndex + 1}` : ""}</div>
      <p>${escapeHtml(d.explanation)}</p>
      <div class="diagnosis-fix"><strong>Recommended Fix:</strong> ${escapeHtml(d.suggestion)}</div>
    `;
    diagEl.classList.remove("hidden");
  } else {
    diagEl.classList.add("hidden");
  }

  // CU Optimization Advisor
  const advisorCard = document.getElementById("advisorCard");
  const tips = data.optimizations || [];
  if (tips.length) {
    document.getElementById("advisorBody").innerHTML = tips
      .map(
        (t) => `
        <div class="advisor-item ${escapeHtml(t.severity)}">
          <div class="advisor-title">${escapeHtml(t.title)}</div>
          <div class="muted">${escapeHtml(t.detail)}</div>
        </div>`
      )
      .join("");
    advisorCard.classList.remove("hidden");
  } else {
    advisorCard.classList.add("hidden");
  }

  // Sandbox base64 box
  const sbCard = document.getElementById("sandboxPayloadCard");
  if (data.base64Transaction) {
    lastSandboxBase64 = data.base64Transaction;
    document.getElementById("sandboxBase64Pre").textContent = data.base64Transaction;
    sbCard.classList.remove("hidden");
  } else {
    sbCard.classList.add("hidden");
  }

  // CU Profiler
  document.getElementById("cuBudgetLabel").textContent = `${cuPct}% of 200k default limit`;
  const cuList = data.trace?.programCompute || [];
  document.getElementById("cuProfilerBody").innerHTML = cuList.length
    ? cuList
        .map(
          (p) => `
        <div class="cu-row">
          <div class="cu-row-top">
            <span><strong>${escapeHtml(p.programName)}</strong> <span class="muted small">(${p.invocations}x)</span></span>
            <span class="mono">${p.totalComputeUnits.toLocaleString()} CU (${p.sharePercent}%)</span>
          </div>
          <div class="cu-bar-track">
            <div class="cu-bar-fill" style="width: ${Math.max(p.sharePercent, p.totalComputeUnits > 0 ? 4 : 0)}%"></div>
          </div>
        </div>`
        )
        .join("")
    : `<p class="muted">No compute-unit consumption logs emitted (transaction may have failed before BPF execution).</p>`;

  // Instructions
  const ixs = data.instructions || [];
  document.getElementById("ixCountLabel").textContent = `${ixs.length} instruction(s)`;
  document.getElementById("instructionsBody").innerHTML = ixs.length
    ? ixs
        .map(
          (ix) => `
        <div class="ix-item">
          <div class="ix-top">
            <strong>#${ix.index + 1} · ${escapeHtml(ix.programName)}</strong>
            <span class="badge">${escapeHtml(ix.parsedType || ix.category)}</span>
          </div>
          <div class="mono muted" style="margin-top:4px;">${escapeHtml(ix.programId)}</div>
        </div>`
        )
        .join("")
    : `<p class="muted">No instructions decoded.</p>`;

  // Balance Diffs
  const diffsCard = document.getElementById("diffsCard");
  if (data.mode === "inspect" && ((data.solDiffs || []).length || (data.tokenDiffs || []).length)) {
    let html = "";
    if ((data.solDiffs || []).length) {
      html += `
        <table class="diff-table">
          <thead>
            <tr>
              <th>Account</th>
              <th>Roles</th>
              <th>Before (lamports)</th>
              <th>After (lamports)</th>
              <th>SOL Delta</th>
            </tr>
          </thead>
          <tbody>
            ${data.solDiffs
              .map(
                (r) => `
              <tr>
                <td class="mono">${escapeHtml(shortAddr(r.address))}</td>
                <td class="muted small">${r.isSigner ? "Signer " : ""}${r.isWritable ? "Writable" : "Read-Only"}</td>
                <td class="mono">${r.beforeLamports.toLocaleString()}</td>
                <td class="mono">${r.afterLamports.toLocaleString()}</td>
                <td class="${r.deltaSol >= 0 ? "delta-pos" : "delta-neg"}">${r.deltaSol >= 0 ? "+" : ""}${r.deltaSol} SOL</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    }
    if ((data.tokenDiffs || []).length) {
      html += `
        <h3 style="margin:14px 0 8px;">SPL Token Changes</h3>
        <table class="diff-table">
          <thead>
            <tr>
              <th>Owner</th>
              <th>Token Mint</th>
              <th>Before</th>
              <th>After</th>
              <th>Delta</th>
            </tr>
          </thead>
          <tbody>
            ${data.tokenDiffs
              .map(
                (t) => `
              <tr>
                <td class="mono">${escapeHtml(shortAddr(t.owner))}</td>
                <td class="mono">${escapeHtml(shortAddr(t.mint))}</td>
                <td class="mono">${escapeHtml(t.beforeAmount)}</td>
                <td class="mono">${escapeHtml(t.afterAmount)}</td>
                <td class="${t.deltaAmount >= 0 ? "delta-pos" : "delta-neg"}">${t.deltaAmount >= 0 ? "+" : ""}${t.deltaAmount}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    }
    document.getElementById("diffsBody").innerHTML = html;
    diffsCard.classList.remove("hidden");
  } else {
    diffsCard.classList.add("hidden");
  }

  // CPI Tree
  const invocations = data.trace?.invocations || [];
  document.getElementById("traceMetaLabel").textContent = `${invocations.length} root call(s)`;
  document.getElementById("cpiTreeBody").innerHTML = invocations.length
    ? invocations.map(renderCpiNode).join("")
    : `<p class="muted">No program invocations recorded in runtime logs.</p>`;

  // Raw Logs
  const rawLogs = data.rawLogs || [];
  document.getElementById("rawLogCountLabel").textContent = `${rawLogs.length} line(s)`;
  document.getElementById("rawLogsPre").textContent = rawLogs.length
    ? rawLogs.join("\n")
    : "(No logs returned by RPC)";

  resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
}
