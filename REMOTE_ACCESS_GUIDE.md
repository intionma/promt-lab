# 폰에서 프롬프트 랩 쓰기 — 원격 사용 가이드

> **상태: 보안판으로 다시 씀 (2026-12-05 · v9.213.0)**
> PC를 켜두면 폰에서 **어디서든**(LTE·5G·외부 WiFi) 생성하고, **원격으로 PC를 끌 수도** 있다.
> ComfyUI 와 종료 도우미는 **PC 안(127.0.0.1)에만** 열고, 폰은 **Tailscale serve** 로만 들어온다.
>
> 이후 세션(다른 Claude 포함)이 현재 구성을 바로 파악하도록 남기는 문서다.

---

## 🚨 보안 사고 기록 (2026-12) — 이 문서를 고친 이유

- ComfyUI 를 **값 없는 listen 옵션**(= **0.0.0.0**:8188, 모든 네트워크)으로 열어 두었는데, 이 PC 는 **공유기 없이 공인 IP 에 직접** 붙어 있었다
  → **인터넷 전체에 인증 없이 노출**.
- 공격자가 ComfyUI-Manager 로 **명령 실행 노드**(예: `comfyui_jamworks_client` 의 `Shell_Command`)를 원격 설치 →
  관리자 권한 탈취 시도 · 브라우저 쿠키 복사 시도 · 코인 채굴기(`bzminer`) 설치.
- 같은 PC 의 `shutdown_server.py`(v2)도 **0.0.0.0:8189 + 기본 토큰 `change-me-1234` + 모든 사이트(`*`) CORS 허용** 이었다
  → 코드 실행은 안 되지만 **누구나 PC 를 끌 수 있었다.**
- 실행 bat 이 **값 없는 CORS 옵션(= `*`) + 값 없는 listen 옵션** 으로 ComfyUI 를 띄우고 도우미도 같이 띄우는 구조였다.

### 지금 규칙 (어기지 말 것)
| 규칙 | 이유 |
|---|---|
| ComfyUI 에 **listen 옵션을 주지 않는다**(기본 127.0.0.1) | 값 없는 listen 옵션은 `0.0.0.0,::` = 모든 네트워크. 공인 IP PC 면 인터넷 전체 |
| `--enable-cors-header` 에는 **반드시 값** `https://intionma.github.io` | 값을 빼면 `*` = **아무 사이트**나 내 ComfyUI 를 부를 수 있다 |
| 종료 도우미는 **v3** 만 쓴다(127.0.0.1 · token.txt 무작위 토큰 · `X-Shutdown-Token` 머리글 · POST 만 · 허용 Origin · 1초 지연·잠금) | v2 는 위 사고의 그 판이다 |
| 밖에서는 **`tailscale serve`** 만 | ⛔ **`tailscale funnel` 은 쓰지 말 것** — 인터넷 전체 공개다. ⛔ **공유기·방화벽 포트포워딩도 금지** |
| PC(테일넷 기기)를 **남과 공유하지 않는다** | serve 는 '내 테일넷의 모든 기기'에 열린다. 공유하면 그 사람도 ComfyUI 를 조종한다 |
| ComfyUI-Manager: **`network_mode = public` 금지**, `security_level` 은 **`normal` 이상**, 모르는 노드 설치 금지 (`config.ini` — `ComfyUI\user\default\ComfyUI-Manager\config.ini` 또는 새 판은 `ComfyUI\user\__manager\config.ini`) | 원격 설치가 이번 공격의 입구였다. tailscale serve 로 들어오면 ComfyUI 는 127.0.0.1 요청으로 본다 = Manager 기능이 다 열린다 → **내 기기만 들어오게 하는 것**이 전부다 |

> 사고 뒤 점검: `ComfyUI\custom_nodes` 에 모르는 폴더가 없는지, 작업 스케줄러·시작 프로그램에 모르는 항목이 없는지,
> 브라우저 비밀번호·쿠키(로그인 세션)를 바꿨는지 확인한다. (PC 쪽 정리는 사용자가 완료했다고 함 · 2026-12)

