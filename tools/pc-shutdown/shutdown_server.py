# shutdown_server.py — 프롬프트 랩 PC 종료 도우미 v3 (보안판)
# 둘 곳: ComfyUI 폴더가 아닌 별도 폴더(예: 문서\pc-shutdown)에 pc_shutdown_helper.bat 와 함께.
#   pc_shutdown_helper.bat                (인자 없음) 창 없이 조용히 켜진다 — 시작 프로그램 바로가기는 이걸로
#   pc_shutdown_helper.bat --pair         폰 연결 코드(6자리 · 10분 · 한 번만)를 보여 준다 — PC 앞에서 한 번
#   pc_shutdown_helper.bat --reset-token  토큰을 새로 만든다(예전 폰은 더 이상 못 끈다) + 연결 코드
# 기능: 즉시 종료 / 타이머(예약) 종료 / 예약 취소 / 상태 확인 / 폰 연결
# 기록: 같은 폴더의 helper.log (토큰은 앞 4자만, 연결 코드는 남기지 않는다)
#
# ⚠ 보안 (v3 — 2026-12 보안 사고 뒤 다시 만들었다)
#  · 이 PC 안(127.0.0.1)에서만 받는다. 폰은 Tailscale 로 들어온다 — 켜질 때 이것 하나만 등록한다:
#      tailscale serve --bg --set-path /shutdown http://localhost:8189
#    → 앱에 넣을 주소: https://<기기이름>.<tailnet>.ts.net/shutdown   (ComfyUI 의 / 는 건드리지 않는다)
#    ⛔ tailscale funnel 은 쓰지 말 것 — 인터넷 전체에 공개된다. 포트포워딩도 금지.
#  · 토큰은 처음 켜질 때 무작위로 만들어 token.txt 에 둔다(콘솔·기록엔 앞 4자만). 폰에는 6자리 연결 코드로 넘긴다.
#    연결 창구는 --pair / --reset-token 으로 켰을 때만 10분 열린다(pair.json 에 코드의 해시만 둔다).
#  · 토큰은 주소(?token=)가 아니라 머리글 X-Shutdown-Token 으로만 받는다. 비교는 hmac.compare_digest.
#  · 종료·취소·연결은 POST 만. GET 은 살아 있는지 확인만 한다.
#  · 프롬프트 랩 주소(ALLOWED_ORIGINS)에서 온 브라우저 요청만 받는다(CORS * 아님).
#  · 토큰·코드가 틀리면 1초 쉬고 401. 5번 틀리면 60초 동안 전부 막는다(429).
import hashlib, http.server, hmac, json, os, platform, secrets, shutil, socket, subprocess, sys, threading, time

HOST  = "127.0.0.1"   # 이 PC 안에서만 받음 — 폰은 tailscale serve --set-path /shutdown 으로 들어온다
PORT  = 8189
ALLOWED_ORIGINS = ["https://intionma.github.io"]   # 프롬프트 랩 주소 (끝에 / 없이)
PATH_PREFIX = "/shutdown"   # tailscale serve --set-path /shutdown 으로 붙였을 때의 경로 (앞부분이 붙어 와도 / 떼어져 와도 된다)

HERE = os.path.dirname(os.path.abspath(__file__))
TOKEN_FILE = os.path.join(HERE, "token.txt")
PAIR_FILE = os.path.join(HERE, "pair.json")        # 열린 연결 창구: 코드의 sha256 · 만료 시각 (코드 자체는 안 둔다)
PAIRED_FILE = os.path.join(HERE, "paired.txt")     # 마지막으로 폰을 연결한 시각(비밀 없음)
LOG_FILE = os.path.join(HERE, "helper.log")
LOG_MAX = 200 * 1024
MIN_TOKEN = 24
PAIR_SEC = int(os.environ.get("PL_PAIR_TTL") or 600)   # 연결 코드는 10분 (시험용으로만 줄인다)
MAX_FAILS, FAIL_WINDOW, LOCK_SEC, FAIL_DELAY = 5, 60, 60, 1.0
MAX_DELAY = 86400                                   # 예약은 최대 24시간
DRYRUN = os.environ.get("PL_SHUTDOWN_DRYRUN") == "1"   # 시험용 — 실제로 끄지 않고(serve 도 안 하고) 글만 남긴다
IS_WIN = platform.system() == "Windows"
VERSION = b"promptlab-shutdown v3"
ARGS = sys.argv[1:]
RESET = "--reset-token" in ARGS
WANT_PAIR = RESET or "--pair" in ARGS
_log_lock = threading.Lock()


