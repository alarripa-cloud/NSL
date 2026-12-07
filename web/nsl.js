"use strict";
const el = id => document.getElementById(id);
let stopped = false;
let resolvedHostname = "";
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
        const response = await fetch("./api/resolve", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({hostname})
        });
        const result = await response.json();
        if (!response.ok) throw new Error(JSON.stringify(result.detail));
        if (hostname !== el("hostname").value.trim()) return;
        el("ip").replaceChildren(...result.addresses.map(ip => new Option(ip, ip)));
        resolvedHostname = hostname;
        el("state").textContent = "Resolved: " + result.addresses.join(", ");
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
    el("port").value = el("protocol").value === "https" ? "443" : "80";
});
el("diagnostic").addEventListener("submit", async event => {
    event.preventDefault();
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
    if (!/^[0-9a-fA-F:.]+$/.test(selected)) {
        el("state").textContent = "Invalid IP address.";
        return;
    }
    const ip = selected.includes(":") ? "[" + selected + "]" : selected;
    const method = el("method").value;
    const body = {
        url: el("protocol").value + "://" + ip + ":" + el("port").value + path,
        hostname: el("hostname").value.trim(),
        method,
        payload: method === "POST" ? el("payload").value : "",
        content_type: el("contentType").value,
        verify_ssl: el("verifySsl").checked,
        preview: el("preview").checked,
        timeout: Number(el("timeout").value) / 1000
    };
    const count = Number(el("count").value);
    if (!Number.isInteger(count) || count < 1 || count > 100) return;

    const duration = Number(el("duration")?.value ?? 0);
    if (!Number.isInteger(duration) || duration < 0 || duration > 120) return;
    const deadline = duration === 0 ? Infinity : performance.now() + duration * 1000;

    stopped = false;
    el("stop").disabled = false;
    el("run").disabled = true;
    el("state").textContent = "Running diagnostic...";
    el("results").replaceChildren();
    let completed = 0;
    const counterLabel = document.createElement("dt");
    const counterValue = document.createElement("dd");
    counterLabel.textContent = "request_count";
    counterValue.textContent = `0 / ${count}`;
    el("results").append(counterLabel, counterValue);
    try {
        for (let i = 0; i < count && !stopped; i++) {
        if (performance.now() >= deadline) break;
        el("state").textContent = `Request ${i + 1} / ${count}`;
        const response = await fetch("./api/diagnostic", {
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
        counterValue.textContent = `${completed} / ${count}`;
        el("results").replaceChildren(counterLabel, counterValue);
        for (const [label, value] of Object.entries(result)) {
            const dt = document.createElement("dt");
            const dd = document.createElement("dd");
            dt.textContent = label;
            dd.textContent = value === null ? "—" : label === "latency_ms" ? Number(value).toFixed(2) : String(value);
            el("results").append(dt, dd);
        }
        if (result.error) throw new Error(result.error);
        if (i + 1 < count && !stopped) await new Promise(resolve => setTimeout(resolve, Math.min(1100, Math.max(0, deadline - performance.now()))));
        }
        el("state").textContent = stopped ? "Stopped" : completed === count ? "Diagnostic completed" : "Duration reached";
    } catch (error) {
        el("state").textContent = error.message;
    } finally {
        el("stop").disabled = true;
        el("run").disabled = false;
    }
});