---

## 0. 현재 구성 요약

| 항목 | 내용 |
|---|---|
| PC | Windows · **유선(랜선)** · ComfyUI Windows Portable |
| 네트워크 | ⚠ **공유기 없이 공인 IP 직결** — 그래서 0.0.0.0 으로 연 것이 곧 인터넷 공개였다 |
| 연결 | **Tailscale** (메시 VPN, 무료) — 공개 노출 없이 내 기기끼리만 |
| ComfyUI | `127.0.0.1:8188` 에만 · `tailscale serve --bg 8188` → `https://<PC이름>.<테일넷>.ts.net/` |
| 종료 도우미 | v3 · 별도 폴더 · 창 없이 자동 실행 · `127.0.0.1:8189` 에만 · 스스로 `tailscale serve --bg --set-path /shutdown http://localhost:8189` → `https://<PC이름>.<테일넷>.ts.net/shutdown` |
| 앱 | GitHub Pages `https://intionma.github.io/promt-lab/` |
| 비용 | **0원** |

### 왜 Tailscale인가
- 예전엔 `http://192.168.0.3:8188`(사설 IP)이라 **폰이 집 WiFi에 붙어야만** 했고, 그 WiFi가 느리고 자주 끊겼다.
- Tailscale은 **집 WiFi를 거치지 않는다**(폰=LTE, PC=랜선) → 실제로 체감 속도 개선 확인됨.
- **https**라서 아이폰 혼합 콘텐츠 차단 문제도 함께 해결(6장).
- 주소가 **고정**이고 공개 인터넷에 노출되지 않는다(`tailnet only`).

---

## 1. Tailscale 설정

