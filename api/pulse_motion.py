"""Vercel entrypoint; keep the local Python motion program unchanged."""
from http.server import BaseHTTPRequestHandler
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

_spec = spec_from_file_location(
    "pulse_motion_core", Path(__file__).with_name("pulse-motion.py")
)
_core = module_from_spec(_spec)
_spec.loader.exec_module(_core)


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        return _core.handler.do_POST(self)

    def reply(self, status, data):
        return _core.handler.reply(self, status, data)

    def log_message(self, *args):
        pass
