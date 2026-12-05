// 보안판(v9.213.0) — PC 종료 도우미 v3 + ComfyUI 연결 경고 검사
//  ★ 사고: ComfyUI 를 --listen(0.0.0.0) 으로, 종료 도우미를 0.0.0.0:8189 + 기본 토큰 change-me-1234 로 열어 둔 PC 가
//    공유기 없이 공인 IP 에 붙어 있어 인터넷 전체에 노출됐다(ComfyUI-Manager 로 명령 실행 노드 설치 → 채굴기).
//  여기서 보는 것:
//   ① 앱이 만드는 shutdown_server.py — 127.0.0.1 바인드 · 무작위 토큰(24자+) · 빈 토큰이면 안 켜짐 ·
//      머리글 인증(?token= 무시) · 허용 Origin 만 · 5번 틀리면 잠금 · 콘솔엔 앞 4자만  → **진짜 python 으로 띄워서** 잰다
//   ② tailscale serve 흉내(https 역프록시) 너머로 — 앱(https://intionma.github.io 에서 연 것)이
//      종료 도우미 [연결 확인]·즉시 종료·예약·취소, ComfyUI 연결·생성까지 실제로 되는가
//   ③ ComfyUI 를 --enable-cors-header https://intionma.github.io 로 띄운 것처럼 하면 다른 사이트는 막히는가
//   ④ 토큰이 백업·HTML 저장에 안 들어가는가 · 예전 약한 토큰은 버리고 새로 만드는가 · 세션 한정 옵션
//   ⑤ 공인 IP 주소 경고 · 가이드/bat 에 맨 --listen·Allow-Origin * 가 없는가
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
// tailscale serve 처럼: https 로 받아 127.0.0.1:<port> 로 그대로 넘긴다(머리글 포함)
const serveProxy = (targetPort) => https.createServer(TLS, (q, r) => {
  const up = http.request({ host: '127.0.0.1', port: targetPort, method: q.method, path: q.url,
    headers: Object.assign({}, q.headers, { 'x-forwarded-for': '100.101.102.103', 'tailscale-user-login': 'me@example.com' }) }, (ur) => {
    r.writeHead(ur.statusCode, ur.headers); ur.pipe(r);
  });
  up.on('error', () => { r.writeHead(502); r.end('bad gateway'); });
  q.pipe(up);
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
function runHelper(file, env) {
  const ch = spawn('python3', ['-I', file], { env: Object.assign({}, process.env, { PL_SHUTDOWN_DRYRUN: '1', PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' }, env || {}), stdio: ['ignore', 'pipe', 'pipe'] });
  const o = { out: '', code: null, ch };
  ch.stdout.on('data', d => o.out += d); ch.stderr.on('data', d => o.out += d);
  ch.on('exit', c => o.code = c);
  return o;
}
const waitFor = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < (ms || 5000)) { if (fn()) return true; await sleep(50); } return false; };
const freePort = async () => { const s = http.createServer(); const p = await listen(s); await new Promise(r => s.close(r)); return p; };
// node 에서 직접 두드리기
const req = (port, method, p, headers) => new Promise((res) => {
  const q = http.request({ host: '127.0.0.1', port, method, path: p, headers: headers || {} }, (r) => {
    let b = ''; r.on('data', c => b += c); r.on('end', () => res({ status: r.statusCode, body: b, headers: r.headers }));
  });
  q.on('error', (e) => res({ status: 0, body: e.code })); q.end();
});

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
  await p.evaluate(() => { window.__toasts = []; const o = window.showToast; window.showToast = (m, t) => { window.__toasts.push(String(m)); }; });

  // ══ ④-a 예전 약한 토큰(change-me-1234)은 버리고 새로 만든다 · 설정에서 토큰이 빠진다 ══
  await p.evaluate(() => { localStorage.setItem('shutdown_settings_v1', JSON.stringify({ url: 'http://localhost:8189', token: 'change-me-1234' })); localStorage.removeItem('shutdown_token_v1'); });
  await p.evaluate(() => openShutdownModal());
  let st = await p.evaluate(() => ({ tok: document.getElementById('shutdown-token').value, type: document.getElementById('shutdown-token').type,
    set: localStorage.getItem('shutdown_settings_v1'), key: localStorage.getItem('shutdown_token_v1'),
    note: document.getElementById('shutdown-token-note').textContent, host: document.getElementById('shutdown-host').value }));
  ck('★ 예전 기본 토큰 change-me-1234 를 버리고 새 무작위 토큰을 만든다', st.tok !== 'change-me-1234' && st.tok.length >= 24 && /^[A-Za-z0-9_-]+$/.test(st.tok), st.tok);
  ck('★ 설정 키(백업 대상)에 토큰이 남지 않는다', !/token/.test(st.set), st.set);
  ck('토큰은 전용 키에 저장된다(기본: 이 기기에 기억)', st.key === st.tok, st.key);
  ck('토큰 칸은 가려진다(password)', st.type === 'password', st.type);
  ck('새 토큰이면 파일을 다시 받으라고 알린다', /다시 받아/.test(st.note), st.note);
  ck('★ 바인드 기본값은 127.0.0.1', st.host === '127.0.0.1', st.host);
  const tok2 = await p.evaluate(() => { shutdownNewToken(true); return document.getElementById('shutdown-token').value; });
  ck('[새 토큰]은 매번 다른 32자', tok2 !== st.tok && tok2.length === 32, tok2);
  // 예전 저장분의 '강한' 토큰은 옮긴다
  const mig = await p.evaluate(() => {
    localStorage.setItem('shutdown_settings_v1', JSON.stringify({ url: 'http://localhost:8189', token: 'Abcdefghijklmnopqrstuvwxyz0123' }));
    localStorage.removeItem('shutdown_token_v1');
    const t = _sdTokenLoad();
    return { t, set: localStorage.getItem('shutdown_settings_v1') };
  });
  ck('예전 저장분의 긴 토큰은 전용 키로 옮겨진다', mig.t === 'Abcdefghijklmnopqrstuvwxyz0123' && !/token/.test(mig.set), JSON.stringify(mig));

  // ══ ① 받는 스크립트 ══
  const hp = await freePort();
  const sc = await p.evaluate((port) => {
    document.getElementById('shutdown-url').value = 'http://127.0.0.1:' + port;
    shutdownNewToken(true);
    return { text: _shutdownScriptText(), tok: document.getElementById('shutdown-token').value, bat: _shutdownBatText() };
  }, hp);
  const TOK = sc.tok;
  ck('★ 스크립트 HOST 는 127.0.0.1', /^HOST  = "127\.0\.0\.1"/m.test(sc.text), (sc.text.match(/^HOST.*$/m) || [''])[0]);
  ck('★ 스크립트에 무작위 토큰이 박힌다', sc.text.indexOf('TOKEN = "' + TOK + '"') >= 0, (sc.text.match(/^TOKEN.*$/m) || [''])[0]);
  ck('★ 허용 주소는 프롬프트 랩 주소뿐(* 아님)', /^ALLOWED_ORIGINS = \["https:\/\/intionma\.github\.io"\]/m.test(sc.text), (sc.text.match(/^ALLOWED_ORIGINS.*$/m) || [''])[0]);
  ck('★ 스크립트에 Allow-Origin * · change-me · ?token 읽기가 없다', !/Allow-Origin['"],\s*['"]\*/.test(sc.text) && !/change-me/.test(sc.text) && !/q\.get\(['"]token/.test(sc.text), '');
  ck('★ 토큰 비교는 hmac.compare_digest', /hmac\.compare_digest/.test(sc.text), '');
  ck('★ bat 에 맨 --listen 이 없고 CORS 는 프롬프트 랩 주소로', !/--listen(?!\s+127)/.test(sc.bat.replace(/^REM.*$/gm, '')) && /--enable-cors-header https:\/\/intionma\.github\.io\b/.test(sc.bat), sc.bat.split('\r\n').filter(l => /main\.py/.test(l))[0]);
  ck('bat 은 ASCII 만(cmd 코드페이지에 안전)', /^[\x00-\x7f]*$/.test(sc.bat), '');
  ck('bat 에 funnel 금지 안내', /funnel/i.test(sc.bat), '');
  const PYF = path.join(TMP, 'shutdown_server.py');
  fs.writeFileSync(PYF, sc.text, 'utf8');

  // ① 빈/짧은 토큰이면 아예 안 켜진다
  const shortText = sc.text.replace(/^TOKEN = .*$/m, 'TOKEN = "short"');
  fs.writeFileSync(path.join(TMP, 'short.py'), shortText);
  const hs = runHelper(path.join(TMP, 'short.py'));
  await waitFor(() => hs.code !== null, 6000);
  ck('★ 토큰이 24자 미만이면 서버가 시작되지 않는다', hs.code === 1 && /24자/.test(hs.out), hs.code + ' ' + hs.out.slice(0, 120));
  const emptyText = await p.evaluate(() => { const el = document.getElementById('shutdown-token'); const v = el.value; el.value = ''; const t = _shutdownScriptText(); el.value = v; return t; });
  ck('토큰 칸이 비면 스크립트 TOKEN 도 비어 나간다(=안 켜짐)', /^TOKEN = ""/m.test(emptyText), (emptyText.match(/^TOKEN.*$/m) || [''])[0]);

  // ① 진짜로 띄운다
  const H = runHelper(PYF);
  await waitFor(() => /실행 중/.test(H.out), 6000);
  ck('도우미 v3 가 뜬다', /종료 도우미 v3 실행 중/.test(H.out), H.out.slice(0, 200));
  ck('★ 콘솔에는 토큰 앞 4자만 (전체는 안 찍음)', H.out.indexOf(TOK.slice(0, 4) + '…') >= 0 && H.out.indexOf(TOK) < 0, H.out.slice(0, 200));
  // 바인드 확인 — 127.0.0.1 로는 닿고, 이 기계의 바깥 주소로는 안 닿는다
  const extIp = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal);
  if (extIp) {
    const viaExt = await new Promise(res => { const q = http.request({ host: extIp.address, port: hp, path: '/ping', timeout: 2000 }, r => res(r.statusCode)); q.on('error', e => res(e.code)); q.on('timeout', () => { q.destroy(); res('TIMEOUT'); }); q.end(); });
    ck('★ 바깥 주소(' + extIp.address + ')로는 연결이 안 된다 — 127.0.0.1 에만 열림', viaExt === 'ECONNREFUSED' || viaExt === 'TIMEOUT', String(viaExt));
  } else console.log('SKIP - 바깥 주소가 없는 환경');
  let r = await req(hp, 'GET', '/ping');
  ck('/ping 은 토큰 없이 서명을 준다', r.status === 200 && r.body === 'promptlab-shutdown v3', r.status + ' ' + r.body);
  r = await req(hp, 'POST', '/shutdown?token=' + TOK);
  ck('★ 주소의 ?token= 은 인정하지 않는다(401)', r.status === 401, r.status + ' ' + r.body);
  r = await req(hp, 'POST', '/check', { 'X-Token': TOK });
  ck('X-Token 머리글로도 인증된다', r.status === 200, r.status + ' ' + r.body);
  r = await req(hp, 'POST', '/check', { Authorization: 'Bearer ' + TOK, Origin: 'https://evil.example' });
  ck('★ 허용 안 된 Origin 은 토큰이 맞아도 403', r.status === 403 && !r.headers['access-control-allow-origin'], r.status + ' ' + JSON.stringify(r.headers['access-control-allow-origin']));
  r = await req(hp, 'OPTIONS', '/shutdown', { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' });
  ck('★ 허용 안 된 Origin 의 사전 요청엔 CORS 머리글을 안 준다', !r.headers['access-control-allow-origin'], JSON.stringify(r.headers));
  r = await req(hp, 'OPTIONS', '/shutdown', { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization' });
  ck('★ 프롬프트 랩 주소에는 그 주소만 돌려준다(* 아님)', r.headers['access-control-allow-origin'] === ORIGIN && /Authorization/.test(r.headers['access-control-allow-headers'] || ''), JSON.stringify(r.headers));
  r = await req(hp, 'POST', '/shutdown?delay=999999', { Authorization: 'Bearer ' + TOK });
  ck('예약 시간은 24시간까지만', r.status === 400, r.status + ' ' + r.body);

  // ══ ② tailscale serve 흉내(https) 너머로 — 앱에서 실제로 [연결 확인]·종료·예약·취소 ══
  const sdProxy = serveProxy(hp); const sdPP = await listen(sdProxy);
  const SD_URL = 'https://localhost:' + sdPP;
  await p.evaluate((u) => { document.getElementById('shutdown-url').value = u; }, SD_URL);
  await p.evaluate(() => shutdownCheckConnection());
  await sleep(400);
  let s = await p.evaluate(() => document.getElementById('shutdown-status').textContent);
  ck('★ [연결 확인] — https 프록시 너머 v3 도우미 · 토큰까지 맞다', /종료 도우미 v3 · 토큰 맞음/.test(s), s);
  const clickConfirm = async () => { await sleep(150); await p.locator('.confirm-overlay button', { hasText: /확인|삭제|종료|예약/ }).last().click(); };
  const n0 = (H.out.match(/\[DRYRUN\]/g) || []).length;
  await p.evaluate(() => { shutdownPC(); });
  await clickConfirm();
  await waitFor(() => /DRYRUN\] .*shutdown -h now/.test(H.out), 5000);
  s = await p.evaluate(() => document.getElementById('shutdown-status').textContent);
  ck('★ 지금 PC 종료 — 도우미가 종료 명령을 실행했다(DRYRUN)', /종료 명령 전송됨/.test(s) && /DRYRUN\] .*shutdown -h now/.test(H.out), s + ' | ' + H.out.split('\n').slice(-3).join(' / '));
  await p.evaluate(() => { document.getElementById('shutdown-timer-min').value = '30'; shutdownStartTimer(); });
  await clickConfirm();
  await waitFor(() => /shutdown -h \+30/.test(H.out), 5000);
  ck('★ 타이머 예약 — 30분 예약이 도우미에 들어갔다', /shutdown -h \+30/.test(H.out), H.out.split('\n').slice(-3).join(' / '));
  await p.evaluate(() => shutdownCancelTimer());
  await waitFor(() => /shutdown -c/.test(H.out), 5000);
  s = await p.evaluate(() => document.getElementById('shutdown-status').textContent);
  ck('★ 예약 취소도 된다', /shutdown -c/.test(H.out) && /취소했습니다/.test(s), s);
  // 요청 주소에 토큰이 실리지 않았는가(브라우저가 실제로 보낸 것)
  const urls = [];
  p.on('request', q => urls.push(q.url()));
  await p.evaluate(() => shutdownCheckConnection()); await sleep(400);
  ck('★ 브라우저가 보낸 주소 어디에도 토큰이 없다', urls.length > 0 && urls.every(u => u.indexOf(TOK) < 0 && !/token=/.test(u)), urls.join(' '));
  // 토큰이 틀리면 → 사람 말로
  await p.evaluate(() => { document.getElementById('shutdown-token').value = 'WrongWrongWrongWrongWrong1'; });
  await p.evaluate(() => shutdownCheckConnection()); await sleep(400);
  s = await p.evaluate(() => document.getElementById('shutdown-status').textContent);
  ck('토큰이 틀리면 "토큰이 다릅니다"', /토큰이 다릅니다/.test(s), s);

  // ══ ④ 토큰은 백업·HTML 저장에 안 들어간다 · 세션 한정 ══
  await p.evaluate((t) => { document.getElementById('shutdown-token').value = t; _sdTokenSave(t); }, TOK);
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
  fs.writeFileSync(path.join(TMP, 'all.py'), (await p.evaluate(() => _shutdownScriptText())).replace(/^PORT  = \d+$/m, 'PORT  = ' + (await freePort())));
  const ha = runHelper(path.join(TMP, 'all.py'));
  await waitFor(() => /실행 중/.test(ha.out), 6000);
  ck('0.0.0.0 으로 켜면 도우미도 콘솔에 노출 경고를 찍는다', /인터넷 전체에 노출/.test(ha.out), ha.out.slice(0, 160));
  ha.ch.kill();
  await p.evaluate(() => shutdownSetHost('127.0.0.1'));

  // ══ ① 5번 틀리면 잠긴다(맨 끝에 — 1분 잠기므로) ══
  for (let i = 0; i < 5; i++) await req(hp, 'POST', '/check', { Authorization: 'Bearer nope-nope-nope-nope-nope-nope' });
  r = await req(hp, 'POST', '/check', { Authorization: 'Bearer ' + TOK });
  ck('★ 토큰이 5번 틀리면 맞는 토큰도 잠깐 막힌다(429)', r.status === 429, r.status + ' ' + r.body);
  ck('잠금은 콘솔에 알린다', /5번 틀려/.test(H.out), H.out.slice(-120));
  H.ch.kill();

  // ══ ② ComfyUI — tailscale serve 흉내 너머로 연결·생성 ══
  const cProxy = serveProxy(comfyP); const cPP = await listen(cProxy);
  const C_URL = 'https://localhost:' + cPP;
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
    return { n0, n1: _anima.results.length, url: document.getElementById('comfy-url').value };
  }, PNG.toString('base64'));
  const newHits = comfyHits.slice(hits0);
  ck('★ Anima 생성(앱의 실제 경로)이 https 프록시 너머에서 끝까지 — 결과가 목록에 들어온다', ag.n1 > ag.n0 && newHits.indexOf('POST /prompt') >= 0 && newHits.some(h => /^GET \/history/.test(h)),
     JSON.stringify(ag) + ' | ' + newHits.join(', '));
  await pa.close();

  // ③ 같은 ComfyUI 를 다른 사이트에서 부르면 브라우저가 막는다(--enable-cors-header 에 값을 줬으므로)
  const other = http.createServer((q, rr) => { rr.writeHead(200, { 'content-type': 'text/html' }); rr.end('<html>evil</html>'); });
  const oP = await listen(other);
  const p2 = await ctx.newPage();
  await p2.goto('http://127.0.0.1:' + oP + '/');
  const blocked = await p2.evaluate(async (u) => { try { await fetch(u + '/system_stats'); return 'allowed'; } catch (e) { return 'blocked'; } }, C_URL);
  ck('★ 다른 사이트에서는 ComfyUI 응답을 못 읽는다(CORS 값 = 프롬프트 랩 주소)', blocked === 'blocked', blocked);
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
    return a;
  });
  ck('★ ComfyUI 주소가 공인 IP 면 칸 아래 빨간 경고', w.vis && /공인 IP/.test(w.txt), JSON.stringify(w));
  ck('ts.net 으로 바꾸면 경고가 사라진다', w.after === 'none', w.after);
  ck('★ 연결 설정 화면에 "인터넷에 직접 열지 마세요" 고정 안내(ComfyUI·종료 도우미)', w.static && w.sd, JSON.stringify(w));
  ck('주소 예시가 ts.net 형태 · LAN(192.168.0.3) 단추 제거', /ts\.net/.test(w.ph) && !w.lan, w.ph);
  // 공인 IP 로 연결에 성공하면 토스트로도 한 번
  const tcount = await p.evaluate(() => { window.__toasts = []; _plNetPublicToast('http://203.0.113.5:8188'); _plNetPublicToast('http://203.0.113.5:8188'); return window.__toasts.filter(m => /공인 IP/.test(m)).length; });
  ck('공인 IP 연결 토스트는 주소마다 한 번만', tcount === 1, tcount);

  // ══ ⑤ 가이드·문서에 맨 --listen · Allow-Origin * 가 없다 ══
  const guide = fs.readFileSync(path.join(ROOT, 'REMOTE_ACCESS_GUIDE.md'), 'utf8');
  const codeBlocks = (guide.match(/```[\s\S]*?```/g) || []).join('\n');
  ck('★ 가이드 어디에도 --listen 이 없다(설명 글 포함)', !/--listen/.test(guide), (guide.match(/.*--listen.*/) || [''])[0]);
  ck('★ 받는 bat 어디에도 --listen 이 없다(주석 포함)', !/--listen/.test(sc.bat), '');
  ck('★ 가이드 bat 의 CORS 는 프롬프트 랩 주소 값', /--enable-cors-header https:\/\/intionma\.github\.io/.test(codeBlocks) && !/--enable-cors-header\s*$/m.test(codeBlocks), '');
  ck('★ 가이드에 Allow-Origin * 이 없다', !/Allow-Origin['":,\s]+\*/.test(guide), (guide.match(/.*Allow-Origin.*\*.*/) || [''])[0]);
  ck('★ 앱이 만드는 도우미 스크립트에도 Allow-Origin * 이 없다', !/Allow-Origin['":,\s]+['"]?\*/.test(sc.text), '');
  ck('가이드에 tailscale serve 두 줄 + funnel 금지', /tailscale serve --bg 8188/.test(guide) && /tailscale serve --bg --https=8443 8189/.test(guide) && /funnel/.test(guide), '');
  const app = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ck('★ 앱 어디에도 change-me-1234 기본 토큰이 남아 있지 않다(옛 판 설명 제외)', !/placeholder="change-me|\|\| 'change-me-1234'|TOKEN = "change-me/.test(app), '');
  ck('★ 앱이 도우미에 ?token= 으로 보내는 곳이 없다', !/\?token=\$\{/.test(app), '');

  ck('콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close(); await b.close();
  [comfy, sdProxy, cProxy].forEach(x => { try { x.close(); } catch (e) {} });
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  console.log(f ? `\n${f} FAILED` : '\nALL PASS');
  process.exit(f ? 1 : 0);
})().catch(e => { console.log('FAIL - 검사가 죽었다 :: ' + (e && e.stack || e)); process.exit(1); });
