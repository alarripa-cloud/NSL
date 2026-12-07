<?php require_once("auth.php");  ?>

<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NSL — Network Stress Lab</title>
<link rel="stylesheet" href="nsl.css">
<script src="nsl_async.js" defer></script>
</head>
<body><main>
<header><h1>NSL</h1><p>Network Stress Lab · Async loopback prototype</p></header>
<form id="diagnostic">
<fieldset><legend>Target configuration</legend>
<label>Destination mode <select id="mode"><option value="ip">IP</option><option value="dns">DNS</option></select></label>
<label>Hostname (optional in IP mode) <input id="hostname" value="localhost" readonly maxlength="253"></label>
<label>Manual IP <input id="manualIp" value="127.0.0.1" readonly></label>
<button id="resolve" type="button" disabled>Resolve</button>
<label>IP address <select id="ip" disabled></select></label>
</fieldset>
<fieldset><legend>Test configuration</legend>
<label>Protocol <select id="protocol"><option>http</option><option>https</option></select></label>
<label><input type="checkbox" id="verifySsl" checked> Verify SSL certificate</label>
<label><input type="checkbox" id="preview"> Response body preview</label>
<label>Method <select id="method"><option>GET</option><option>POST</option></select></label>
<label>Location / HTTP path <input id="path" value="/" readonly required></label>
<label>Port <input id="port" type="number" min="1" max="65535" value="8888" readonly required></label>
<label>Threads <input type="number" value="1" disabled></label>
<label>Request count <input id="count" type="number" min="1" max="1" value="1" readonly required></label>
<label>Requests per second <input type="number" value="1" disabled></label>
<label>Timeout (ms) <input id="timeout" type="number" min="100" max="5000" value="3000" required></label>
<label>Duration (seconds, 0 = disabled) <input id="duration" type="number" min="0" max="120" step="1" value="0" required></label>
<label>Content-Type <select id="contentType" disabled><option>text/html</option><option>application/json</option></select></label>
<label>Payload <textarea id="payload" maxlength="4096" disabled></textarea></label>
<label>Custom headers <textarea disabled></textarea></label>
</fieldset>
<button id="run" type="submit">Run diagnostic</button>
<button id="stop" type="button" disabled>Stop</button>
</form>
<p id="state" role="status">Idle — authorized endpoint diagnostic</p>
<fieldset><legend>Execution statistics</legend><dl id="execution"></dl></fieldset>
<fieldset><legend>HTTP response statistics</legend><dl id="results"></dl></fieldset>
</main></body></html>
