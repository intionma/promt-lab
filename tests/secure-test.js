// 보안판(v9.213.0) — PC 종료 도우미 v3 + ComfyUI 연결 경고 검사
//  ★ 사고: ComfyUI 를 값 없는 listen 옵션(0.0.0.0)으로, 종료 도우미를 0.0.0.0:8189 + 기본 토큰 change-me-1234 로 열어 둔 PC 가
//    공유기 없이 공인 IP 에 붙어 있어 인터넷 전체에 노출됐다(ComfyUI-Manager 로 명령 실행 노드 설치 → 채굴기).
//  지금 구성(사용자 PC):
//    ComfyUI 는 이 PC 안(포트 8188) · CORS https://intionma.github.io 만 · tailscale serve --bg 8188 → https://<기기>.<tailnet>.ts.net/
//    도우미는 이 PC 안(포트 8189) · tailscale serve --bg --set-path /shutdown http://localhost:8189 → https://<기기>.<tailnet>.ts.net/shutdown
//  여기서 보는 것:
//   ① 앱이 내주는 shutdown_server.py — 토큰이 안 들어 있고, **진짜 python 으로 띄우면** 처음에 token.txt 를 만들어 한 번만 전부 찍는다 ·
//      127.0.0.1 바인드 · 짧은/빈 token.txt 면 안 켜짐 · X-Shutdown-Token 머리글만 · POST 만 종료 · 허용 Origin 만 · 틀리면 1초 쉬고 401 · 5번이면 잠금
//   ② tailscale serve 흉내(https 역프록시 하나 — /shutdown… → 도우미, 나머지 → ComfyUI) 너머로, 앞부분을 **떼는 경우·붙이는 경우 둘 다**
//      앱(https://intionma.github.io 에서 연 것)이 [연결 확인]·즉시 종료·예약·취소, ComfyUI 연결·Anima 생성까지 실제로 되는가
//   ③ ComfyUI 를 --enable-cors-header https://intionma.github.io 로 띄운 것처럼 하면 다른 사이트는 막히는가
//   ④ 토큰이 백업에 안 들어가는가 · 예전 약한 토큰은 버리는가 · 세션 한정 옵션
//   ⑤ 공인 IP 주소 경고 · 가이드/bat 에 맨 listen 옵션·Allow-Origin * 가 없는가
//  ⚠ 진짜 Tailscale·ComfyUI 는 여기서 못 띄운다 — https 프록시와 ComfyUI 의 CORS 미들웨어를 그대로 흉내 낸 서버로 잰다.
const { chromium } = require('playwright-core');
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ORIGIN = 'https://intionma.github.io';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
let f = 0;
const ck = (n, c, d) => { console.log((c ? 'PASS' : 'FAIL') + ' - ' + n + (c ? '' : ' :: ' + d)); if (!c) f++; };
const listen = (s, host) => new Promise(r => s.listen(0, host || '127.0.0.1', () => r(s.address().port)));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'plsec-'));

// ── 자체 서명 인증서 (tailscale serve 의 https 흉내) ──
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(TMP, 'k.pem'), '-out', path.join(TMP, 'c.pem'),
  '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
const TLS = { key: fs.readFileSync(path.join(TMP, 'k.pem')), cert: fs.readFileSync(path.join(TMP, 'c.pem')) };
// tailscale serve 흉내: 하나의 https 주소에서 /shutdown… 은 도우미로, 나머지는 ComfyUI 로. strip=true 면 앞의 /shutdown 을 떼고 넘긴다.
const forward = (q, r, port, p) => {
  const up = http.request({ host: '127.0.0.1', port, method: q.method, path: p,
    headers: Object.assign({}, q.headers, { 'x-forwarded-for': '100.101.102.103', 'tailscale-user-login': 'me@example.com' }) }, (ur) => {
    r.writeHead(ur.statusCode, ur.headers); ur.pipe(r);
  });
  up.on('error', () => { r.writeHead(502); r.end('bad gateway'); });
  q.pipe(up);
};
const serveProxy = (comfyPort, helperPort, strip) => https.createServer(TLS, (q, r) => {
  const u = q.url;
  if (u === '/shutdown' || u.startsWith('/shutdown/') || u.startsWith('/shutdown?')) {
    const p = strip ? (u.slice('/shutdown'.length) || '/') : u;
    return forward(q, r, helperPort, p.startsWith('?') ? '/' + p : p);
  }
  forward(q, r, comfyPort, u);
});

// ── 가짜 ComfyUI — CORS 는 ComfyUI server.py 의 create_cors_middleware 그대로(값을 준 --enable-cors-header) ──
const comfyHits = [];
const comfy = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); comfyHits.push(q.method + ' ' + u.pathname);
  const H = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'POST, GET, DELETE, PUT, OPTIONS, PATCH',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Credentials': 'true' };
  const J = (o) => { r.writeHead(200, Object.assign({ 'content-type': 'application/json' }, H)); r.end(JSON.stringify(o)); };
  if (q.method === 'OPTIONS') { r.writeHead(200, H); return r.end(); }
  let body = ''; q.on('data', c => body += c.length > 1e6 ? '' : c);
  q.on('end', () => {
    if (u.pathname === '/system_stats') return J({ system: { os: 'nt' }, devices: [] });
    if (u.pathname === '/queue') return J({ queue_running: [], queue_pending: [] });
    if (u.pathname.startsWith('/object_info')) return J({ CheckpointLoaderSimple: { input: { required: { ckpt_name: [['a.safetensors']] } } } });
    if (u.pathname === '/upload/image') return J({ name: 'in.png', subfolder: '', type: 'input' });
    if (u.pathname === '/prompt' && q.method === 'POST') return J({ prompt_id: 'p1', number: 1, node_errors: {} });
    if (u.pathname.startsWith('/history')) return J({ p1: { status: { status_str: 'success', completed: true }, outputs: { 9: { images: [{ filename: 'out.png', subfolder: '', type: 'output' }] }, 64: { images: [{ filename: 'out.png', subfolder: '', type: 'output' }] } } } });
    if (u.pathname === '/view') { r.writeHead(200, Object.assign({ 'content-type': 'image/png' }, H)); return r.end(PNG); }
    r.writeHead(404, H); r.end('404: Not Found');
  });
});

// ── 앱 — https://intionma.github.io/promt-lab/ 로 연 것처럼(라우트로 로컬 파일을 내준다) ──
const serveApp = async (page) => {
  await page.route(ORIGIN + '/**', (route) => {
    const u = new URL(route.request().url());
    let p = u.pathname.replace(/^\/promt-lab\/?/, '') || 'index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) return route.fulfill({ status: 404, body: 'nf' });
    const ct = /\.html$/.test(fp) ? 'text/html' : /\.js$/.test(fp) ? 'application/javascript' : /\.json$/.test(fp) ? 'application/json' : /\.png$/.test(fp) ? 'image/png' : 'application/octet-stream';
    route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(fp) });
  });
};

