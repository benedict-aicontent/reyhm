"""Test server: serves app/ and imitates Supabase's rpc endpoint on top of a real PostgreSQL."""
import json, os, subprocess, sys, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

PSQL = os.environ["PSQL"].split()

def lit(text):
    return "'" + text.replace("'", "''") + "'"

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}
    def log_message(self, *a): pass
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        sql = (f"set role anon; select public.sync_docs({lit(body['p_code'])}, {int(body['p_since'])}, "
               f"{lit(json.dumps(body['p_changes']))}::jsonb);")
        run = subprocess.run(PSQL + ["-qtA", "-v", "ON_ERROR_STOP=1"], input=sql, capture_output=True, text=True)
        status, out = 200, run.stdout.strip()
        if run.returncode:
            status, out = 400, json.dumps({"message": run.stderr.split("ERROR:")[-1].split("\n")[0].strip()})
        self.send_response(status); self.send_header("Content-Type", "application/json"); self.end_headers()
        self.wfile.write(out.encode())

ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])),
                    functools.partial(Handler, directory=sys.argv[2])).serve_forever()
