"use strict";
const el = id => document.getElementById(id);
let stopped = false;
let resolvedHostname = "";
let capabilities = null;

async function loadCapabilities() {
    el("run").disabled = true;
    try {
        const response = await fetch("./api-async/capabilities");
        if (!response.ok) throw new Error(`Capabilities API returned HTTP ${response.status}`);
        const data = await response.json();
        if (data.max_requests !== 1 || !data.endpoints || !Object.keys(data.endpoints).length) {
            throw new Error("No supported diagnostic endpoints available.");
        }
        capabilities = data;
        syncEndpoint();
    } catch (error) {
        capabilities = null;
        el("state").textContent = error.message;
    }
}

function syncEndpoint() {
    const endpoint = capabilities?.endpoints[el("protocol").value];
    el("run").disabled = !endpoint;
    if (!endpoint) return;
    const url = new URL(endpoint);
    el("port").value = url.port;
    el("path").value = url.pathname;
    el("manualIp").value = url.hostname;
}
el("mode").addEventListener("change", () => {
    const dns = el("mode").value === "dns";
    el("manualIp").disabled = dns;
    el("resolve").disabled = !dns;
    el("ip").disabled = !dns;
});
el("hostname").addEventListener("input", () => {
    resolvedHostname = "";
    el("ip").replaceChildren();
});
el("stop").addEventListener("click", () => { stopped = true; });
el("resolve").addEventListener("click", async () => {
    el("resolve").disabled = true;
    const hostname = el("hostname").value.trim();
    resolvedHostname = "";
    el("ip").replaceChildren();
    try {
        const response = await fetch("./api-async/resolve", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({hostname})
        });
        const raw = await response.text();
        let result;
        try { result = JSON.parse(raw); }
        catch { throw new Error(`API returned HTTP ${response.status} with a non-JSON response`); }
        if (!response.ok) throw new Error(JSON.stringify(result.detail));
        if (hostname !== el("hostname").value.trim()) return;
        const supported = result.addresses.filter(ip => ip === "127.0.0.1");
        el("ip").replaceChildren(...supported.map(ip => new Option(ip, ip)));
        if (!supported.length) throw new Error("No supported local address returned.");
        resolvedHostname = hostname;
        el("state").textContent = "Resolved: " + supported.join(", ");
    } catch (error) {
        el("state").textContent = error.message;
    } finally {
        el("resolve").disabled = el("mode").value !== "dns";
    }
});
el("method").addEventListener("change", () => {
    const post = el("method").value === "POST";
    el("payload").disabled = !post;
    el("contentType").disabled = !post;
});
el("protocol").addEventListener("change", () => {
    syncEndpoint();
});
el("diagnostic").addEventListener("submit", async event => {
    event.preventDefault();
    if (el("run").disabled || !capabilities) return;
    const path = el("path").value;
    if (!path.startsWith("/") || path.startsWith("//")) {
        el("state").textContent = "Enter an absolute HTTP path.";
        return;
    }
    const dns = el("mode").value === "dns";
    const selected = (dns ? el("ip").value : el("manualIp").value).trim();
    if (!selected || (dns && resolvedHostname !== el("hostname").value.trim())) {
        el("state").textContent = "Enter an IP or resolve the current hostname first.";
        return;
    }
    if (selected !== "127.0.0.1") {
        el("state").textContent = "Invalid IP address.";
        return;
    }
    const endpoint = capabilities.endpoints[el("protocol").value];
    if (!endpoint || new URL(endpoint).hostname !== selected) return;
    const method = el("method").value;
    const body = {
        url: endpoint,
        hostname: el("hostname").value.trim(),
        method,
        payload: method === "POST" ? el("payload").value : "",
        content_type: el("contentType").value,
        verify_ssl: el("verifySsl").checked,
        preview: el("preview").checked,
        timeout: Number(el("timeout").value) / 1000
    };
    const count = Number(el("count").value);
    if (!Number.isInteger(count) || count < 1 || count > 1) return;

    const duration = Number(el("duration")?.value ?? 0);
    if (!Number.isInteger(duration) || duration < 0 || duration > 120) return;
    const startTime = performance.now();
    const deadline = duration === 0 ? Infinity : startTime + duration * 1000;

    stopped = false;
    el("stop").disabled = false;
    el("run").disabled = true;
    el("state").textContent = "Running diagnostic...";
    el("results").replaceChildren();
    let completed = 0, successful = 0, failed = 0, apiErrors = 0;
    let totalSent = 0, totalReceived = 0;
    const latencies = [];
    let stopReason = "Running";
    function renderExecution() {
        const panel = el("execution");
        if (!panel) return;
        panel.replaceChildren();
        const stats = {
            request_count: `${completed} / ${count}`,
            successful_requests: successful,
            failed_requests: failed,
            api_errors: apiErrors,
            elapsed_seconds: ((performance.now() - startTime) / 1000).toFixed(2),
            stop_reason: stopReason,
            total_bytes_sent: totalSent,
            total_bytes_received: totalReceived,
            min_latency_ms: latencies.length ? Math.min(...latencies).toFixed(2) : "—",
            avg_latency_ms: latencies.length ? (latencies.reduce((a,b) => a+b, 0) / latencies.length).toFixed(2) : "—",
            max_latency_ms: latencies.length ? Math.max(...latencies).toFixed(2) : "—"
        };
        for (const [label, value] of Object.entries(stats)) {
            const dt = document.createElement("dt");
            const dd = document.createElement("dd");
            dt.textContent = label;
            dd.textContent = String(value);
            panel.append(dt, dd);
        }
    }
    renderExecution();
    try {
        for (let i = 0; i < count && !stopped; i++) {
        if (performance.now() >= deadline) break;
        el("state").textContent = `Request ${i + 1} / ${count}`;
        const response = await fetch("./api-async/diagnostic", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify(body)
        });
        const raw = await response.text();
        let result;
        try { result = JSON.parse(raw); }
        catch { throw new Error(`API returned HTTP ${response.status} with a non-JSON response`); }
        if (!response.ok) throw new Error(JSON.stringify(result.detail ?? result));
        completed++;
        if (!result.error && result.status >= 200 && result.status < 300) successful++;
        else failed++;
        totalSent += Number(result.body_bytes_sent) || 0;
        totalReceived += Number(result.body_bytes_received) || 0;
        if (!result.error && Number.isFinite(result.latency_ms)) latencies.push(result.latency_ms);
        renderExecution();
        el("results").replaceChildren();
        for (const [label, value] of Object.entries(result)) {
            const dt = document.createElement("dt");
            const dd = document.createElement("dd");
            dt.textContent = label;
            dd.textContent = value === null ? "—" : label === "latency_ms" ? Number(value).toFixed(2) : String(value);
            el("results").append(dt, dd);
        }
        if (result.error) { stopReason = "Transport error"; throw new Error(result.error); }
        if (i + 1 < count && !stopped) await new Promise(resolve => setTimeout(resolve, Math.min(1100, Math.max(0, deadline - performance.now()))));
        }
        stopReason = stopped ? "Stopped" : completed === count ? "Count reached" : "Duration reached";
        el("state").textContent = stopReason === "Count reached" ? "Diagnostic completed" : stopReason;
    } catch (error) {
        if (stopReason === "Running") { apiErrors++; stopReason = "API error"; }
        el("state").textContent = error.message;
    } finally {
        renderExecution();
        el("stop").disabled = true;
        syncEndpoint();
    }
});
loadCapabilities();
