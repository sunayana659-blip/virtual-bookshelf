"""Serves the bookshelf and keeps one shared copy of your changes, so every device
(desktop, phone, tablet) on the same Wi-Fi sees the same shelves.

    python3 server.py            # then open http://localhost:8000, or http://<this Mac's IP>:8000 on a phone

Changes (added / removed books, genres, ratings, tags, covers) are saved to
library-edits.json next to this file.
"""

import json
import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
EDITS_FILE = os.path.join(ROOT, "library-edits.json")
API_PATH = "/api/edits"
MAX_BODY = 40 * 1024 * 1024  # uploaded covers travel inside the edits, so allow room
lock = threading.Lock()
seen = set()  # devices that have connected, for the log


def read_store():
    try:
        with open(EDITS_FILE, encoding="utf-8") as f:
            data = json.load(f)
        return {"version": int(data.get("version", 0)), "edits": data.get("edits") or {}}
    except FileNotFoundError:
        return {"version": 0, "edits": {}}


def write_store(store):
    tmp = EDITS_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(store, f, ensure_ascii=False)
    os.replace(tmp, EDITS_FILE)  # all at once, so a crash never leaves half a file


class Handler(SimpleHTTPRequestHandler):
    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?")[0] == API_PATH:
            ip = self.client_address[0]
            if ip not in seen:
                seen.add(ip)
                sys.stderr.write("device connected and sharing changes: %s\n" % ip)
            with lock:
                store = read_store()
            # ?since=<version>: a quick "anything new?" check that skips the data when nothing changed
            since = parse_qs(urlparse(self.path).query).get("since", [None])[0]
            if since is not None and since == str(store["version"]):
                return self.send_json(200, {"version": store["version"], "unchanged": True})
            return self.send_json(200, store)
        if os.path.basename(self.path.split("?")[0]).startswith("library-edits.json"):
            return self.send_error(404)  # only through the API
        return super().do_GET()

    def do_PUT(self):
        if self.path.split("?")[0] != API_PATH:
            return self.send_error(405)
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BODY:
            return self.send_json(413, {"error": "too large"})
        try:
            body = json.loads(self.rfile.read(length))
            base, edits = body["base"], body["edits"]
            if not isinstance(edits, dict):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return self.send_json(400, {"error": "bad request"})
        with lock:
            store = read_store()
            if base != store["version"]:
                # someone else saved first: send theirs back so the page can merge and retry
                return self.send_json(409, store)
            store = {"version": store["version"] + 1, "edits": edits}
            write_store(store)
        return self.send_json(200, {"version": store["version"]})

    def end_headers(self):
        # always fetch the latest page and scripts, so phones don't keep an old copy
        if not self.path.startswith(API_PATH):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        if self.path.startswith(API_PATH) and self.command == "PUT" and args and str(args[1]) == "200":
            sys.stderr.write("saved changes from %s\n" % self.client_address[0])


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    server = ThreadingHTTPServer(("0.0.0.0", port), partial(Handler, directory=ROOT))
    print(f"Bookshelf on http://localhost:{port}  (changes saved to library-edits.json)", flush=True)
    server.serve_forever()
