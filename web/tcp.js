"use strict";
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
        const port = Number(byId("tcpPort").value);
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
        state.textContent = "Connecting...";
        try {
            const response = await fetch("./api/tcp/diagnostic", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({ip, port, timeout})
            });
            const raw = await response.text();
            let result;
            try { result = JSON.parse(raw); }
            catch { throw new Error("API returned HTTP " + response.status + " with a non-JSON response"); }
            if (!response.ok) throw new Error(JSON.stringify(result.detail ?? result));
            for (const [label, value] of Object.entries(result)) {
                const dt = document.createElement("dt");
                const dd = document.createElement("dd");
                dt.textContent = label;
                dd.textContent = value === null ? "—" : label === "latency_ms" ? Number(value).toFixed(2) : String(value);
                results.append(dt, dd);
            }
            state.textContent = "Diagnostic completed: " + result.status;
        } catch (error) {
            state.textContent = error.message;
        } finally {
            running = false;
            tcpRun.disabled = false;
        }
    });
})();
