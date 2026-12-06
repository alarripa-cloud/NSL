"use strict";
const el = id => document.getElementById(id);
el("resolve").addEventListener("click", async () => {
    el("resolve").disabled = true;
    try {
        const response = await fetch("./api/resolve", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({hostname: el("hostname").value.trim()})
        });
        const result = await response.json();
        if (!response.ok) throw new Error(JSON.stringify(result.detail));
        const options = ["127.0.0.1", "::1", "192.168.0.42"].map(ip => new Option(ip, ip));
        for (const ip of result.addresses) {
            if (["127.0.0.1", "::1", "192.168.0.42"].includes(ip)) continue;
            const option = new Option(ip === "83.254.30.4" ? ip : ip + " (DNS only)", ip);
            option.disabled = ip !== "83.254.30.4";
            options.push(option);
        }
        el("ip").replaceChildren(...options);
        if (result.addresses.includes("83.254.30.4")) el("ip").value = "83.254.30.4";
        el("state").textContent = "Resolved: " + result.addresses.join(", ");
    } catch (error) {
        el("state").textContent = error.message;
    } finally {
        el("resolve").disabled = false;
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
    const selected = el("ip").value;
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
    el("run").disabled = true;
    el("state").textContent = "Running diagnostic...";
    el("results").replaceChildren();
    try {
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
        for (const [label, value] of Object.entries(result)) {
            const dt = document.createElement("dt");
            const dd = document.createElement("dd");
            dt.textContent = label;
            dd.textContent = value === null ? "—" : label === "latency_ms" ? Number(value).toFixed(2) : String(value);
            el("results").append(dt, dd);
        }
        el("state").textContent = result.error ? "Diagnostic failed" : "Diagnostic completed";
    } catch (error) {
        el("state").textContent = error.message;
    } finally {
        el("run").disabled = false;
    }
});