// 도우미 실행 — 출력과 종료 코드를 모은다
function runHelper(file, env, args) {
  const ch = spawn('python3', ['-I', file].concat(args || []), { cwd: path.dirname(file), env: Object.assign({}, process.env, { PL_SHUTDOWN_DRYRUN: '1', PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' }, env || {}), stdio: ['ignore', 'pipe', 'pipe'] });
  const o = { out: '', code: null, ch };
  ch.stdout.on('data', d => o.out += d); ch.stderr.on('data', d => o.out += d);
  ch.on('exit', c => o.code = c);
  return o;
}
const waitFor = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < (ms || 5000)) { if (fn()) return true; await sleep(50); } return false; };
const freePort = async () => { const s = http.createServer(); const p = await listen(s); await new Promise(r => s.close(r)); return p; };
const kill = async (h) => { if (h.code !== null) return; h.ch.kill(); await waitFor(() => h.code !== null, 3000); };
// node 에서 직접 두드리기
const req = (port, method, p, headers, body) => new Promise((res) => {
  const t0 = Date.now();
  const h = Object.assign({}, headers || {});
  if (body != null) h['Content-Length'] = Buffer.byteLength(body);
  const q = http.request({ host: '127.0.0.1', port, method, path: p, headers: h }, (r) => {
    let b = ''; r.on('data', c => b += c); r.on('end', () => res({ status: r.statusCode, body: b, headers: r.headers, ms: Date.now() - t0 }));
  });
  q.on('error', (e) => res({ status: 0, body: e.code })); q.end(body != null ? body : undefined);
});
const dry = (h) => (h.out.match(/\[DRYRUN\][^\n]*/g) || []);

(async () => {
  const comfyP = await listen(comfy);
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, ignoreHTTPSErrors: true });
  //  크롬 153+ 는 공개 사이트 → 내 기기/사설망 요청에 '로컬 네트워크 기기 접근' 허락을 묻는다(사용자가 한 번 [허용]).
  //  여기서는 그 허락을 미리 준다 — 실제 폰에서 ts.net(100.x) 으로 갈 때와 같은 상태.
  await ctx.grantPermissions(['local-network-access'], { origin: ORIGIN });
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('__s')) { sessionStorage.setItem('__s', '1'); localStorage.setItem('pl_layout', 'classic'); } } catch (e) {} });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await serveApp(p);
  await p.goto(ORIGIN + '/promt-lab/index.html', { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  await p.evaluate(() => { window.__toasts = []; window.showToast = (m) => { window.__toasts.push(String(m)); }; });
  const pasteToken = (t) => p.evaluate((tok) => { const el = document.getElementById('shutdown-token'); el.value = tok; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, t);

  // ══ ④-a 예전 약한 토큰(change-me-1234)은 버린다 · 설정에서 토큰이 빠진다 · 연결 방법을 알려 준다 ══
  await p.evaluate(() => { localStorage.setItem('shutdown_settings_v1', JSON.stringify({ url: 'http://localhost:8189', token: 'change-me-1234' })); localStorage.removeItem('shutdown_token_v1'); });
  await p.evaluate(() => openShutdownModal());
  let st = await p.evaluate(() => ({ tok: document.getElementById('shutdown-token').value, type: document.getElementById('shutdown-token').type,
    set: localStorage.getItem('shutdown_settings_v1'), key: localStorage.getItem('shutdown_token_v1'),
    note: document.getElementById('shutdown-token-note').textContent, noteVis: getComputedStyle(document.getElementById('shutdown-token-note')).display,
    host: document.getElementById('shutdown-host').value, newBtn: !!document.querySelector('[onclick*="shutdownNewToken"]'),
    code: (() => { const c = document.getElementById('shutdown-pair-code'); return c ? { im: c.inputMode, ac: c.autocomplete } : null; })(),
    adv: !!document.querySelector('#shutdown-token-adv #shutdown-token'), advOpen: document.getElementById('shutdown-token-adv').open,
    urlPh: document.getElementById('shutdown-url').placeholder }));
  ck('★ 예전 기본 토큰 change-me-1234 는 버린다(토큰 칸이 빈다)', st.tok === '' && st.key === null, JSON.stringify(st));
  ck('★ 설정 키(백업 대상)에 토큰이 남지 않는다', !/token/.test(st.set), st.set);
  ck('연결 전이면 "--pair 로 6자리 코드"를 알려 준다', st.noteVis !== 'none' && /--pair/.test(st.note) && /6자리/.test(st.note), st.note);
  ck('★ 6자리 코드 칸 — 숫자 키패드 · one-time-code', st.code && st.code.im === 'numeric' && st.code.ac === 'one-time-code', JSON.stringify(st.code));
  ck('토큰 직접 넣기는 접힌 「고급」 안 · 가려짐(password)', st.adv && !st.advOpen && st.type === 'password', JSON.stringify(st));
  ck('★ 앱이 토큰을 만드는 [새 토큰] 단추가 없다', !st.newBtn, '');
  ck('★ 바인드 기본값은 127.0.0.1', st.host === '127.0.0.1', st.host);
  ck('도우미 주소 예시가 …ts.net/shutdown', /ts\.net\/shutdown$/.test(st.urlPh), st.urlPh);
  const mig = await p.evaluate(() => {
    localStorage.setItem('shutdown_settings_v1', JSON.stringify({ url: 'http://localhost:8189', token: 'Abcdefghijklmnopqrstuvwxyz0123' }));
    localStorage.removeItem('shutdown_token_v1');
    const t = _sdTokenLoad();
    localStorage.removeItem('shutdown_token_v1');
    return { t, set: localStorage.getItem('shutdown_settings_v1') };
  });
  ck('예전 저장분의 긴 토큰은 전용 키로 옮겨진다', mig.t === 'Abcdefghijklmnopqrstuvwxyz0123' && !/token/.test(mig.set), JSON.stringify(mig));
  const defU = await p.evaluate(() => { const o = localStorage.getItem('comfy_settings_v1'); localStorage.setItem('comfy_settings_v1', JSON.stringify({ url: 'https://pc.tail1234.ts.net/' })); const d = _comfyShutdownDefault(); if (o === null) localStorage.removeItem('comfy_settings_v1'); else localStorage.setItem('comfy_settings_v1', o); return d; });
  ck('★ ComfyUI 가 ts.net 이면 도우미 기본 주소는 같은 주소의 /shutdown', defU === 'https://pc.tail1234.ts.net/shutdown', defU);

  // ══ ① 받는 파일 — 스크립트 · bat ══
  const hp = await freePort();
  const sc = await p.evaluate((port) => {
    document.getElementById('shutdown-url').value = 'http://localhost:' + port;
    return { text: _shutdownScriptText(), bat: _shutdownBatText() };
  }, hp);
  const code0 = sc.text.split('\n').filter(l => !/^\s*#/.test(l)).join('\n');   // 주석 뺀 코드
  ck('★ 스크립트 HOST 는 127.0.0.1', /^HOST  = "127\.0\.0\.1"/m.test(sc.text), (sc.text.match(/^HOST.*$/m) || [''])[0]);
  ck('★ 스크립트에 토큰이 들어 있지 않다(token.txt 에서 만들고 읽음)', !/^TOKEN\s*=\s*["']/m.test(sc.text) && /token\.txt/.test(sc.text) && /secrets\.token_urlsafe\(32\)/.test(sc.text), (sc.text.match(/^TOKEN.*$/m) || ['(없음)'])[0]);
  ck('★ 허용 주소는 프롬프트 랩 주소뿐(* 아님)', /^ALLOWED_ORIGINS = \["https:\/\/intionma\.github\.io"\]/m.test(sc.text), (sc.text.match(/^ALLOWED_ORIGINS.*$/m) || [''])[0]);
  ck('★ 스크립트에 Allow-Origin * · change-me · ?token 읽기가 없다', !/Allow-Origin['"],\s*['"]\*/.test(sc.text) && !/change-me/.test(sc.text) && !/q\.get\(['"]token/.test(sc.text), '');
  ck('★ 토큰은 X-Shutdown-Token · 비교는 hmac.compare_digest', /X-Shutdown-Token/.test(sc.text) && /hmac\.compare_digest/.test(sc.text), '');
  //  v9.213.1: Windows 는 SO_REUSEADDR 로 이미 쓰는 포트를 또 열 수 있어 --pair 가 두 번째 도우미가 됐다(실사용 발견)
  ck('★ Windows 에서 같은 포트를 두 번 못 연다(reuse 끔 + SO_EXCLUSIVEADDRUSE + 열기 전 포트 확인)',
     /allow_reuse_address = not IS_WIN/.test(sc.text) && /SO_EXCLUSIVEADDRUSE/.test(sc.text) && /if _port_in_use\(\):\s*\n\s*return None/.test(sc.text), '');
  ck('★ 스크립트에 사람을 기다리는 input( 이 없다(무인 실행)', !/\binput\(/.test(code0), (code0.match(/.*\binput\(.*/) || [''])[0]);
  ck('★ tailscale serve 는 정확히 「serve --bg --set-path /shutdown http://localhost:<PORT>」 하나만', /\[exe or "tailscale", "serve", "--bg", "--set-path", "\/shutdown", "http:\/\/localhost:%d" % PORT\]/.test(sc.text) && (code0.match(/"serve"/g) || []).length === 1, (sc.text.match(/.*"serve".*/) || [''])[0]);
  ck('★ 스크립트 코드에 serve reset · off · funnel 이 없다', !/"reset"|"off"|"funnel"|serve reset|serve off|funnel\s*(on|reset)/.test(code0), '');
  ck('연결 코드는 secrets.randbelow · pair.json 에는 sha256 만', /secrets\.randbelow\(10 \*\* 6\)/.test(sc.text) && /"sha256": _sha\(code\)/.test(sc.text), '');
  const batNoRem = sc.bat.split('\r\n').filter(l => !/^REM\b/i.test(l)).join('\n');
  ck('★ bat 은 ComfyUI 를 켜지 않는다(main.py·ComfyUI 실행 없음)', !/main\.py/i.test(sc.bat) && !/ComfyUI\\\\/i.test(batNoRem) && !/--enable-cors-header|--windows-standalone/.test(sc.bat), '');
  ck('★ bat 에 pause 가 없다(무인 실행)', !/\bpause\b/i.test(sc.bat), '');
  ck('★ bat — 인자 없으면 pythonw 로 창 없이 · --pair/--reset-token 은 콘솔 · %* 로 넘김', /start "" "%PYW%" "%~dp0shutdown_server\.py" %\*/.test(sc.bat) && /pyw -3/.test(sc.bat) && /pythonw/.test(batNoRem) && /--pair/.test(batNoRem) && /--reset-token/.test(batNoRem) && /py -3 "%~dp0shutdown_server\.py" %\*/.test(sc.bat), '');
  ck('★ bat 에 --listen 이 없다', !/--listen/.test(sc.bat), '');
  ck('bat 은 ASCII 만 · CRLF · 별도 폴더 안내', /^[\x00-\x7f]*$/.test(sc.bat) && /\r\n/.test(sc.bat) && /own folder/.test(sc.bat), '');
  ck('bat 에 funnel·포트포워딩 금지 안내 + serve 한 줄', /funnel/i.test(sc.bat) && /port forwarding/i.test(sc.bat) && /tailscale serve --bg --set-path \/shutdown http:\/\/localhost:8189/.test(sc.bat), '');
  const PYF = path.join(TMP, 'shutdown_server.py');
  fs.writeFileSync(PYF, sc.text, 'utf8');

  // ① token.txt — 짧거나 비면 안 켜진다(기다리지 않고 바로 끝난다)
  const SD = path.join(TMP, 'short'); fs.mkdirSync(SD);
  fs.writeFileSync(path.join(SD, 'shutdown_server.py'), sc.text.replace(/^PORT  = \d+$/m, 'PORT  = ' + (await freePort())));
  for (const bad of ['short\n', '   \n']) {
    fs.writeFileSync(path.join(SD, 'token.txt'), bad);
    const hs = runHelper(path.join(SD, 'shutdown_server.py'));
    await waitFor(() => hs.code !== null, 6000);
    ck('★ token.txt 가 ' + (bad.trim() ? '24자 미만' : '비었') + '이면 서버가 시작되지 않는다(기다림 없이 종료)', hs.code === 1 && /token\.txt/.test(hs.out), hs.code + ' ' + hs.out.slice(0, 160));
  }
  ck('시작 실패도 helper.log 에 남는다', /token\.txt/.test(fs.existsSync(path.join(SD, 'helper.log')) ? fs.readFileSync(path.join(SD, 'helper.log'), 'utf8') : ''), '');

  // ① 인자 없이 처음 실행 — token.txt 만 만들고 코드는 안 보여 준다(연결 창구 닫힘)
  let H = runHelper(PYF);
  await waitFor(() => /실행 중/.test(H.out) && /DRYRUN-SERVE/.test(H.out), 6000);
  const TF = path.join(TMP, 'token.txt'), LOGF = path.join(TMP, 'helper.log');
  let TOK = fs.existsSync(TF) ? fs.readFileSync(TF, 'utf8').trim() : '';
  ck('★ 처음 실행하면 token.txt 를 만든다(24자 이상 무작위)', TOK.length >= 24 && /^[A-Za-z0-9_-]+$/.test(TOK), TOK);
  try { ck('token.txt 는 나만 읽기(0600)', (fs.statSync(TF).mode & 0o077) === 0, (fs.statSync(TF).mode & 0o777).toString(8)); } catch (e) {}
  ck('★ 인자 없이 켜면 연결 코드를 안 보여 주고 --pair 를 안내한다', !/연결 코드/.test(H.out) && /--pair/.test(H.out), H.out.slice(0, 300));
  ck('★ 콘솔에는 토큰 앞 4자만(전체는 절대 안 찍음)', H.out.indexOf(TOK.slice(0, 4) + '…') >= 0 && H.out.indexOf(TOK) < 0, H.out.slice(0, 200));
  const serveLine = (H.out.match(/\[DRYRUN-SERVE\] (.*)/) || [])[1];
  ck('★ 켜질 때 tailscale serve 를 정확히 그 한 줄로 등록한다(argv)', (() => { try { return JSON.stringify(JSON.parse(serveLine)) === JSON.stringify(['tailscale', 'serve', '--bg', '--set-path', '/shutdown', 'http://localhost:' + hp]); } catch (e) { return false; } })(), serveLine);
  let r = await req(hp, 'POST', '/pair', { Origin: ORIGIN, 'Content-Type': 'application/json' }, JSON.stringify({ code: '123456' }));
  ck('★ 인자 없이 켠 도우미의 /pair 는 410(창구 닫힘)', r.status === 410 && /--pair/.test(r.body), r.status + ' ' + r.body);
  r = await req(hp, 'GET', '/status');
  ck('/status 는 비밀 없이 상태만 {v:3, pairing:false}', r.status === 200 && JSON.stringify(JSON.parse(r.body)) === JSON.stringify({ v: 3, pairing: false }), r.body);
  const extIp = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal);
  if (extIp) {
    const viaExt = await new Promise(res => { const q = http.request({ host: extIp.address, port: hp, path: '/ping', timeout: 2000 }, rr => res(rr.statusCode)); q.on('error', e => res(e.code)); q.on('timeout', () => { q.destroy(); res('TIMEOUT'); }); q.end(); });
    ck('★ 바깥 주소(' + extIp.address + ')로는 연결이 안 된다 — 127.0.0.1 에만 열림', viaExt === 'ECONNREFUSED' || viaExt === 'TIMEOUT', String(viaExt));
  } else console.log('SKIP - 바깥 주소가 없는 환경');
  r = await req(hp, 'GET', '/ping');
  ck('/ping 은 토큰 없이 서명을 준다', r.status === 200 && r.body === 'promptlab-shutdown v3', r.status + ' ' + r.body);
  r = await req(hp, 'GET', '/shutdown/ping');
  ck('앞에 /shutdown 이 붙어 와도 받는다(/shutdown/ping)', r.status === 200 && r.body === 'promptlab-shutdown v3', r.status + ' ' + r.body);
  const d0 = dry(H).length;
  r = await req(hp, 'GET', '/shutdown', { 'X-Shutdown-Token': TOK });
  await sleep(300);
  ck('★ GET /shutdown 은 끄지 않는다(상태만) — 종료는 POST 만', r.status === 200 && r.body === 'promptlab-shutdown v3' && dry(H).length === d0, r.status + ' ' + r.body);
  r = await req(hp, 'POST', '/shutdown?token=' + TOK);
  ck('★ 주소의 ?token= 은 인정하지 않는다(401)', r.status === 401, r.status + ' ' + r.body);
  ck('★ 토큰이 틀리면 1초 쉬고 401(무차별 대입 방지)', r.ms >= 900, r.ms + 'ms');
  r = await req(hp, 'POST', '/check', { Authorization: 'Bearer ' + TOK });
  ck('Authorization 머리글은 받지 않는다(X-Shutdown-Token 만)', r.status === 401, r.status + ' ' + r.body);
  r = await req(hp, 'POST', '/check', { 'X-Shutdown-Token': TOK });
  ck('X-Shutdown-Token 머리글로 인증된다', r.status === 200, r.status + ' ' + r.body);
  r = await req(hp, 'POST', '/check', { 'X-Shutdown-Token': TOK, Origin: 'https://evil.example' });
  ck('★ 허용 안 된 Origin 은 토큰이 맞아도 403', r.status === 403 && !r.headers['access-control-allow-origin'], r.status + ' ' + JSON.stringify(r.headers['access-control-allow-origin']));
  r = await req(hp, 'OPTIONS', '/shutdown', { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' });
  ck('★ 허용 안 된 Origin 의 사전 요청엔 CORS 머리글을 안 준다', !r.headers['access-control-allow-origin'], JSON.stringify(r.headers));
  r = await req(hp, 'OPTIONS', '/shutdown/pair', { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' });
  const ah = r.headers['access-control-allow-headers'] || '';
  ck('★ 프롬프트 랩 주소에는 그 주소만(* 아님) · Allow-Headers = Content-Type·X-Pair-Code·X-Shutdown-Token', r.headers['access-control-allow-origin'] === ORIGIN && /X-Shutdown-Token/.test(ah) && /X-Pair-Code/.test(ah) && /Content-Type/.test(ah), JSON.stringify(r.headers));
  r = await req(hp, 'POST', '/shutdown?delay=999999', { 'X-Shutdown-Token': TOK });
  ck('예약 시간은 24시간까지만', r.status === 400, r.status + ' ' + r.body);

  // ══ ① --pair — 이미 켜진(숨은) 도우미가 있을 때: 이 창은 코드만 보여 주고, 켜진 도우미가 코드를 받는다 ══
  const codes = [];
  const startPair = async (args, env) => {
    const P = runHelper(PYF, env, args);
    await waitFor(() => /연결 코드: \d{6}/.test(P.out), 6000);
    const c = (P.out.match(/연결 코드: (\d{6})/) || [])[1];
    if (c) codes.push(c);
    return { P, c };
  };
  let pr = await startPair(['--pair']);
  ck('★ --pair 는 6자리 코드를 크게 보여 준다(만료 시각 포함)', /^\d{6}$/.test(pr.c || '') && /까지/.test(pr.P.out), pr.P.out.slice(0, 300));
  ck('★ 포트가 이미 쓰이면 --pair 창은 서버를 또 띄우지 않고 켜진 도우미에 맡긴다', /이미 켜져 있는 도우미/.test(pr.P.out) && !/DRYRUN-SERVE/.test(pr.P.out), pr.P.out.slice(0, 300));
  const pj = fs.existsSync(path.join(TMP, 'pair.json')) ? fs.readFileSync(path.join(TMP, 'pair.json'), 'utf8') : '';
  ck('pair.json 에는 코드가 아니라 해시만 (0600)', pj && pj.indexOf(pr.c) < 0 && /"sha256": "[0-9a-f]{64}"/.test(pj) && (fs.statSync(path.join(TMP, 'pair.json')).mode & 0o077) === 0, pj.slice(0, 120));
  r = await req(hp, 'GET', '/status');
  ck('/status 가 연결 창구 열림을 알려 준다', JSON.stringify(JSON.parse(r.body)) === JSON.stringify({ v: 3, pairing: true }), r.body);
  r = await req(hp, 'GET', '/pair');
  ck('★ GET /pair 는 안 된다(POST 만)', r.status === 404, r.status + ' ' + r.body);
  r = await req(hp, 'POST', '/pair', { 'Content-Type': 'application/json' }, JSON.stringify({ code: pr.c }));
  ck('★ Origin 없는 /pair 는 403(앱 화면에서만)', r.status === 403, r.status + ' ' + r.body);
  r = await req(hp, 'POST', '/pair', { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, JSON.stringify({ code: pr.c }));
  ck('★ 다른 사이트 Origin 의 /pair 는 403', r.status === 403, r.status + ' ' + r.body);
  const wrong = pr.c === '000000' ? '111111' : '000000';
  r = await req(hp, 'POST', '/pair', { Origin: ORIGIN, 'Content-Type': 'application/json' }, JSON.stringify({ code: wrong }));
  ck('★ 틀린 코드는 1초 쉬고 401', r.status === 401 && r.ms >= 900, r.status + ' ' + r.ms + 'ms');
  r = await req(hp, 'POST', '/pair', { Origin: ORIGIN, 'Content-Type': 'application/json' }, 'x'.repeat(2000));
  ck('/pair 본문은 1KB 까지만', r.status === 413, r.status + ' ' + r.body);

  // ══ ② tailscale serve 흉내 너머로 — 앞부분을 떼는 경우·붙이는 경우 둘 다: 앱에서 [PC와 연결] → 종료·예약·취소 ══
  const clickConfirm = async () => { await sleep(150); await p.locator('.confirm-overlay button', { hasText: /확인|삭제|종료|예약/ }).last().click(); };
  const urls = [];
  p.on('request', q => urls.push(q.url()));
  const proxies = [];
  for (const strip of [true, false]) {
    const tag = strip ? '[앞부분 떼기]' : '[앞부분 붙이기]';
    if (!strip) pr = await startPair(['--pair']);
    const px = serveProxy(comfyP, hp, strip); proxies.push(px);
    const pp = await listen(px);
    const SD_URL = 'https://localhost:' + pp + '/shutdown';
    await p.evaluate(() => { localStorage.removeItem('shutdown_token_v1'); document.getElementById('shutdown-token').value = ''; });
    await p.evaluate((u) => { document.getElementById('shutdown-url').value = u; }, SD_URL);
    await p.evaluate(() => shutdownCheckConnection()); await sleep(500);
    let s = await p.evaluate(() => document.getElementById('shutdown-status').textContent);
    ck(tag + ' 연결 전 [연결 확인] — "지금 연결 코드를 받을 수 있어요"', /연결 코드를 받을 수 있어요/.test(s), s);
    await p.evaluate((c) => { document.getElementById('shutdown-pair-code').value = c.slice(0, 3) + ' ' + c.slice(3); }, pr.c);
    await p.evaluate(() => shutdownPair());
    await waitFor(() => /기기 연결됨/.test(pr.P.out), 6000);
    s = await p.evaluate(() => ({ st: document.getElementById('shutdown-status').textContent, tok: localStorage.getItem('shutdown_token_v1'), code: document.getElementById('shutdown-pair-code').value }));
    ck('★ ' + tag + ' [PC와 연결] — 코드로 토큰을 받아 저장하고 ✅ 연결됨', /연결됨/.test(s.st) && s.tok === TOK && s.code === '', JSON.stringify(s).slice(0, 200));
    ck('★ ' + tag + ' --pair 창은 "기기 연결됨"을 보여 주고 스스로 끝난다', await waitFor(() => pr.P.code !== null, 8000) && /기기 연결됨/.test(pr.P.out) && pr.P.code === 0, pr.P.code + ' ' + pr.P.out.slice(-200));
    r = await req(hp, 'POST', '/pair', { Origin: ORIGIN, 'Content-Type': 'application/json' }, JSON.stringify({ code: pr.c }));
    ck('★ ' + tag + ' 같은 코드는 한 번만(두 번째는 410)', r.status === 410, r.status + ' ' + r.body);
    let n0 = dry(H).length;
    await p.evaluate(() => { shutdownPC(); });
    await clickConfirm();
    await waitFor(() => dry(H).slice(n0).some(x => /shutdown -h now/.test(x)), 5000);
    for (let i = 0; i < 30 && !/전송됨|실패|거부/.test(await p.evaluate(() => document.getElementById('shutdown-status').textContent)); i++) await sleep(100);
    s = await p.evaluate(() => document.getElementById('shutdown-status').textContent);
    ck('★ ' + tag + ' 지금 PC 종료 — 도우미가 종료 명령을 실행했다(DRYRUN)', /종료 명령 전송됨/.test(s) && dry(H).slice(n0).some(x => /shutdown -h now/.test(x)), s + ' | ' + dry(H).slice(n0).join(' / '));
    n0 = dry(H).length;
    await p.evaluate(() => { document.getElementById('shutdown-timer-min').value = '30'; shutdownStartTimer(); });
    await clickConfirm();
    await waitFor(() => dry(H).slice(n0).some(x => /shutdown -h \+30/.test(x)), 5000);
    ck('★ ' + tag + ' 타이머 예약 — 30분 예약이 도우미에 들어갔다', dry(H).slice(n0).some(x => /shutdown -h \+30/.test(x)), dry(H).slice(n0).join(' / '));
    n0 = dry(H).length;
    await p.evaluate(() => shutdownCancelTimer());
    await waitFor(() => dry(H).slice(n0).some(x => /shutdown -c/.test(x)), 5000);
    s = await p.evaluate(() => document.getElementById('shutdown-status').textContent);
    ck('★ ' + tag + ' 예약 취소도 된다', dry(H).slice(n0).some(x => /shutdown -c/.test(x)) && /취소했습니다/.test(s), s);
    await p.evaluate((u) => { document.getElementById('shutdown-url').value = u; }, 'https://localhost:' + pp);
    await p.evaluate(() => shutdownCheckConnection()); await sleep(600);
    const fx = await p.evaluate(() => ({ s: document.getElementById('shutdown-status').textContent, u: document.getElementById('shutdown-url').value }));
    ck(tag + ' ComfyUI 주소를 넣어도 같은 주소의 /shutdown 을 찾아 고쳐 준다', fx.u === 'https://localhost:' + pp + '/shutdown' && /찾았어요/.test(fx.s), JSON.stringify(fx));
  }
  ck('★ 브라우저가 보낸 주소 어디에도 토큰·코드가 없다', urls.length > 0 && urls.every(u => u.indexOf(TOK) < 0 && !/token=/.test(u) && codes.every(c => u.indexOf(c) < 0)), urls.filter(u => u.indexOf(TOK) >= 0 || /token=|code=/.test(u)).join(' '));
  // 앱에서 틀린 코드 · 닫힌 창구 → 사람 말로
  await p.evaluate(() => { document.getElementById('shutdown-pair-code').value = '999999'; return shutdownPair(); });
  let s2 = await p.evaluate(() => document.getElementById('shutdown-status').textContent);
  ck('창구가 닫혔으면 앱이 "--pair 로 다시 실행"을 알려 준다(410)', /창구가 닫혔어요/.test(s2) && /--pair/.test(s2), s2);
  pr = await startPair(['--pair']);
  await p.evaluate((w) => { document.getElementById('shutdown-pair-code').value = w; return shutdownPair(); }, pr.c === '999999' ? '888888' : '999999');
  s2 = await p.evaluate(() => document.getElementById('shutdown-status').textContent);
  ck('틀린 코드면 앱이 "코드가 달라요"(401)', /코드가 달라요/.test(s2), s2);
  await req(hp, 'POST', '/check', { 'X-Shutdown-Token': TOK });   // 실패 횟수 비우기
  // 만료 — 짧은 수명으로 연 창구는 시간이 지나면 410, --pair 창도 스스로 끝난다
  await kill(pr.P);
  pr = await startPair(['--pair'], { PL_PAIR_TTL: '2' });
  await sleep(2600);
  r = await req(hp, 'POST', '/pair', { Origin: ORIGIN, 'Content-Type': 'application/json' }, JSON.stringify({ code: pr.c }));
  ck('★ 만료된 코드는 410', r.status === 410, r.status + ' ' + r.body);
  ck('만료되면 --pair 창이 "만료" 를 알리고 스스로 끝난다(기다림 없음)', await waitFor(() => pr.P.code !== null, 6000) && /만료/.test(pr.P.out), pr.P.code + ' ' + pr.P.out.slice(-160));
  // 토큰이 틀리면 → 사람 말로
  await pasteToken('WrongWrongWrongWrongWrong1');
  await p.evaluate(() => shutdownCheckConnection()); await sleep(1600);
  s2 = await p.evaluate(() => document.getElementById('shutdown-status').textContent);
  ck('토큰이 틀리면 "토큰이 다릅니다 — --pair 6자리 코드로"', /토큰이 다릅니다/.test(s2) && /--pair/.test(s2), s2);
  await pasteToken(TOK);
  await req(hp, 'POST', '/check', { 'X-Shutdown-Token': TOK });

  // ══ ① --reset-token — 켜져 있는 도우미가 새 토큰을 바로 쓴다(다시 켜지 않아도) ══
  const OLD = TOK;
  pr = await startPair(['--reset-token'], { PL_PAIR_TTL: '3' });
  TOK = fs.readFileSync(TF, 'utf8').trim();
  ck('★ --reset-token 은 토큰을 바꾸고 예전 폰이 못 쓴다고 알린다 + 새 코드', TOK !== OLD && TOK.length >= 24 && /예전에 연결한 폰/.test(pr.P.out) && /^\d{6}$/.test(pr.c || ''), pr.P.out.slice(0, 200));
  r = await req(hp, 'POST', '/check', { 'X-Shutdown-Token': OLD });
  ck('★ 켜져 있는 도우미가 예전 토큰을 거절한다(다시 켜지 않고)', r.status === 401, r.status + ' ' + r.body);
  r = await req(hp, 'POST', '/check', { 'X-Shutdown-Token': TOK });
  ck('★ 켜져 있는 도우미가 새 토큰을 받는다', r.status === 200, r.status + ' ' + r.body);
  ck('--reset-token 은 연결 기록(paired.txt)을 지운다', !fs.existsSync(path.join(TMP, 'paired.txt')), '');
  await waitFor(() => pr.P.code !== null, 6000);
  await pasteToken(TOK);

  // ══ ① --pair 인데 포트가 비어 있으면 그 창이 직접 서버가 된다 ══
  const FD = path.join(TMP, 'free'); fs.mkdirSync(FD);
  const fport = await freePort();
  fs.writeFileSync(path.join(FD, 'shutdown_server.py'), sc.text.replace(/^PORT  = \d+$/m, 'PORT  = ' + fport));
  const FP = runHelper(path.join(FD, 'shutdown_server.py'), null, ['--pair']);
  await waitFor(() => /연결 코드: \d{6}/.test(FP.out), 6000);
  const fcode = (FP.out.match(/연결 코드: (\d{6})/) || [])[1]; if (fcode) codes.push(fcode);
  r = await req(fport, 'POST', '/pair', { Origin: ORIGIN, 'X-Pair-Code': fcode || '' });
  let ftok = ''; try { ftok = JSON.parse(r.body).token; } catch (e) {}
  ck('★ 포트가 비어 있으면 --pair 창이 직접 받는다(X-Pair-Code 머리글로도) · no-store', r.status === 200 && ftok === fs.readFileSync(path.join(FD, 'token.txt'), 'utf8').trim() && /no-store/.test(r.headers['cache-control'] || '') && /DRYRUN-SERVE/.test(FP.out), r.status + ' ' + r.body.slice(0, 60));
  await sleep(1200);
  ck('연결 뒤에도 그 창은 도우미로 계속 켜져 있다', FP.code === null && (await req(fport, 'GET', '/ping')).status === 200, String(FP.code));
  await kill(FP);

  // ══ 기록(helper.log)에 토큰 전체·연결 코드가 없다 ══
  const logAll = [LOGF, path.join(FD, 'helper.log')].map(f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '').join('\n');
  ck('helper.log 가 남는다(시작·serve·연결·종료 요청)', /실행 중/.test(logAll) && /DRYRUN-SERVE/.test(logAll) && /기기 연결됨/.test(logAll) && /종료 요청/.test(logAll), logAll.slice(0, 200));
  ck('★ helper.log 에 토큰 전체가 없다', [OLD, TOK, ftok].every(t => !t || logAll.indexOf(t) < 0), '');
  ck('★ helper.log 에 연결 코드가 없다', codes.length >= 4 && codes.every(c => logAll.indexOf(c) < 0), codes.join(','));

  // ══ ④ 토큰은 백업에 안 들어간다 · 세션 한정 ══
  const bk = await p.evaluate(() => { try { return buildExportData ? buildExportData({}) : ''; } catch (e) { return 'ERR ' + e.message; } });
  ck('★ JSON 백업에 토큰이 없다', typeof bk === 'string' && bk.length > 100 && bk.indexOf(TOK) < 0 && !/shutdown_token_v1/.test(bk), String(bk).slice(0, 80));
  await p.evaluate(() => shutdownSetRemember(false));
  const sess = await p.evaluate(() => ({ ls: localStorage.getItem('shutdown_token_v1'), ss: sessionStorage.getItem('shutdown_token_v1'), load: _sdTokenLoad() }));
  ck('★ 「이 기기에 기억」을 끄면 localStorage 에 안 남고 세션에만', sess.ls === null && sess.ss === TOK && sess.load === TOK, JSON.stringify(sess));
  await p.evaluate(() => shutdownSetRemember(true));
  const back = await p.evaluate(() => ({ ls: localStorage.getItem('shutdown_token_v1'), ss: sessionStorage.getItem('shutdown_token_v1') }));
  ck('다시 켜면 이 기기에 기억', back.ls === TOK && back.ss === null, JSON.stringify(back));

  // ══ 0.0.0.0 은 확인을 받고서만 + 경고 ══
  await p.evaluate(() => shutdownSetHost('0.0.0.0'));
  await sleep(150);
  const hasDlg = await p.locator('.confirm-overlay').count();
  await p.locator('.confirm-overlay button', { hasText: '127.0.0.1 유지' }).click();
  let h0 = await p.evaluate(() => ({ v: document.getElementById('shutdown-host').value, t: /HOST  = "127/.test(_shutdownScriptText()) }));
  ck('★ 0.0.0.0 을 고르면 경고 확인창 — 취소하면 127.0.0.1 그대로', hasDlg === 1 && h0.v === '127.0.0.1' && h0.t, JSON.stringify(h0));
  await p.evaluate(() => shutdownSetHost('0.0.0.0')); await sleep(150);
  await p.locator('.confirm-overlay button', { hasText: '위험을 알고 바꾸기' }).click();
  h0 = await p.evaluate(() => ({ v: document.getElementById('shutdown-host').value, line: (_shutdownScriptText().match(/^HOST.*$/m) || [''])[0], warn: getComputedStyle(document.getElementById('shutdown-host-warn')).display }));
  ck('확인하면 0.0.0.0 + 빨간 경고가 보인다', h0.v === '0.0.0.0' && /"0\.0\.0\.0".*노출/.test(h0.line) && h0.warn !== 'none', JSON.stringify(h0));
  const AD = path.join(TMP, 'all'); fs.mkdirSync(AD);
  fs.writeFileSync(path.join(AD, 'shutdown_server.py'), (await p.evaluate(() => _shutdownScriptText())).replace(/^PORT  = \d+$/m, 'PORT  = ' + (await freePort())));
  const ha = runHelper(path.join(AD, 'shutdown_server.py'));
  await waitFor(() => /실행 중/.test(ha.out), 6000);
  ck('0.0.0.0 으로 켜면 도우미도 콘솔에 노출 경고를 찍는다', /인터넷 전체에 노출/.test(ha.out), ha.out.slice(0, 160));
  await kill(ha);
  await p.evaluate(() => shutdownSetHost('127.0.0.1'));

  // ══ ② ComfyUI — 같은 https 주소(뿌리) 너머로 연결·생성 ══
  const cPx = serveProxy(comfyP, hp, true); proxies.push(cPx);
  const C_URL = 'https://localhost:' + (await listen(cPx));
  const cres = await p.evaluate(async (u) => {
    document.getElementById('comfy-url').value = u;
    await comfyLoadCheckpoints();
    return document.getElementById('comfy-conn-status').textContent;
  }, C_URL);
  ck('★ ComfyUI 연결 — https 프록시 너머(정확한 Origin CORS)로 모델 목록까지', /연결됨/.test(cres), cres);
  const gen = await p.evaluate(async (u) => {
    const r1 = await fetch(u + '/upload/image', { method: 'POST', body: new FormData() });
    const r2 = await fetch(u + '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: {} }) });
    const j = await r2.json();
    const r3 = await fetch(u + '/history/' + j.prompt_id); const h = await r3.json();
    const img = h[j.prompt_id].outputs[9].images[0];
    const r4 = await fetch(u + '/view?filename=' + img.filename + '&type=output');
    return { up: r1.status, id: j.prompt_id, view: r4.status, bytes: (await r4.arrayBuffer()).byteLength };
  }, C_URL);
  ck('★ ComfyUI 생성 흐름(올리기 → /prompt → /history → /view)이 브라우저에서 통과', gen.up === 200 && gen.id === 'p1' && gen.view === 200 && gen.bytes > 50, JSON.stringify(gen));
  ck('가짜 ComfyUI 가 실제로 그 요청들을 받았다', ['POST /upload/image', 'POST /prompt', 'GET /history/p1', 'GET /view'].every(x => comfyHits.indexOf(x) >= 0), comfyHits.slice(-8).join(', '));

  // ② 앱의 진짜 생성 경로 — Anima 편집 [실행] 한 번이 https 프록시 너머에서 올리기 → /prompt → /history → 결과까지
  const pa = await ctx.newPage(); pa.on('pageerror', e => errs.push('anima: ' + e.message));
  await serveApp(pa);
  await pa.addInitScript((u) => { try { if (!sessionStorage.getItem('__a')) { sessionStorage.setItem('__a', '1'); localStorage.setItem('pl_layout', 'anima'); localStorage.setItem('comfy_settings_v1', JSON.stringify({ url: u })); } } catch (e) {} }, C_URL);
  await pa.goto(ORIGIN + '/promt-lab/index.html', { waitUntil: 'load' });
  await pa.waitForTimeout(3500);
  const hits0 = comfyHits.length;
  const ag = await pa.evaluate(async (png64) => {
    window.showToast = () => {};
    await _animaSetImage('data:image/png;base64,' + png64, 'src.png', true);
    const n0 = _anima.results.length;
    await _animaGenerate(true);
    for (let i = 0; i < 80 && _anima.results.length === n0; i++) await new Promise(r => setTimeout(r, 250));
    return { n0, n1: _anima.results.length };
  }, PNG.toString('base64'));
  const newHits = comfyHits.slice(hits0);
  ck('★ Anima 생성(앱의 실제 경로)이 https 프록시 너머에서 끝까지 — 결과가 목록에 들어온다', ag.n1 > ag.n0 && newHits.indexOf('POST /prompt') >= 0 && newHits.some(h => /^GET \/history/.test(h)),
     JSON.stringify(ag) + ' | ' + newHits.join(', '));
  await pa.close();

  // ③ 같은 ComfyUI 를 다른 사이트에서 부르면 브라우저가 막는다(--enable-cors-header 에 값을 줬으므로)
  const other = http.createServer((q, rr) => { rr.writeHead(200, { 'content-type': 'text/html' }); rr.end('<html>evil</html>'); });
  const oP = await listen(other);
  const p2 = await ctx.newPage();
  await p2.goto('http://localhost:' + oP + '/');
  const blocked = await p2.evaluate(async (u) => { try { await fetch(u + '/system_stats'); return 'allowed'; } catch (e) { return 'blocked'; } }, C_URL);
  ck('★ 다른 사이트에서는 ComfyUI 응답을 못 읽는다(CORS 값 = 프롬프트 랩 주소)', blocked === 'blocked', blocked);
  const blocked2 = await p2.evaluate(async (u) => { try { const r = await fetch(u + '/shutdown/check', { method: 'POST', headers: { 'X-Shutdown-Token': 'x' } }); return 'allowed ' + r.status; } catch (e) { return 'blocked'; } }, C_URL);
  ck('★ 다른 사이트에서는 종료 도우미도 못 부른다(사전 요청 거부)', blocked2 === 'blocked', blocked2);
  await p2.close(); other.close();

  // ══ ⑤ 공인 IP 경고 ══
  const pub = await p.evaluate(() => {
    const t = (u) => !!_plNetPublicHost(u);
    return {
      pub: ['http://203.0.113.5:8188', 'http://8.8.8.8:8188', '1.2.3.4:8188', 'http://[2001:db8::1]:8188'].map(t),
      priv: ['http://127.0.0.1:8188', 'http://10.0.0.2:8188', 'http://172.20.1.1:8188', 'http://192.168.0.3:8188', 'http://100.101.102.103:8188',
             'https://pc.tail1234.ts.net', 'http://localhost:8188', 'http://[::1]:8188', 'http://[fd7a:115c:a1e0::1]:8188', 'http://172.32.0.1:8188'].map(t),
    };
  });
  ck('★ 공인 IP 는 경고한다', pub.pub.every(Boolean), JSON.stringify(pub.pub));
  ck('★ 사설·Tailscale(100.64/10)·127·ts.net·localhost 는 경고하지 않는다', pub.priv.slice(0, 9).every(x => !x), JSON.stringify(pub.priv));
  ck('172.32.x 는 사설 대역 밖이라 경고한다(172.16/12 경계)', pub.priv[9] === true, JSON.stringify(pub.priv));
  const w = await p.evaluate(async () => {
    openComfyModal();
    const el = document.getElementById('comfy-url'); el.value = 'http://203.0.113.5:8188';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    const warn = document.getElementById('comfy-url-warn');
    const a = { txt: warn.textContent, vis: getComputedStyle(warn).display !== 'none' };
    el.value = 'https://pc.tail1234.ts.net'; el.dispatchEvent(new Event('input', { bubbles: true }));
    a.after = getComputedStyle(warn).display;
    a.static = !!document.querySelector('#comfy-modal .pl-net-warn') && /인터넷에 직접 열지 마세요/.test(document.querySelector('#comfy-modal .pl-net-warn').textContent);
    a.sd = /인터넷에 직접 열지 마세요/.test(document.querySelector('#shutdown-modal .pl-net-warn').textContent);
    a.ph = el.placeholder;
    a.lan = !!document.querySelector('[onclick*="192.168.0.3"]');
    a.mgr = /network_mode/.test(document.getElementById('shutdown-modal').textContent);
    return a;
  });
  ck('★ ComfyUI 주소가 공인 IP 면 칸 아래 빨간 경고', w.vis && /공인 IP/.test(w.txt), JSON.stringify(w));
  ck('ts.net 으로 바꾸면 경고가 사라진다', w.after === 'none', w.after);
  ck('★ 연결 설정 화면에 "인터넷에 직접 열지 마세요" 고정 안내(ComfyUI·종료 도우미)', w.static && w.sd, JSON.stringify(w));
  ck('주소 예시가 ts.net 형태 · LAN(192.168.0.3) 단추 제거', /ts\.net/.test(w.ph) && !w.lan, w.ph);
  ck('종료 도우미 창에 ComfyUI-Manager network_mode 안내', w.mgr, '');
  const tcount = await p.evaluate(() => { window.__toasts = []; _plNetPublicToast('http://203.0.113.5:8188'); _plNetPublicToast('http://203.0.113.5:8188'); return window.__toasts.filter(m => /공인 IP/.test(m)).length; });
  ck('공인 IP 연결 토스트는 주소마다 한 번만', tcount === 1, tcount);

  // ══ ⑤ 가이드·문서 ══
  const guide = fs.readFileSync(path.join(ROOT, 'REMOTE_ACCESS_GUIDE.md'), 'utf8');
  const codeBlocks = (guide.match(/```[\s\S]*?```/g) || []).join('\n');
  ck('★ 가이드 어디에도 --listen 이 없다(설명 글 포함)', !/--listen/.test(guide), (guide.match(/.*--listen.*/) || [''])[0]);
  ck('★ 가이드 bat 의 CORS 는 프롬프트 랩 주소 값', /--enable-cors-header https:\/\/intionma\.github\.io/.test(codeBlocks) && !/--enable-cors-header\s*$/m.test(codeBlocks), '');
  ck('★ 가이드에 Allow-Origin * 이 없다', !/Allow-Origin['":,\s]+\*/.test(guide), (guide.match(/.*Allow-Origin.*\*.*/) || [''])[0]);
  ck('★ 앱이 만드는 도우미 스크립트에도 Allow-Origin * 이 없다', !/Allow-Origin['":,\s]+['"]?\*/.test(sc.text), '');
  ck('가이드에 tailscale serve 두 줄(/shutdown 경로) + funnel 금지 + 포트포워딩 금지', /tailscale serve --bg 8188/.test(guide) && /tailscale serve --bg --set-path \/shutdown http:\/\/localhost:8189/.test(guide) && /funnel/.test(guide) && /포트포워딩/.test(guide), '');
  ck('가이드에 ComfyUI-Manager network_mode public 금지', /network_mode = public/.test(guide), '');
  ck('가이드에 token.txt · X-Shutdown-Token · --pair · --reset-token · helper.log · 별도 폴더', /token\.txt/.test(guide) && /X-Shutdown-Token/.test(guide) && /pc_shutdown_helper\.bat --pair/.test(guide) && /--reset-token/.test(guide) && /helper\.log/.test(guide) && /별도 폴더/.test(guide), '');
  ck('★ 가이드의 bat 예시에 pause 가 없다', !/^\s*pause\s*$/mi.test(codeBlocks), '');
  ck('★ 가이드·문서에 실제 테일넷 주소를 적지 않았다', !/uver48|tailda88/.test(guide), '');
  const app = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ck('★ 앱 어디에도 change-me-1234 기본 토큰이 남아 있지 않다', !/placeholder="change-me|\|\| 'change-me-1234'|TOKEN = "change-me/.test(app), '');
  ck('★ 앱이 도우미에 ?token= 으로 보내는 곳이 없다 · Bearer 도 안 씀', !/\?token=\$\{/.test(app) && !/'Bearer ' \+ cfg\.token/.test(app), '');

  // ══ ① 5번 틀리면 잠긴다(맨 끝에 — 1분 잠기므로) ══
  for (let i = 0; i < 5; i++) await req(hp, 'POST', '/check', { 'X-Shutdown-Token': 'nope-nope-nope-nope-nope-nope' });
  r = await req(hp, 'POST', '/check', { 'X-Shutdown-Token': TOK });
  ck('★ 토큰이 5번 틀리면 맞는 토큰도 잠깐 막힌다(429)', r.status === 429, r.status + ' ' + r.body);
  ck('잠금은 콘솔에 알린다', /5번 틀려/.test(H.out), H.out.slice(-120));
  await kill(H);

  // ══ 저장소에 둔 배포본(tools/pc-shutdown)이 앱이 만드는 파일과 글자까지 같은가 ══
  //  Cowork 가 이 파일을 고정 커밋 주소로 받아 간다 — 앱 템플릿을 고치고 여기를 안 맞추면 다른 판이 깔린다.
  const dist = await p.evaluate(() => {
    const u = document.getElementById('shutdown-url'), h = document.getElementById('shutdown-host');
    const ou = u.value, oh = h.value;
    u.value = 'https://pc.tail1234.ts.net/shutdown'; h.value = '127.0.0.1';
    const r = { py: _shutdownScriptText(), bat: _shutdownBatText() };
    u.value = ou; h.value = oh;
    return r;
  });
  const distPy = fs.readFileSync(path.join(ROOT, 'tools/pc-shutdown/shutdown_server.py'), 'utf8');
  const distBat = fs.readFileSync(path.join(ROOT, 'tools/pc-shutdown/pc_shutdown_helper.bat'), 'utf8');
  ck('★ tools/pc-shutdown/shutdown_server.py = 앱이 만드는 기본 스크립트', distPy === dist.py, 'tools/pc-shutdown 을 앱 출력으로 다시 만드세요');
  ck('★ tools/pc-shutdown/pc_shutdown_helper.bat = 앱이 만드는 bat (CRLF)', distBat === dist.bat && /\r\n/.test(distBat), 'tools/pc-shutdown 을 앱 출력으로 다시 만드세요');

  ck('콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close(); await b.close();
  [comfy, ...proxies].forEach(x => { try { x.close(); } catch (e) {} });
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  console.log(f ? `\n${f} FAILED` : '\nALL PASS');
  process.exit(f ? 1 : 0);
})().catch(e => { console.log('FAIL - 검사가 죽었다 :: ' + (e && e.stack || e)); process.exit(1); });
