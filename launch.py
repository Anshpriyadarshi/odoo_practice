"""Start one Odoo 19 instance for a dedicated database. Never expose setup."""
import os
import re
import secrets
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import unquote, urlsplit

import psycopg2

root = Path(__file__).resolve().parent
os.chdir(root)
uri = urlsplit(os.environ.pop("DATABASE_URL"))
dbname = uri.path.lstrip("/")
if not re.fullmatch(r"[A-Za-z0-9_]+", dbname):
    raise ValueError("Invalid database name")
host = uri.hostname.replace("-pooler.", ".")
os.environ.update(PGDATABASE=dbname, PGHOST=host, PGPORT=str(uri.port or 5432),
                  PGUSER=unquote(uri.username), PGPASSWORD=unquote(uri.password),
                  PGSSLMODE="disable" if host == "127.0.0.1" else "verify-full",
                  PGSSLROOTCERT="/etc/ssl/certs/ca-certificates.crt", PGCONNECT_TIMEOUT="25")
port = int(os.environ.get("PORT", "10000"))
conf = Path(tempfile.mkdtemp())/"odoo.conf"
conf.write_text(f"""[options]
addons_path = {root}/addons
admin_passwd = {secrets.token_urlsafe(48)}
list_db = False
proxy_mode = True
db_maxconn = 10
workers = 0
max_cron_threads = 0
http_port = {port}
http_interface = 0.0.0.0
limit_time_real = 300
""")
conf.chmod(0o600)
args = ["-c", str(conf), "-d", dbname]
with psycopg2.connect("") as db:
    with db.cursor() as cur:
        cur.execute("SELECT to_regclass('public.ir_module_module')")
        ready = bool(cur.fetchone()[0])
        if ready:
            cur.execute("SELECT state FROM ir_module_module WHERE name='repairflow'")
            ready = cur.fetchone() == ("installed",)
db.close()
if not ready:
    print("Initialising RepairFlow before opening the HTTP port.")
    subprocess.run(["odoo", *args, "--no-http", "--stop-after-init", "-i", "repairflow",
                    "--without-demo"], check=True)
with (root/"configure.py").open() as setup:
    subprocess.run(["odoo", "shell", *args, "--no-http"], stdin=setup, check=True)
for name in list(os.environ):
    if name.startswith("RF_") and name.endswith("_PASSWORD"):
        os.environ.pop(name)
if os.environ.get("RF_HEARTBEAT") == "1":
    subprocess.Popen([sys.executable, str(root/"heartbeat.py")],
                     env={"RENDER_EXTERNAL_URL": os.environ["RENDER_EXTERNAL_URL"],
                          "PORT": str(port), "PYTHONUNBUFFERED":"1"})
print("Starting RepairFlow on port", port)
os.execvp("odoo", ["odoo", *args])
