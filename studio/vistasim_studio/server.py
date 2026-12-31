"""VistaSim Studio loopback server for a locally mounted, read-only scene collection."""

import argparse
import json
import logging
import mimetypes
import secrets
import shutil
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit

from .catalog import catalog
from .demo import pick_and_place
from .physics import SIDES, Session
from .unitree import MODEL

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"


class Server(ThreadingHTTPServer):
    request_queue_size = 64
    daemon_threads = True

    def __init__(self, scenes, port=19090):
        self.scenes = scenes
        self.sessions = {}
        self.lock = Lock()
        super().__init__(("127.0.0.1", port), Handler)

    def action(self, data):
        op = data["op"]
        if data.get("model", MODEL) != MODEL:
            raise ValueError("Unknown robot")
        now = monotonic()
        if op == "start":
            sim = Session(self.scenes[data["scene"]])
            token = secrets.token_hex(16)
            with self.lock:
                for k, (_, then) in list(self.sessions.items()):
                    if now - then > 3600:
                        del self.sessions[k]
                if len(self.sessions) >= 8:
                    raise ValueError("Close an unused tab and retry")
                self.sessions[token] = sim, now
            session = {
                "token": token,
                "movable": sorted(sim.movable),
                "parts": sim.inventory.parts,
                "fixtures": sim.inventory.actions,
                "plumbing": sim.plumbing,
                "views": sim.views,
                "start": sim.start,
                "reference": sim.reference,
                "frame": sim.frame(),
            }
            if sim.demo:
                session["motion"] = {side: pick_and_place(side) for side in SIDES}
            return session
        token = data["token"]
        with self.lock:
            if op == "end":
                self.sessions.pop(token, None)
                return {}
            if token not in self.sessions:
                raise ValueError("Session expired. Reload the page.")
            sim, _ = self.sessions[token]
            self.sessions[token] = sim, now
        with sim.lock:
            if op == "step":
                return sim.tick(data)
            if op == "reset":
                sim.reset()
            elif op == "home":
                sim.home()
            elif op == "select":
                sim.activate(data["key"])
            elif op == "place":
                if data["pose"] is not None and data.get("key"):
                    sim.activate(data["key"])
                sim.place(data["pose"])
                if sim.robot and "target" in data:
                    sim.clearance(data["target"])
            else:
                raise ValueError("Unknown action")
            return sim.frame()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "VistaSim-Studio"

    def log_message(self, *args):
        pass

    def valid_origin(self):
        host = self.headers.get("Host")
        return (
            host in (f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}")
            and self.headers.get("Origin") in (None, "http://" + host)
            and (
                self.headers.get("Sec-Fetch-Site") in (None, "none", "same-origin")
                or (self.command == "GET" and urlsplit(self.path).path in ("/", "/simple.html"))
            )
        )

    def respond(self, code, content_type, body):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header(
            "Content-Length", str(body.stat().st_size if isinstance(body, Path) else len(body))
        )
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        if isinstance(body, Path):
            with body.open("rb") as src:
                shutil.copyfileobj(src, self.wfile, 256 << 10)
        else:
            self.wfile.write(body)

    def send_json(self, body, status=200):
        self.respond(status, "application/json", json.dumps(body, allow_nan=False).encode())

    def do_GET(self):
        if not self.valid_origin():
            return self.send_error(403)
        name = urlsplit(self.path).path.removeprefix("/") or "index.html"
        if name == "api/catalog":
            return self.send_json(
                [{"key": s.key, "title": s.title, "kind": s.kind} for s in self.server.scenes.values()]
            )
        try:
            if name.startswith("designs/"):
                _, key, file = name.split("/", 2)
                payload = self.server.scenes[key].resource(file)
            elif name in {f"robot/{MODEL}/rig.json", f"robot/{MODEL}/cad.bin"}:
                payload = ROOT / "robots" / name.removeprefix("robot/")
            else:
                payload = (WEB / name).resolve()
                if (
                    not payload.is_relative_to(WEB)
                    or not payload.is_file()
                    or payload.suffix not in (".js", ".css", ".html", ".svg", ".png")
                ):
                    raise FileNotFoundError
            mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
            self.respond(200, mime, payload)
        except (ConnectionResetError, BrokenPipeError):
            # Navigation or a closed tab can cancel an in-flight HD texture.
            return
        except (KeyError, FileNotFoundError, ValueError):
            self.send_error(404)

    def do_POST(self):
        if not self.valid_origin() or self.path != "/api/action":
            return self.send_error(403)
        if self.headers.get_content_type() != "application/json":
            return self.send_error(415)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 8192:
                return self.send_error(413)
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                return self.send_json({"error": "Invalid command"}, 400)
            self.send_json(self.server.action(data))
        except (ConnectionResetError, BrokenPipeError):
            return
        except (KeyError, OSError, TypeError, IndexError):
            self.send_json({"error": "Missing scene file or invalid action"}, 400)
        except ValueError as exc:
            self.send_json({"error": str(exc)[:320]}, 400)
        except Exception:
            logging.getLogger(__name__).exception("Could not load or simulate scene")
            self.send_json({"error": "Simulation failed. See server log."}, 500)


def main():
    parser = argparse.ArgumentParser(
        prog="vistasim-studio",
        description="VistaSim Studio · Browse local scenes and control a simulated G1.",
        epilog="Run without --data for the built-in workbench. Studio runs on localhost.",
    )
    parser.add_argument(
        "--data", action="append", type=Path, help="Local VistaSim dataset, scenes folder or individual scene"
    )
    parser.add_argument("--port", type=int, default=19090, help="Local HTTP port (default 19090)")
    args = parser.parse_args()
    scenes = catalog()
    for root in args.data or []:
        try:
            batch = catalog(root)
        except (OSError, ValueError) as exc:
            parser.error(str(exc))
        overlap = (scenes.keys() & batch.keys()) - {"demo"}
        if overlap:
            parser.error("Duplicate scene: " + min(overlap))
        scenes.update(batch)
    with Server(scenes, args.port) as server:
        print(
            f"VistaSim Studio  http://127.0.0.1:{server.server_port}/  ({len(scenes) - 1} scenes + demo)",
            flush=True,
        )
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
