---
paths:
  - "tools/pc-shutdown/**"
  - "REMOTE_ACCESS_GUIDE.md"
  - "tests/secure-test.js"
  - "tests/shutdown-test.js"
---

# 종료 도우미 · 토큰 · 접속 주소

> 2026-12-24 에 뿌리 CLAUDE.md 에서 글자 그대로 옮겼다. 새 규칙도 여기에 더한다.
> 다른 문서에 있는 것: 사고 경위와 「모든 네트워크에 열지 말 것」은 뿌리 `CLAUDE.md` 의 🔒 보안 항목에 있다. 아래는 그 항목의 나머지다.

- 종료 도우미 = **v3**(`_SHUTDOWN_SCRIPT`) + **도우미만 켜는 `pc_shutdown_helper.bat`**(`_shutdownBatText` — **ComfyUI 를 켜지 않는다**, ComfyUI 는 자기 bat 으로 따로).
  ComfyUI 폴더가 아닌 **별도 폴더**에 둔다. 사용 방식 = **PC 를 켜 두고 손대지 않는다**(사용자 결정):
  · 인자 없음 = `pythonw` 로 **창 없이** 켜고 bat 은 바로 끝난다(시작 프로그램 바로가기는 사용자가 직접) · `--pair`/`--reset-token` 만 콘솔 python.
  · ⚠ **사람을 기다리는 것 금지** — bat 에 `pause`, python 에 `input(` 을 넣지 말 것(`secure-test` 가 막는다). 창이 없으므로 기록은 `helper.log`(≈200KB 에서 자름).
  · 127.0.0.1 기본(0.0.0.0 은 확인창 + 경고) · 토큰은 처음 켜질 때 `secrets.token_urlsafe(32)` → `token.txt`(0600). 24자 미만이면 **안 켜진다.**
    ⚠ **앱·받는 파일·저장소 어디에도 토큰을 넣지 않는다**(github.io 는 공개 저장소). **콘솔·기록에는 앞 4자만**, 연결 코드는 기록에 남기지 않는다.
  · 폰 연결 = **6자리 코드**(`secrets.randbelow`) — `--pair`(또는 `--reset-token`) 로 켰을 때만 10분 · 한 번만. `pair.json` 에는 **sha256·만료 시각만**.
    숨은 도우미가 이미 8189 를 쓰고 있으면 `--pair` 창은 서버를 띄우지 않고 코드만 보여 준 뒤 연결/만료 때 스스로 끝난다 — **켜져 있는 도우미가 요청 때마다 `pair.json` 을 읽는다**(파일 기반이라 둘 다 된다).
  · `--reset-token` = 새 토큰 + `paired.txt` 지움 + 연결 코드. 켜져 있는 도우미는 **token.txt 의 mtime 이 바뀌면 요청 때 다시 읽는다**(재시작 불필요).
  · 켜질 때 **`tailscale serve --bg --set-path /shutdown http://localhost:8189` 한 줄만** 실행한다(argv 리스트·15초). ⚠ `serve reset`·`off`·`funnel`·`/` 를 건드리는 명령 금지 — ComfyUI 의 `/` 가 날아간다. 실패해도 계속 켜 두고 기록만.
  · **머리글 `X-Shutdown-Token` 만**(주소 `?token=` 무시) · `hmac.compare_digest` · **종료·취소·연결은 POST 만**(GET 은 상태만, `/status` = `{v:3,pairing}`) ·
    허용 Origin 만(그 주소를 그대로 돌려줌 · Allow-Headers `X-Shutdown-Token, X-Pair-Code, Content-Type` · `/pair` 는 Origin **필수**) ·
    토큰·코드가 틀리면 **1초 쉬고 401** · 5번이면 60초 잠금(429) · `/check`(토큰 확인만) · 시험 `PL_SHUTDOWN_DRYRUN=1`(serve 도 안 함) · `PL_PAIR_TTL`.
  · ⚠ 템플릿은 JS 템플릿 문자열이다 — 파이썬 쪽 역슬래시는 `\\` 로 적어야 한다(`\n` 그대로 두면 파이썬 문자열 안에 진짜 줄바꿈이 들어가 깨진다).