def _out(msg):
    """콘솔에만 (pythonw 로 켜지면 콘솔이 없다 — 그때는 아무것도 안 한다)"""
    try:
        if sys.stdout is not None:
            print(msg); sys.stdout.flush()
    except Exception: pass


def log(msg):
    """콘솔 + helper.log. ⚠ 토큰 전체·연결 코드는 절대 여기로 보내지 않는다."""
    _out(msg)
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n"
    with _log_lock:
        try:
            if os.path.exists(LOG_FILE) and os.path.getsize(LOG_FILE) > LOG_MAX:
                with open(LOG_FILE, "rb") as f: f.seek(-LOG_MAX // 2, 2); tail = f.read()
                with open(LOG_FILE, "wb") as f: f.write(b"...(trimmed)\n" + tail[tail.find(b"\n") + 1:])
            with open(LOG_FILE, "a", encoding="utf-8") as f: f.write(line)
        except Exception: pass


def _bye(msg):
    log(msg)
    sys.exit(1)


def _write_secret(path, text):
    """0600 으로 새로 쓰고 한 번에 바꿔 끼운다(읽는 쪽이 반쯤 쓴 파일을 보지 않게)"""
    tmp = path + ".tmp"
    try: os.remove(tmp)
    except FileNotFoundError: pass
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f: f.write(text)
    os.replace(tmp, path)


def _read_token():
    with open(TOKEN_FILE, "r", encoding="utf-8") as f: t = f.read().strip()
    if len(t) < MIN_TOKEN or any(c.isspace() for c in t): raise ValueError("short")
    return t


def ensure_token():
    if os.path.exists(TOKEN_FILE) and not RESET:
        try: _read_token()
        except Exception:
            _bye("[X] token.txt 의 토큰이 비었거나 너무 짧습니다(%d자 이상 필요). pc_shutdown_helper.bat --reset-token 으로 새로 만드세요." % MIN_TOKEN)
        return False
    try: _write_secret(TOKEN_FILE, secrets.token_urlsafe(32) + "\n")   # 43자
    except Exception as e: _bye("[X] token.txt 를 만들 수 없습니다 (%s)." % e)
    return True


# ── 지금 토큰 — token.txt 가 바뀌면(--reset-token) 켜져 있는 도우미도 다음 요청부터 새 토큰을 쓴다 ──
_tok = {"mtime": None, "value": b""}


def current_token():
    try:
        m = os.stat(TOKEN_FILE).st_mtime_ns
        if m != _tok["mtime"]:
            _tok["value"] = _read_token().encode("utf-8"); _tok["mtime"] = m
            log("[i] token.txt 를 읽었어요 — 토큰 %s…" % _tok["value"][:4].decode())
    except Exception:
        pass   # 읽다 실패하면 직전 토큰을 그대로 쓴다(바꿔 끼우는 순간 등)
    return _tok["value"]


ALLOWED = set(o.strip().rstrip("/") for o in ALLOWED_ORIGINS if o and o.strip())
_lock = threading.Lock()
_fails = []          # 최근 실패 시각들
_locked_until = 0.0


def _sha(code):
    return hashlib.sha256(code.encode("utf-8")).hexdigest()


def read_pair():
    """열린 연결 창구 — 없거나 만료면 None"""
    try:
        with open(PAIR_FILE, "r", encoding="utf-8") as f: j = json.load(f)
        if isinstance(j, dict) and not j.get("used") and float(j.get("expires_at", 0)) > time.time() and len(str(j.get("sha256", ""))) == 64:
            return j
    except Exception: pass
    return None


def _run(cmd):
    if DRYRUN:
        log("[DRYRUN] " + " ".join(cmd)); return
    try: subprocess.run(cmd, check=False)
    except Exception as e: log("[!] 명령 실패: %s" % e)


def schedule_shutdown(delay_sec):
    delay_sec = max(0, min(MAX_DELAY, int(delay_sec)))
    if IS_WIN:
        _run(["shutdown", "/a"])                       # 기존 예약 있으면 취소
        _run(["shutdown", "/s", "/t", str(delay_sec)])
    else:
        mins = max(0, round(delay_sec / 60))
        _run(["sudo", "shutdown", "-h", "now" if mins == 0 else "+" + str(mins)])


def cancel_shutdown():
    _run(["shutdown", "/a"] if IS_WIN else ["sudo", "shutdown", "-c"])


def tailscale_serve():
    """폰에서 들어올 길을 연다 — /shutdown 경로 하나만. ComfyUI 의 / 와 다른 설정은 건드리지 않는다."""
    exe = shutil.which("tailscale")
    if not exe and IS_WIN:
        cand = r"C:\Program Files\Tailscale\tailscale.exe"
        if os.path.exists(cand): exe = cand
    argv = [exe or "tailscale", "serve", "--bg", "--set-path", "/shutdown", "http://localhost:%d" % PORT]
    if DRYRUN:
        log("[DRYRUN-SERVE] " + json.dumps(["tailscale"] + argv[1:])); return
    if not exe:
        log("[!] tailscale 명령을 못 찾았어요 — Tailscale 이 설치돼 있는지 확인하세요. 도우미는 계속 켜 둡니다."
            " 직접 등록: tailscale serve --bg --set-path /shutdown http://localhost:%d" % PORT); return
    try:
        kw = {"creationflags": 0x08000000} if IS_WIN else {}   # CREATE_NO_WINDOW — 숨은 실행에서 창이 번쩍이지 않게
        r = subprocess.run(argv, capture_output=True, text=True, timeout=15, **kw)
        if r.returncode == 0:
            log("[OK] tailscale serve: https://<이 PC>.<tailnet>.ts.net/shutdown → localhost:%d" % PORT)
        else:
            msg = ((r.stderr or "") + (r.stdout or "")).strip().replace("\n", " ")[:300]
            log("[!] tailscale serve 실패(코드 %s): %s — 도우미는 계속 켜 둡니다. 관리자 PowerShell 에서 직접: "
                "tailscale serve --bg --set-path /shutdown http://localhost:%d" % (r.returncode, msg, PORT))
    except subprocess.TimeoutExpired:
        log("[!] tailscale serve 가 15초 안에 끝나지 않았어요 — Tailscale 로그인을 확인하세요. 도우미는 계속 켜 둡니다.")
    except Exception as e:
        log("[!] tailscale serve 를 실행하지 못했어요 (%s). 도우미는 계속 켜 둡니다." % e)


def _locked():
    with _lock:
        return time.time() < _locked_until


def _note_fail():
    global _locked_until
    with _lock:
        now = time.time()
        _fails[:] = [t for t in _fails if now - t < FAIL_WINDOW] + [now]
        if len(_fails) >= MAX_FAILS:
            _locked_until = now + LOCK_SEC
            _fails.clear()
            log("[!] 토큰·코드가 %d번 틀려 %d초 동안 막습니다." % (MAX_FAILS, LOCK_SEC))


def _note_ok():
    with _lock:
        _fails.clear()


def _route(raw_path):
    """경로 정리 — tailscale serve --set-path /shutdown 은 앞부분을 떼어 넘길 수도, 붙여 넘길 수도 있다. 둘 다 받는다."""
    p = raw_path.split("?", 1)[0] or "/"
    if PATH_PREFIX and p.startswith(PATH_PREFIX + "/"):
        p = p[len(PATH_PREFIX):]                       # /shutdown/ping → /ping · /shutdown/shutdown → /shutdown
    return p.rstrip("/") or "/"


class H(http.server.BaseHTTPRequestHandler):
    server_version = "promptlab"
    sys_version = ""

    def _origin_ok(self):
        o = self.headers.get("Origin")
        return o is None or o.rstrip("/") in ALLOWED

    def _cors(self):
        o = (self.headers.get("Origin") or "").rstrip("/")
        if o in ALLOWED:
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "X-Shutdown-Token, X-Pair-Code, Content-Type")
            self.send_header("Access-Control-Max-Age", "600")

    def _send(self, code, body=b"ok", ctype="text/plain; charset=utf-8"):
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try: self.wfile.write(body)
        except Exception: pass

    def _body(self, limit):
        try: n = int(self.headers.get("Content-Length") or 0)
        except Exception: n = 0
        if n > limit: return None
        if n <= 0: return b""
        try: return self.rfile.read(n)
        except Exception: return b""

    def do_OPTIONS(self):
        self._send(204 if self._origin_ok() else 403, b"")

    def do_GET(self):
        # 상태 확인만 — 종료하지 않고 토큰도 안 받는다
        p = _route(self.path)
        if p in ("/", "/ping", PATH_PREFIX):
            self._send(200, VERSION)
        elif p == "/status":
            self._send(200, json.dumps({"v": 3, "pairing": read_pair() is not None}).encode(), "application/json")
        else:
            self._send(404, b"not found")

    def _do_pair(self):
        o = (self.headers.get("Origin") or "").rstrip("/")
        if not o or o not in ALLOWED:                  # 연결은 프롬프트 랩 화면에서만
            self._send(403, b"origin not allowed"); return
        raw = self._body(1024)
        if raw is None:
            self._send(413, b"too large"); return
        if _locked():
            self._send(429, b"too many attempts - wait"); return
        code = (self.headers.get("X-Pair-Code") or "").strip()
        if not code and raw:
            try:
                j = json.loads(raw.decode("utf-8"))
                code = str(j.get("code", "")).strip() if isinstance(j, dict) else ""
            except Exception: code = ""
        with _lock:                                    # 한 번에 하나만 — 코드는 한 번만 쓴다
            pj = read_pair()
            if not pj:
                self._send(410, b"pairing closed - run with --pair"); return
            ok = len(code) == 6 and code.isdigit() and hmac.compare_digest(_sha(code), str(pj["sha256"]))
            if ok:
                try: os.remove(PAIR_FILE)
                except FileNotFoundError:
                    self._send(410, b"pairing closed - run with --pair"); return
        if not ok:
            _note_fail(); time.sleep(FAIL_DELAY); self._send(401, b"bad code"); return
        _note_ok()
        try:
            with open(PAIRED_FILE, "w", encoding="utf-8") as f: f.write(time.strftime("%Y-%m-%d %H:%M:%S") + "\n")
        except Exception: pass
        tok = current_token()
        self._send(200, json.dumps({"token": tok.decode("utf-8")}).encode(), "application/json")
        log("[OK] 기기 연결됨 — 연결 창구를 닫았어요(그 코드는 이제 못 씁니다).")

    def do_POST(self):
        p = _route(self.path)
        if p == "/pair":
            self._do_pair(); return
        if self._body(4096) is None:
            self._send(413, b"too large"); return
        if not self._origin_ok():
            self._send(403, b"origin not allowed"); return
        if _locked():
            self._send(429, b"too many attempts - wait"); return
        tok = (self.headers.get("X-Shutdown-Token") or "").strip().encode("utf-8")
        cur = current_token()
        if not tok or not cur or not hmac.compare_digest(tok, cur):
            _note_fail(); time.sleep(FAIL_DELAY); self._send(401, b"bad token"); return
        _note_ok()
        if p == "/check":
            self._send(200, b"ok"); return              # 토큰 확인만 (종료 안 함)
        if p == "/cancel":
            self._send(200, b"cancelled"); log("[OK] 예약 취소 요청"); cancel_shutdown(); return
        if p in ("/", "/shutdown"):
            delay = 0
            for kv in (self.path.split("?", 1)[1].split("&") if "?" in self.path else []):
                if kv.startswith("delay="):
                    try: delay = int(kv[6:])
                    except Exception: delay = -1
            if delay < 0 or delay > MAX_DELAY:
                self._send(400, b"bad delay"); return
            self._send(200, b"ok"); log("[OK] 종료 요청 (%d초 뒤)" % delay); schedule_shutdown(delay); return
        self._send(404, b"not found")

    def log_message(self, *a):
        pass


