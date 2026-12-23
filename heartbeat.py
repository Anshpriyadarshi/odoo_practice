"""Check the public URL every ten minutes without opening a database transaction."""
import os
import time
from urllib.request import urlopen
from urllib.parse import urlsplit

base = os.environ["RENDER_EXTERNAL_URL"].rstrip("/")
url = urlsplit(base)
if url.scheme != "https" or not url.hostname.endswith(".onrender.com"):
    raise ValueError("Expected the service's Render URL")
path = "/repairflow/static/pulse.txt"

def ping(origin):
    with urlopen(origin + path + "?t=" + str(int(time.time())), timeout=20) as r:
        if r.status != 200 or r.read(64).strip() != b"repairflow-ready":
            raise ValueError("Invalid health response")

for _ in range(120):
    try:
        ping("http://127.0.0.1:"+os.environ["PORT"])
        break
    except Exception:
        time.sleep(3)
while True:
    try:
        ping(base)
        print("RepairFlow heartbeat HTTP 200. Next check in 600 seconds.")
        time.sleep(600)
    except Exception as exc:
        print("Heartbeat unavailable:", type(exc).__name__, "retry in 60 seconds.")
        time.sleep(60)
