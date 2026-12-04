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

The current implementation supports individual HTTP/HTTPS GET and POST diagnostics against loopback endpoints only. Concurrent diagnostics are rejected and a minimum interval of one second is enforced. The architecture above describes the intended project, not all currently implemented features.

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