class _Server(http.server.ThreadingHTTPServer):
    # ⚠ Windows 의 SO_REUSEADDR 은 '이미 누가 듣고 있는 포트'도 또 열게 해 준다 → --pair 가 켜진 도우미를 못 알아보고
    #   도우미가 둘이 됐다(실사용에서 발견). Windows 에서는 끄고, 남이 같은 포트를 가로채지 못하게 독점(SO_EXCLUSIVEADDRUSE)으로 연다.
    allow_reuse_address = not IS_WIN
    daemon_threads = True

    def server_bind(self):
        if IS_WIN and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            try: self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            except OSError: pass
        super().server_bind()


def _port_in_use():
    """이미 누가 그 포트에서 듣고 있나 (켜져 있는 도우미 등)"""
    try:
        with socket.create_connection(("127.0.0.1", PORT), timeout=1):
            return True
    except OSError:
        return False


def make_server():
    """포트가 비어 있으면 서버를 만든다. 이미 다른 도우미가 쓰고 있으면 None."""
    if _port_in_use():
        return None
    try:
        return _Server((HOST, PORT), H)
    except OSError:
        return None


def start_serving(srv):
    if HOST not in ("127.0.0.1", "localhost", "::1"):
        log("[!] 경고: HOST = %s — 이 PC의 모든 네트워크에 열립니다. 공인 IP 를 바로 쓰거나 공유기가 없는 PC 라면 인터넷 전체에 노출됩니다." % HOST)
    current_token()
    log("종료 도우미 v3 실행 중 — %s:%d · 토큰 %s…(token.txt) · 허용 주소 %s%s"
        % (HOST, PORT, _tok["value"][:4].decode(), ", ".join(sorted(ALLOWED)), " · [DRYRUN]" if DRYRUN else ""))
    threading.Thread(target=tailscale_serve, daemon=True).start()


