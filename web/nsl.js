"use strict";
const el = id => document.getElementById(id);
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
    const ip = el("ip").value === "::1" ? "[::1]" : "127.0.0.1";
    const method = el("method").value;
    const body = {
        url: el("protocol").value + "://" + ip + ":" + el("port").value + path,
        method,
        payload: method === "POST" ? el("payload").value : "",
        content_type: el("contentType").value,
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
        const result = await response.json();
        if (!response.ok) throw new Error(JSON.stringify(result.detail));
        for (const [label, value] of Object.entries(result)) {
            const dt = document.createElement("dt");
            const dd = document.createElement("dd");
            dt.textContent = label;
            dd.textContent = value === null ? "—" : String(value);
            el("results").append(dt, dd);
        }
        el("state").textContent = result.error ? "Diagnostic failed" : "Diagnostic completed";
    } catch (error) {
        el("state").textContent = error.message;
    } finally {
        el("run").disabled = false;
    }
});