### 최초 1회
1. [tailscale.com](https://tailscale.com) 가입(Google 등 소셜 로그인)
2. PC에 설치 → 로그인
3. ⚠️ **[login.tailscale.com/admin/dns](https://login.tailscale.com/admin/dns) → `HTTPS Certificates` 활성화**
   → **빼먹으면 아래 `serve`가 인증서 오류로 실패한다. 가장 흔한 실수.**
4. 폰에 Tailscale 앱 설치 → **같은 계정** → VPN 토글 ON
   - 갤럭시: `설정 → 앱 → Tailscale → 배터리 → 제한 없음` (절전으로 끊기는 것 방지)

### 포트 노출 (관리자 PowerShell)
```powershell
tailscale serve --bg 8188                  # ComfyUI      → https://<PC이름>.<테일넷>.ts.net/          (1회)
tailscale serve --bg --set-path /shutdown http://localhost:8189   # 종료 도우미 → https://<PC이름>.<테일넷>.ts.net/shutdown
```
→ 두 번째 줄은 **종료 도우미가 켜질 때마다 스스로** 등록한다(같은 것을 다시 등록할 뿐이라 안전). 손으로 칠 필요는 없다.
→ ⚠ `tailscale serve reset`·`off` 는 ComfyUI 의 `/` 까지 지운다 — 쓰지 말 것.

확인:
```powershell
tailscale serve status
```
```
https://<PC이름>.<테일넷>.ts.net (tailnet only)
|-- /          proxy http://127.0.0.1:8188
|-- /shutdown  proxy http://localhost:8189
```
→ **`(tailnet only)`** 여야 한다. `Funnel on` 이 보이면 **즉시** `tailscale funnel reset`.

> **serve 설정은 재부팅해도 유지**된다. 다시 칠 필요 없음.
> `serve`(내 기기끼리·비공개) ↔ `funnel`(인터넷 전체 공개) — 반드시 **serve**를 쓸 것. ⛔ **funnel 금지.**
> 실제 주소는 저장소에 적지 않는다(기기명·테일넷 노출 방지). 필요하면 위 명령으로 확인.

#### 왜 종료 도우미를 ComfyUI 와 같은 주소의 `/shutdown` 경로에 붙이나
- **https 인증서 하나**로 둘 다 쓴다. `tailscale serve --tcp …` 로 열면 주소가 `http://100.x.x.x:8189`(평문)가 되어,
  https 앱(github.io)에서는 브라우저가 **혼합 콘텐츠로 막는다**(127.0.0.1 만 예외).
- 같은 주소라 앱에 넣을 것도 단순하다 — ComfyUI `https://<기기>.<tailnet>.ts.net/` · 도우미 `https://<기기>.<tailnet>.ts.net/shutdown`.
- `--set-path` 는 앞의 `/shutdown` 을 떼어 넘길 수도, 붙인 채 넘길 수도 있다 — 도우미(`_route`)가 **둘 다** 받는다.
- 예전 방식(`--https=8443` 으로 따로 연 것)도 [연결 확인]이 대신 찾아 준다. 새로 설정한다면 `/shutdown` 경로를 쓴다.

#### 크롬이 「로컬 네트워크 기기 접근」을 물으면
크롬 최신판은 공개 사이트(github.io)가 내 기기·사설망(Tailscale 100.x 포함)에 요청할 때 **한 번 허락**을 묻는다 → **[허용]**.
거절했으면 주소창 자물쇠 🔒 → 사이트 설정 → 「로컬 네트워크 기기 접근」 → 허용.

---

## 2. ComfyUI 실행 (ComfyUI 자기 bat)

ComfyUI 는 **자기 실행 파일(ComfyUI 포터블 폴더의 bat)로 따로** 켠다. 프롬프트 랩이 주는 bat(3장)은 **종료 도우미만** 켜고 ComfyUI 는 건드리지 않는다.
ComfyUI 쪽 bat 의 실행 줄은 이 모양이면 된다:

```bat
"%CD%\python_embeded\python.exe" -s "%CD%\ComfyUI\main.py" --windows-standalone-build --disable-auto-launch --enable-cors-header https://intionma.github.io
```

| 요소 | 이유 |
|---|---|
| **listen 옵션 없음** | 🔒 **보안.** 기본이 `127.0.0.1` 이다. 값 없는 listen 옵션은 `0.0.0.0,::`(모든 네트워크) — 공인 IP 직결 PC 에서 이게 해킹 입구였다. 폰은 `tailscale serve` 가 127.0.0.1 로 넘겨 준다 |
| **`--enable-cors-header https://intionma.github.io`** | **필수 + 값 필수.** 없으면 github.io 에서 접근 차단. **값을 빼면 `*`(모든 사이트 허용)** 이 되어 아무 웹페이지나 내 ComfyUI 를 부를 수 있다 |
| `--disable-auto-launch` | 실행할 때마다 크롬으로 ComfyUI 창이 뜨는 것 방지 |
| **`%CD%` (사용자 변수 대신)** | `set "ROOT=..."` 방식은 변수가 비면 경로가 `\python_embeded\...`가 되어 실패. **`cd /d` 직후의 `%CD%`는 절대 비지 않는다** |

- ComfyUI 의 Tailscale 길(`tailscale serve --bg 8188`)은 관리자 PowerShell 에서 **한 번만** 등록하면 재부팅해도 유지된다(1장).
- ComfyUI-Manager `config.ini` 의 `network_mode` 를 **public 으로 두지 말고**, `security_level` 은 **normal 이상**(맨 위 규칙).

> PowerShell에서 경로를 쓸 땐 **반드시 따옴표**로 감쌀 것 — 경로에 `#`이 있으면 PowerShell이 주석으로 처리해 뒤를 통째로 무시한다.

---

## 3. 원격 PC 종료 · 종료 예약 (종료 도우미 v3)

### 설치 — PC 앞에서 한 번만
앱 메뉴 → **`PC 종료`** → `종료 도우미 받기 · 설치` 펼치기

1. **[shutdown_server.py 받기]** · **[pc_shutdown_helper.bat 받기]** → 둘을 **ComfyUI 폴더가 아닌 별도 폴더**(예: `문서\pc-shutdown`)에 함께 넣는다.
   - 이 파일들에는 **토큰이 없다.** 「도우미가 받을 곳」은 **127.0.0.1(권장)** 그대로(`0.0.0.0` 은 경고 확인을 거쳐야만 고를 수 있다).
   - **예전 v2 파일(`shutdown_server.py` 를 ComfyUI 폴더에 넣어 쓰던 것)은 지운다.**
   - Python 3 이 필요하다(`py`/`python`). 없으면 bat 맨 위 `set "PY="` 에 python.exe 경로(예: ComfyUI 의 `python_embeded\python.exe`)를 적는다.
2. 그 폴더에서 명령 창을 열고 **`pc_shutdown_helper.bat --pair`** 실행 → **6자리 연결 코드**가 크게 나온다(10분 · 한 번만).
3. 폰의 프롬프트 랩 → PC 종료 → 주소 `https://<PC이름>.<테일넷>.ts.net/shutdown` → 코드 입력 → **[PC와 연결]** → `✅ 연결됨`.
   - 폰이 토큰을 받아 기억한다. 토큰은 **앱 코드·저장소·백업 파일·HTML 저장 어디에도 들어가지 않는다**(github.io 는 공개 저장소).
4. `pc_shutdown_helper.bat`(**인자 없이**)의 **바로가기를 직접** 만들어 시작 프로그램(`Win + R` → `shell:startup`)에 넣는다.
   → 이제부터는 PC 가 켜지면 도우미가 **창 없이 조용히** 켜진다. **손댈 일이 없다.**
   - 바로가기 속성의 「실행」을 **최소화**로 두면 bat 창도 잠깐만 번쩍인다.

도우미는 켜질 때 스스로 **`tailscale serve --bg --set-path /shutdown http://localhost:8189` 하나만** 등록한다(ComfyUI 의 `/` 는 건드리지 않는다).
실패해도 도우미는 계속 켜 두고 이유를 `helper.log` 에 남긴다.

### 폰을 바꿨거나 잃어버렸을 때
PC 앞에서 **`pc_shutdown_helper.bat --reset-token`** → 토큰이 새로 바뀌고(예전 폰은 더 이상 못 끈다) 연결 코드가 나온다 → 새 폰에서 입력.
켜져 있는 도우미는 **다시 켜지 않아도** 새 토큰을 바로 쓴다(token.txt 가 바뀌면 다음 요청부터 다시 읽는다).

### 파일 (도우미 폴더)
| 파일 | 내용 |
|---|---|
| `token.txt` | 토큰(처음 켜질 때 무작위 43자 · 0600). 비었거나 24자 미만이면 도우미가 **안 켜진다** |
| `pair.json` | 열린 연결 창구 — **코드의 sha256 · 만료 시각만**(코드 자체는 없음). 연결되면 지워진다 |
| `paired.txt` | 마지막으로 폰을 연결한 시각(비밀 없음) |
| `helper.log` | 기록(약 200KB 까지). **토큰은 앞 4자만, 연결 코드는 남기지 않는다** |

### 기능
- **즉시 종료**
- **예약 종료**: 15분 / 30분 / 1시간 / 2시간(최대 24시간) → 상단바에 카운트다운, 거기서 **취소** 가능

### v3 가 막는 것
| 항목 | v2 (사고 당시) | v3 |
|---|---|---|
| 바인드 | `0.0.0.0` | **`127.0.0.1`** (0.0.0.0 은 옵션 + 경고) |
| 토큰 | 기본값 `change-me-1234`(코드에 박힘) | 도우미가 만든 **무작위 43자**(`token.txt`) · 폰에는 **6자리 연결 코드**로 넘김(10분 · 한 번만 · `--pair` 때만) |
| 토큰 전달 | 주소 `?token=` (로그·기록에 남음) | **머리글** `X-Shutdown-Token` 만 |
| 종료 방법 | — | **POST 만**. GET 은 살아 있는지 확인만 |
| 토큰 비교 | `!=` | `hmac.compare_digest`(연결 코드도 해시끼리) |
| CORS | 모든 사이트(`*`) 허용 | **`https://intionma.github.io` 만**(다른 Origin 의 POST 는 403 · `/pair` 는 Origin 필수) |
| 틀린 토큰·코드 | 무제한 시도 | **1초 쉬고 401** · 5번 틀리면 **60초 잠금**(429) |
| 화면 | 콘솔 창 + 토큰 전체 출력 | **창 없이** 실행 · 기록엔 **앞 4자만** |

### 앱 ↔ 도우미 규약 (개발 참고)
| 호출 | 용도 |
|---|---|
| `GET /` · `GET /ping` | 살아 있는지 확인 (종료하지 않음 · 토큰 불필요) → `promptlab-shutdown v3` |
| `GET /status` | `{"v":3,"pairing":true/false}` — 지금 연결 코드를 받을 수 있는지(비밀 없음) |
| `POST /pair` + `{"code":"123456"}`(또는 `X-Pair-Code`) | 연결 — 성공하면 `{"token":"…"}`(no-store). 틀림 401 · 창구 닫힘/만료/이미 씀 410 · Origin 없음/다름 403 |
| `POST /check` + `X-Shutdown-Token` | 토큰 확인만 (종료하지 않음) |
| `POST /shutdown?delay=<초>` + `X-Shutdown-Token` | 즉시/예약 종료 (0~86400초) |
| `POST /cancel` + `X-Shutdown-Token` | 예약 취소 |
| `OPTIONS` | CORS 사전 요청 — 허용 Origin 에만 `Access-Control-Allow-Origin: <그 주소>` · `Allow-Headers: X-Shutdown-Token, X-Pair-Code, Content-Type` |

- 모든 경로는 앞에 `/shutdown` 이 붙어 와도 된다(`/shutdown/ping` = `/ping`) — `tailscale serve --set-path` 가 떼든 안 떼든 같다.
  앱은 주소 `…/shutdown` 뒤에 `/ping`·`/status`·`/pair`·`/check`·`/shutdown`·`/cancel` 을 붙여 부른다.
- `--pair` 를 실행할 때 숨은 도우미가 이미 8189 를 쓰고 있으면, `--pair` 창은 서버를 또 띄우지 않고 **코드만 보여 준 뒤** 연결되거나 만료되면 스스로 닫힌다
  (켜져 있는 도우미가 `pair.json` 을 읽어 코드를 받는다). 8189 가 비어 있으면 그 창이 직접 도우미가 된다.
- 스크립트 원본: `index.html`의 `_SHUTDOWN_SCRIPT` (v3) · 바인드·포트·허용 주소 주입 `_shutdownScriptText()`(토큰은 넣지 않는다) · bat `_shutdownBatText()`
- 토큰 저장(폰): `shutdown_token_v1`(기억) / sessionStorage(세션만). `shutdown_settings_v1` 에는 주소·바인드만(백업 대상).
- 시험: `PL_SHUTDOWN_DRYRUN=1` 이면 실제로 끄지 않고(serve 도 안 하고) 기록만 남긴다 · `PL_PAIR_TTL` 로 코드 수명을 줄인다(`secure-test`).

---

## 4. 매일 쓰는 흐름

1. PC 를 켜 둔다 — ComfyUI 와 종료 도우미는 각자 시작 프로그램으로 **알아서** 켜진다(도우미는 창 없음).
2. 폰: **Tailscale 토글 ON** → 프롬프트 랩 열기 → 생성
3. 끝나면 앱 메뉴 → **PC 종료** (또는 예약)

---

## 5. 문제 해결

| 증상 | 원인 / 해결 |
|---|---|
| `tailscale serve`가 인증서 오류 | **admin/dns에서 HTTPS Certificates 미활성화** (가장 흔함) |
| 도우미가 안 켜진 것 같다 | 창이 없는 게 **정상**이다. 도우미 폴더의 **`helper.log`** 를 본다(시작·tailscale serve 결과·실패 이유가 남는다). `pythonw not found` 면 Python 3 을 깔거나 bat 맨 위 `set "PY="` 에 python.exe 경로를 적는다 |
| 실행할 때마다 크롬이 열림 | `--disable-auto-launch` 추가 |
| 연결은 되는데 생성 시 CORS 오류 | `--enable-cors-header https://intionma.github.io` 누락 (값까지 정확히 — 끝에 `/` 없이) |
| 폰에서 주소를 못 찾음 | Tailscale 토글 OFF 이거나 **다른 계정**으로 로그인 |
| 잘 되다가 자꾸 끊김 | 폰 배터리 최적화 예외 미설정 |
| 종료 도우미가 안 잡힘 | ① 도우미 창이 떠 있는지(**파일을 받아만 두면 안 되고 실행**해야 함) ② 주소 끝에 **`/shutdown`** 을 붙였는지 ③ 폰이 연결돼 있는지(아니면 `pc_shutdown_helper.bat --pair` → 6자리 코드) ④ **예전 v2 파일**이면 「예전(v2) 도우미」라고 뜬다 → 새로 받아 덮어쓰기 — v9.166.0부터 **[연결 확인]이 `/shutdown`·8443·8189 를 대신 두드려 보고 주소를 자동으로 고쳐 준다** |
| "구버전 도우미"라고 떴었다 | v9.166.0 이전의 **오진**이다. 아무 서버나 응답만 하면 도우미로 쳤고, **ComfyUI 주소를 넣어 두면 도우미가 없는데도 「연결됨」**으로 보였다. 지금은 `/ping` 본문의 서명(`promptlab-shutdown`)을 확인한다 |
| https 앱에서 `http://` 주소가 안 됨 | 브라우저가 막는다(혼합 콘텐츠). **localhost·127.0.0.1만 예외.** 밖에서 쓰려면 반드시 `tailscale serve` 를 거친 **https 주소**(`https://…ts.net/shutdown`)를 쓸 것 |
| 도우미 단독 테스트 | PC 브라우저에서 `http://127.0.0.1:8189/ping` → `promptlab-shutdown v3` |
| 「토큰이 다릅니다」 | 토큰이 바뀌었다(`--reset-token` 등) → PC 앞에서 `pc_shutdown_helper.bat --pair` → 새 코드로 다시 연결 |
| 「연결 창구가 닫혔어요」 | 코드는 `--pair` 로 켰을 때만 10분 · 한 번만 받는다 → `pc_shutdown_helper.bat --pair` 로 다시 |
| 「코드가 달라요」 | `--pair` 창의 6자리를 다시 확인(5번 틀리면 1분 막힘) |
| 「여러 번 틀려 잠깐 막혔어요」 | 토큰·코드가 5번 틀려 60초 잠김(429). 1분 뒤에 다시 |
| 같은 와이파이의 `192.168.x.x:8189`·`:8188` 로 안 됨 | **정상이다.** 둘 다 127.0.0.1 에만 연다. 집에서도 Tailscale 주소를 쓴다 |

---

## 6. 아이폰 (참고)

- 갤럭시(크롬)는 자물쇠 🔒 → 사이트 설정 → "안전하지 않은 콘텐츠 허용"로 http ComfyUI 직접 연결이 됐다.
- **iOS Safari에는 그 토글이 없다**(iOS는 모든 브라우저가 WebKit 강제) → 아이폰은 **https 터널이 사실상 필수**.
  위 Tailscale 구성이면 자동 해결된다.

---

## 7. 폰에서 직접 생성은 불가능 (조사 결론)

앱이 쓰는 모델 구성:
```
UNET  : Anima-Comradeship-v1T19H   ← Cosmos Predict 2.5 (2B) 계열
CLIP  : qwen_3_06b_base            ← Qwen3 0.6B
VAE   : qwen_image_vae             ← Qwen-Image VAE
핵심  : ApplyCosmosReferenceModelPatch / CosmosReferenceConditioning
```
**세 계열을 섞은 커스텀 파이프라인**이라 모바일 런타임이 지원하지 않는다.

- **ComfyUI는 폰 GPU/NPU를 쓸 수 없다** — ComfyUI = PyTorch, Android PyTorch는 **CPU 전용**.
  PyTorch Vulkan 백엔드는 공식 문서상 "이항 산술 연산자만 GPU, 나머지는 CPU 폴백 → 느릴 것으로 예상".
- Termux로 ComfyUI는 돌지만 **CPU 전용 → 한 장 수십 분** (갤럭시 One UI 8.x는 big 코어 미사용 버그도 보고됨).
- 폰 GPU/NPU를 쓰는 런타임(`stable-diffusion.cpp` Vulkan, Local Dream QNN)은 **SD1.5/SDXL/SD3만** 지원 → Cosmos 미지원.

> 폰 단독으로 가려면 SDXL 계열로 갈아타야 하고, 그러면 **Anima 편집(원본 참조) 기능 자체를 포기**해야 한다. 사실상 새 프로젝트.

### 무료 클라우드도 부적합
- **Colab 무료**: SD WebUI/Gradio 계열 차단. ComfyUI 노트북은 유료 계정 필요.
- **Kaggle**: 주 30시간 + 개인 데이터셋 200GB로 스펙은 좋으나 **커널 터널링이 차단·약관 위반(계정 정지 사유)**.
- **Lightning AI 무료**: 월 15크레딧 + 영구 스토리지 100GB로 무료 중엔 최선이나 **4시간마다 수동 재시작**, 성인 콘텐츠 정책 미확인.

---

## 8. 대안: 클라우드 GPU (PC를 아예 안 쓸 때)

RunPod + **네트워크 볼륨**에 모델을 올려두고 쓸 때만 파드를 켠다. 앱 수정 **0**(https 주소만 입력).

| 항목 | 비용 |
|---|---|
| RTX 4090(커뮤니티) / A5000 | 시간당 $0.34 / $0.27 |
| 네트워크 볼륨 | $0.05/GB·월 |

> ⚠️ 파드를 **"정지(stop)"만 하면 스토리지가 2배($0.20/GB·월)로 계속 청구**된다. 반드시 **terminate** 후 네트워크 볼륨만 남길 것.
> ⚠️ RunPod **서버리스**는 ComfyUI 순정 API(`/prompt`·`/ws`)가 아니라 전용 API(base64)라서 **앱의 실시간 진행률·미리보기·대기열을 전부 고쳐야 한다.**

### 정책(성인 콘텐츠)
- RunPod: 약관에 NSFW 허용/금지 명시 없이 **콘텐츠 책임은 사용자**.
- Vast.ai: 공개된 명시적 정책 확인 안 됨.
- 공통: **ComfyUI를 인증 없이 공개 인터넷에 노출하지 말 것.** (2026-12 에 실제로 이렇게 털렸다 — 맨 위 사고 기록)

---

## 참고 링크

- [PyTorch Vulkan Backend](https://docs.pytorch.org/tutorials/unstable/vulkan_workflow.html) · [ExecuTorch Vulkan](https://docs.pytorch.org/executorch/1.0/android-vulkan.html)
- [local-dream (Snapdragon NPU)](https://github.com/xororz/local-dream) · [COMFYUI-ANDROID-TERMUX](https://github.com/KintCark/COMFYUI-ANDROID-TERMUX)
- [termux #5035 — One UI 8.x big core 미사용](https://github.com/termux/termux-app/issues/5035)
- [RunPod Network volumes](https://docs.runpod.io/storage/network-volumes) · [RunPod pricing](https://hackceleration.com/labs/runpod-pricing)
- [Colab SD WebUI 차단(HN)](https://news.ycombinator.com/item?id=35653698) · [Kaggle 200GB](https://www.kaggle.com/product-announcements/512322)
- [Lightning AI 무료 플랜](https://aicreditmart.com/ai-credits-providers/lightning-ai-free-plan-22-gpu-hours-month-guide-2026/)