def open_pairing():
    """연결 코드를 만들고 pair.json 에 해시만 남긴다. 코드는 콘솔에만 보여 준다(기록에 안 남김)."""
    code = "%06d" % secrets.randbelow(10 ** 6)
    exp = time.time() + PAIR_SEC
    _write_secret(PAIR_FILE, json.dumps({"sha256": _sha(code), "expires_at": exp, "single_use": True, "used": False}))
    log("[i] 연결 창구를 열었어요 (%s 까지)" % time.strftime("%H:%M", time.localtime(exp)))
    _out("")
    _out("=" * 64)
    _out("   PC 연결 코드:   %s %s      (연결 코드: %s)" % (code[:3], code[3:], code))
    _out("   %s 까지(%d분) · 한 번만 쓸 수 있어요" % (time.strftime("%H:%M", time.localtime(exp)), max(1, PAIR_SEC // 60)))
    _out("   폰의 프롬프트 랩 → 메뉴 → PC 종료 → [PC와 연결] 에 입력하세요.")
    _out("=" * 64)
    _out("")
    return exp


def wait_paired(exp, t0):
    """연결되거나 만료될 때까지 기다린다. 결과: True(연결됨) / False(만료)"""
    last = None
    while time.time() < exp:
        try:
            if os.path.getmtime(PAIRED_FILE) >= t0 and not os.path.exists(PAIR_FILE):
                return True
        except OSError: pass
        left = int(exp - time.time())
        if left // 30 != last:
            last = left // 30
            _out("   남은 시간 %d:%02d" % (left // 60, left % 60))
        time.sleep(0.5)
    try:
        j = json.load(open(PAIR_FILE, "r", encoding="utf-8"))
        if float(j.get("expires_at", 0)) <= time.time(): os.remove(PAIR_FILE)
    except Exception: pass
    return False


if __name__ == "__main__":
    new_tok = ensure_token()
    if RESET:
        try: os.remove(PAIRED_FILE)
        except FileNotFoundError: pass
        log("[!] 토큰을 새로 만들었어요 — 예전에 연결한 폰은 이제 PC 를 끌 수 없어요. 연결 코드로 다시 연결하세요.")
    elif new_tok:
        log("[i] 새 토큰을 만들었어요(token.txt). 폰을 연결하려면 PC 앞에서 pc_shutdown_helper.bat --pair 를 실행하세요.")
    srv = make_server()
    if not WANT_PAIR:
        if srv is None:
            _bye("[X] %s:%d 를 열 수 없습니다 — 도우미가 이미 켜져 있거나 다른 프로그램이 그 포트를 쓰고 있어요." % (HOST, PORT))
        start_serving(srv)
        srv.serve_forever()
    else:
        t0 = time.time() - 1
        if srv is not None:
            start_serving(srv)
            threading.Thread(target=srv.serve_forever, daemon=True).start()
        else:
            log("[i] 이미 켜져 있는 도우미가 연결 코드를 받습니다(이 창은 코드만 보여 줘요).")
        exp = open_pairing()
        ok = wait_paired(exp, t0)
        if ok: log("[OK] 기기 연결됨!")
        else: log("[i] 연결 코드가 만료됐어요. 다시 하려면 pc_shutdown_helper.bat --pair")
        if srv is None:
            time.sleep(3); sys.exit(0 if ok else 2)
        log("[i] 이 창이 도우미예요 — 닫으면 종료 기능도 꺼집니다. 다음 부팅부터는 시작 프로그램의 바로가기가 조용히 켭니다.")
        try:
            while True: time.sleep(3600)
        except KeyboardInterrupt: pass
