#!/usr/bin/env python3
"""Static server for the Playwright run.

`python -m http.server` keeps a listen backlog of 5, so a parallel test run
overflowed it and pages loaded without their stylesheets. That produced
dozens of failures that were about the harness, not the site.
"""
import functools, http.server, pathlib, socketserver, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent / ".serve"

class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 512

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8898
    handler = functools.partial(Quiet, directory=str(ROOT))
    Server(("127.0.0.1", port), handler).serve_forever()
