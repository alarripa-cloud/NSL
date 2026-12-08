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

        state.textContent = "Connecting to " + selection.count + " port(s)...";
        const response = await fetch("./api/tcp/diagnostic", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({ip, ports: selection.ports, timeout})
        });
        const raw = await response.text();
        let result;
        try { result = JSON.parse(raw); }
        catch { throw new Error("API returned HTTP " + response.status + " with a non-JSON response"); }
        if (!response.ok) throw new Error(JSON.stringify(result.detail ?? result));

        const entries = Array.isArray(result.results) ? result.results : [result];
        const summary = document.createElement("div");
        summary.className = "tcp-summary";
        const destination = document.createElement("p");
        destination.className = "tcp-destination";
        destination.textContent = "Destination: " + (result.ip ?? entries[0]?.ip ?? "—");
        results.append(destination, summary);

        const counts = [
            ["Connections", entries.length],
            ["Open", entries.filter(entry => entry.status === "open").length],
            ["Refused", entries.filter(entry => entry.status === "refused").length],
            ["Other", entries.filter(entry => !["open", "refused"].includes(entry.status)).length]
        ];
        for (const [label, count] of counts) {
            const item = document.createElement("div");
            const name = document.createElement("span");
            const value = document.createElement("strong");
            name.textContent = label;
            value.textContent = String(count);
            item.append(name, value);
            summary.append(item);
        }

        const scroll = document.createElement("div");
        scroll.className = "tcp-table-scroll";
        const table = document.createElement("table");
        table.className = "tcp-table";
        table.setAttribute("aria-label", "TCP connection results");
        const header = table.createTHead().insertRow();
        for (const label of ["Port", "Status", "Latency (ms)", "Error"]) {
            const th = document.createElement("th");
            th.scope = "col";
            th.textContent = label;
            header.append(th);
        }
        const body = table.createTBody();
        for (const entry of entries) {
            const row = body.insertRow();
            const values = [entry.port, entry.status,
                entry.latency_ms == null ? "—" : Number(entry.latency_ms).toFixed(2),
                entry.error ?? "—"];
            for (const [index, value] of values.entries()) {
                const cell = row.insertCell();
                cell.textContent = String(value ?? "—");
                if (index === 1) {
                    cell.className = entry.status === "open" ? "tcp-open" :
                        entry.status === "refused" ? "tcp-refused" : "tcp-other";
                }
            }
        }
        scroll.append(table);
        results.append(scroll);
        state.textContent = "Diagnostic completed: " + entries.length + " result(s)";
    } catch (error) {
        state.textContent = error.message;
    } finally {
        running = false;
        tcpRun.disabled = false;
    }
});
    
})();
