"use strict";

function parsePorts(input) {
    const ports = new Set();
    for (const token of input.split(",")) {
        const match = token.trim().match(/^(\d{1,5})(?:\s*-\s*(\d{1,5}))?$/);
        if (!match) throw new Error("Invalid port or range: " + token);
        const first = Number(match[1]);
        const last = Number(match[2] ?? match[1]);
        if (first < 1 || last > 65535 || first > last)
            throw new Error("Invalid port range: " + token);
        for (let port = first; port <= last; port++) {
            ports.add(port);
            if (ports.size > 100) throw new Error("Maximum 100 unique ports");
        }
    }
    return [...ports];
}

(() => {
    const byId = id => document.getElementById(id);
    const httpTab = byId("httpTab");
    const tcpTab = byId("tcpTab");
    const httpPanel = byId("httpPanel");
    const tcpPanel = byId("tcpPanel");
    const tcpRun = byId("tcpRun");
    let running = false;

    function selectTab(tcp) {
        if (running || byId("run").disabled) return;
        httpPanel.hidden = tcp;
        tcpPanel.hidden = !tcp;
        httpTab.setAttribute("aria-pressed", String(!tcp));
        tcpTab.setAttribute("aria-pressed", String(tcp));
    }

    httpTab.addEventListener("click", () => selectTab(false));
    tcpTab.addEventListener("click", () => selectTab(true));

    byId("diagnostic").addEventListener("submit", event => {
        if (!tcpPanel.hidden) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, true);

    tcpRun.addEventListener("click", async () => {
        if (running || byId("run").disabled) return;
        const dns = byId("mode").value === "dns";
        const ip = (dns ? byId("ip").value : byId("manualIp").value).trim();
        const timeout = Number(byId("tcpTimeout").value) / 1000;
        const state = byId("tcpState");
        const results = byId("tcpResults");
        if (!ip || (dns && resolvedHostname !== byId("hostname").value.trim())) {
            state.textContent = "Enter an IP or resolve the current hostname first.";
            return;
        }
        if (!byId("tcpPort").reportValidity() || !byId("tcpTimeout").reportValidity()) return;
        running = true;
        tcpRun.disabled = true;
        results.replaceChildren();
        state.textContent = "Validating selection...";
        try {
            const ports = parsePorts(byId("tcpPort").value);
            const validation = await fetch("./api/tcp/validate", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({ip, ports})
            });
            const selection = await validation.json();
            if (!validation.ok) throw new Error(JSON.stringify(selection.detail ?? selection));
            if (selection.count !== 1) {
                state.textContent = "Validated " + selection.count + " unique ports. Multiple-port execution is not enabled.";
                return;
            }
            const port = selection.ports[0];
            state.textContent = "Connecting...";
            const response = await fetch("./api/tcp/diagnostic", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({ip, ports: [port], timeout})
            });
            const raw = await response.text();
            let result;
            try { result = JSON.parse(raw); }
            catch { throw new Error("API returned HTTP " + response.status + " with a non-JSON response"); }
            if (!response.ok) throw new Error(JSON.stringify(result.detail ?? result));
            const entries = Array.isArray(result.results) ? result.results : [result];
            for (const entry of entries) {
                for (const [label, value] of Object.entries(entry)) {
                    const dt = document.createElement("dt");
                    const dd = document.createElement("dd");
                    dt.textContent = label;
                    dd.textContent = value === null ? "—" : label === "latency_ms" ? Number(value).toFixed(2) : String(value);
                    results.append(dt, dd);
                }
            }
            state.textContent = "Diagnostic completed: " + entries.length + " result(s)";
        } catch (error) {
            state.textContent = error.message;
        } finally {
            running = false;
            tcpRun.disabled = false;
        }
    });
})();
