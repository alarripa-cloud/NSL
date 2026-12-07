# NSL

NSL (Network Stress Lab) is a Python 3.11-based network testing and diagnostics platform featuring a PHP web dashboard, controlled TCP/UDP/HTTP testing, and real-time performance statistics.


# Layers: <br>

PHP / HTML / JavaScript
Configuration, test controls, live statistics

Python 3.11 API — FastAPI
Validation, job management, safety limits

Network testing engine
Bounded tests against authorized lab endpoints

# Proposed architecture

<img width="781" height="579" alt="image" src="https://github.com/user-attachments/assets/c052fe91-ad46-4b59-b4bc-51ea2222778f" />

## Current prototype

The current implementation supports individual HTTP/HTTPS GET and POST diagnostics against permitted endpoints. DNS resolution supports IPv4 and IPv6, and the HTTP worker supports hostname-based TLS verification, SNI, HTTP Host headers and optional response body previews. Concurrent diagnostics are rejected and a minimum interval of one second is enforced. The architecture above describes the intended project, not all currently implemented features.

## Deployment security and responsible use

- Use NSL only against systems you own or have permission to test.
- Protect both the dashboard and API with authentication and appropriate network access controls.
- Never expose an unauthenticated diagnostic endpoint.
- Requests originate from the backend host, not the browser. Review its network reachability and isolate the service appropriately.
- Keep TLS certificate verification enabled by default.
- Retain bounded request execution and server-side destination validation.
- The deployment administrator is responsible for reviewing and maintaining the security configuration.

## Backend installation

Copy the repository directory to `/opt/nsl`, then install the Python dependencies:

```bash
cd /opt/nsl
python3 -m venv .venv
. .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Create the dedicated service account if it does not already exist:

```bash
id nsl >/dev/null 2>&1 || sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin nsl
```

Ensure the service account can read the application and virtual environment. Install the service:

```bash
sudo cp deploy/nsl.service /etc/systemd/system/nsl.service
sudo systemctl daemon-reload
sudo systemctl enable --now nsl.service
```

Verify the backend:

```bash
systemctl status nsl.service --no-pager
curl http://127.0.0.1:8767/health
```

## Backend updates

For a Git checkout in /opt/nsl:

```bash
cd /opt/nsl
git pull --ff-only origin main
.venv/bin/python -m pip install -r requirements.txt
sudo systemctl restart nsl.service
```

If the service definition changes, review and copy it again, then run daemon-reload before restarting.

## Frontend

Deploy the files in `web/` separately. Nginx and PHP configuration are managed manually by the administrator. The example Nginx API location is restricted to loopback access. The backend listens on 127.0.0.1:8767.

The configuration JSON is currently a reference template and is not loaded by the engine. No installation or update scripts are required.


## Experimental asynchronous engine

The asynchronous prototype runs independently of the synchronous service. It supports single-request HTTP/HTTPS diagnostics against the local test endpoints on ports 8888 and 8889, localhost resolution, certificate verification, response previews and execution statistics.

Install `deploy/nsl-async.service` in `/etc/systemd/system/`, reload systemd and enable the service. The health endpoint is `http://127.0.0.1:8768/health`. Deploy `web/index_async.php` and `web/nsl_async.js` alongside the existing frontend and configure `/nsl/api-async/` with the same authentication and access restrictions as the existing API, proxying to `127.0.0.1:8768`.

The async worker owns its HTTPResult dataclass and does not import the synchronous worker. The prototype retains single-request execution and a one-second minimum request interval. It is not a drop-in replacement for the synchronous engine; retain the existing service and files. The temporary test endpoints are development infrastructure, not permanent service dependencies.