- **토큰은 `shutdown_token_v1`(기억) 또는 sessionStorage(세션만)** 에만 둔다. `shutdown_settings_v1`(백업 대상)에는 주소·바인드·기억 여부만.
  ⚠ `shutdown_token_v1` 은 **일부러 백업 제외**(lint EXCLUDE + `_IO_ETC_KEYS` 주석). HTML 저장·JSON 내보내기에서도 뺀다. 예전 저장분의 `settings.token` 은
  `_sdTokenLoad()` 가 꺼내 옮긴다(24자 미만 = change-me 류는 버림).
- 종료 도우미는 **ComfyUI 와 같은 ts.net 주소의 `/shutdown` 경로**로 연다: `tailscale serve --bg --set-path /shutdown http://localhost:8189`
  → 앱 주소 `https://<기기>.<tailnet>.ts.net/shutdown`(https 인증서 하나 · 혼합 콘텐츠 없음). ⚠ serve 가 앞의 `/shutdown` 을 떼는지 붙이는지
  확실하지 않아 **도우미 `_route()` 가 둘 다 받는다**(`/shutdown/ping` = `/ping`, POST `/` 또는 `/shutdown` = 종료). 예전 `:8443` 방식은 [연결 확인] 후보로만 남겼다.
- 주소가 공인 IP 면 경고(`_plNetPublicHost` — 10/8 · 172.16/12 · 192.168/16 · 100.64/10 · 127/8 · 169.254/16 · IPv6 ::1·fc00::/7·fe80::/10 은 안전,
  **이름 주소는 판정 안 함**). 입력칸 아래 `.pl-net-pub[data-for]` + 연결 성공 시 토스트 1회.
- ⚠ **크롬 153+ 는 공개 사이트 → 내 기기·사설망 요청에 「로컬 네트워크 기기 접근」 허락을 묻는다.** 검사에서 https 원본으로 localhost 를
  부르려면 `ctx.grantPermissions(['local-network-access'], { origin })` 가 필요하다(안 주면 `Failed to fetch` — 코드 탓이 아니다).
- ⚠ **Windows 는 `SO_REUSEADDR` 로 이미 듣고 있는 포트를 또 연다**(파이썬 `HTTPServer` 기본값). 그래서 `--pair` 가 켜진 도우미를 못 알아보고 **도우미가 둘**이 됐다(v9.213.1, 실사용 발견 — 리눅스 검사로는 재현 안 됨). → `_Server` 가 Windows 에서 reuse 를 끄고 `SO_EXCLUSIVEADDRUSE` 로 열며, `make_server()` 는 열기 전에 `127.0.0.1:PORT` 에 붙어 보고 누가 있으면 안 연다.
검사: `secure-test`(진짜 python 으로 도우미를 띄우고 token.txt 첫 생성 · 인자 없으면 코드 없음·410 · `--pair`(숨은 도우미가 있을 때·없을 때) · 한 번만·만료·Origin · `--reset-token` 즉시 반영 · serve argv · 기록에 토큰·코드 없음 · https 역프록시 = tailscale serve 흉내(`/shutdown` → 도우미, 나머지 → ComfyUI ·
앞부분 떼기/붙이기 둘 다) 너머로 앱에서 연결 확인·종료·예약·취소 ·
ComfyUI 는 server.py 의 CORS 미들웨어를 그대로 흉내 낸 서버로 연결 + **Anima 실제 생성 경로** · 다른 사이트 차단 · 바깥 주소로 안 닿음 ·
백업·세션 · 0.0.0.0 확인창 · 공인 IP 경고 · 가이드/bat 글자 검사).
