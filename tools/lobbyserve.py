"""APEX lobby test server: the game folder plus a stand-in for the online parts, so two browser tabs can meet in a lobby
without Supabase or Vercel.  python3 tools/lobbyserve.py 8651  ->  http://localhost:8651 (host) and http://127.0.0.1:8651 (guest), and http://[::1]:8651
(a third): one origin, one localStorage, one player each.
- /api/config, /api/time, /api/player answer like the real functions (no database: the leaderboard says "offline").
- /rt/<channel>: a tiny realtime relay (presence and broadcast) for tools/lobbymock.js, which index.html loads instead of
  supabase-js (window.APEX_SB_LIB, see js/net.js). Presence goes when a tab untracks or stops polling for 60 s
  (building a track blocks a tab for 10 s and more).
No caching, like serve.py."""
import http.server, socketserver, socket, errno, os, sys, json, time, uuid, secrets, threading
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8651
LOCK = threading.Lock()
CH = {}      # channel -> { 'pres': {key: {'meta':..., 'seen': t}}, 'msgs': [(seq, from, payload)], 'seq': n, 'pv': presence version }

def chan(name):
    return CH.setdefault(name, {'pres': {}, 'msgs': [], 'seq': 0, 'pv': 0})

class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate'); self.send_header('Expires', '0')
        super().end_headers()
    def log_message(self, *a): pass
    def j(self, code, obj):
        b = json.dumps(obj).encode(); self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def body(self):
        n = int(self.headers.get('Content-Length') or 0); return json.loads(self.rfile.read(n) or b'{}') if n else {}
    def do_GET(self):
        p, _, q = self.path.partition('?'); qs = dict(x.split('=', 1) for x in q.split('&') if '=' in x)
        if p == '/api/config': return self.j(200, {'url': 'http://mock', 'key': 'mock'})
        if p == '/api/time': return self.j(200, {'t': int(time.time() * 1000)})
        if p == '/api/board': return self.j(503, {'error': 'no database (lobby test server)'})
        if p == '/api/ranks': return self.j(503, {'error': 'no database (lobby test server)'})      # (no emblems: the lobby as without a server)
        if p == '/api/challenge': return self.j(503, {'error': 'no database (lobby test server)'})      # (WOCHE offline: the week from the browser's clock)
        if p == '/api/ghost': return self.j(404, {'error': 'no database (lobby test server)'})
        if p.startswith('/rt/'):      # poll: presence and the messages after `since`, long-polled up to 3 s
            name, key, since, pv = p[4:], qs.get('client', ''), int(qs.get('since', '0')), int(qs.get('pv', '-1'))
            t0 = time.time()
            while True:
                with LOCK:
                    c = chan(name); now = time.time()
                    if key in c['pres']: c['pres'][key]['seen'] = now
                    gone = [k for k, v in c['pres'].items() if now - v['seen'] > 60]
                    for k in gone: del c['pres'][k]
                    if gone: c['pv'] += 1
                    msgs = [m for m in c['msgs'] if m[0] > since and m[1] != key] if since >= 0 else []      # (since -1: a new subscriber, nothing from before)
                    out = {'seq': c['seq'], 'pv': c['pv'], 'presence': {k: v['meta'] for k, v in c['pres'].items()}, 'msgs': [m[2] for m in msgs]}
                if msgs or out['pv'] != pv or time.time() - t0 > 3: return self.j(200, out)
                time.sleep(0.05)
        if p == '/index.html' or p == '/':      # the game, with the realtime stand-in switched in
            with open('index.html', 'rb') as f: html = f.read()
            html = html.replace(b'<head>', b'<head><script>window.APEX_SB_LIB="/tools/lobbymock.js";</script>', 1)
            self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Length', str(len(html))); self.end_headers(); self.wfile.write(html); return
        return super().do_GET()
    def do_POST(self):
        p = self.path.partition('?')[0]; b = self.body()
        if p == '/api/player':
            if b.get('player'): return self.j(200, {'id': b['player']['id'], 'name': b.get('name') or 'Rider'})
            return self.j(200, {'id': str(uuid.uuid4()), 'secret': secrets.token_hex(24), 'name': b.get('name') or 'Rider'})
        if p == '/api/run': return self.j(503, {'error': 'no database (lobby test server)'})
        if p.startswith('/rt/'):
            name, op, key = p[4:], b.get('op'), b.get('client', '')
            with LOCK:
                c = chan(name)
                if op == 'track': c['pres'][key] = {'meta': b.get('meta'), 'seen': time.time()}; c['pv'] += 1
                elif op == 'untrack': c['pres'].pop(key, None); c['pv'] += 1
                elif op == 'send': c['seq'] += 1; c['msgs'].append((c['seq'], key, b.get('payload'))); c['msgs'] = c['msgs'][-200:]
                seq = c['seq']
            return self.j(200, {'ok': True, 'seq': seq})
        return self.j(404, {'error': 'not found'})

socketserver.ThreadingTCPServer.allow_reuse_address = True
class H6(socketserver.ThreadingTCPServer): address_family = socket.AF_INET6
try:      # http://[::1]:PORT too: a third origin for a third rider (tools/ui/lobby_rules.check.mjs); loopback only, like 127.0.0.1
    s6 = H6(('::1', PORT), H); threading.Thread(target=s6.serve_forever, daemon=True).start()
except OSError as e:
    if e.errno == errno.EADDRINUSE: sys.exit(1)      # (another server has the port on ::1: 'localhost' could reach it - the checks take another port)
with socketserver.ThreadingTCPServer(('127.0.0.1', PORT), H) as httpd: httpd.serve_forever()
