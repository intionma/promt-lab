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
| 종료 도우미는 **v3** 만 쓴다(127.0.0.1 · 무작위 토큰 · 머리글 인증 · 허용 Origin · 잠금) | v2 는 위 사고의 그 판이다 |
| 밖에서는 **`tailscale serve`** 만 | ⛔ **`tailscale funnel` 은 쓰지 말 것** — 인터넷 전체 공개다 |
| PC(테일넷 기기)를 **남과 공유하지 않는다** | serve 는 '내 테일넷의 모든 기기'에 열린다. 공유하면 그 사람도 ComfyUI 를 조종한다 |
| ComfyUI-Manager 보안 수준은 **`normal` 이상**, 모르는 노드 설치 금지 | 원격 설치가 이번 공격의 입구였다. tailscale serve 로 들어오면 ComfyUI 는 127.0.0.1 요청으로 본다 = Manager 기능이 다 열린다 → **내 기기만 들어오게 하는 것**이 전부다 |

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
| 종료 도우미 | v3 · `127.0.0.1:8189` 에만 · `tailscale serve --bg --https=8443 8189` → `https://<PC이름>.<테일넷>.ts.net:8443` |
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

### 포트 노출 (관리자 PowerShell, 각 1회)
```powershell
tailscale serve --bg 8188                  # ComfyUI      → https://<PC이름>.<테일넷>.ts.net/
tailscale serve --bg --https=8443 8189     # 종료 도우미  → https://<PC이름>.<테일넷>.ts.net:8443
```

확인:
```powershell
tailscale serve status
```
```
https://<PC이름>.<테일넷>.ts.net:8443 (tailnet only)   |-- / proxy http://127.0.0.1:8189
https://<PC이름>.<테일넷>.ts.net      (tailnet only)   |-- / proxy http://127.0.0.1:8188
```
→ 두 줄 다 **`(tailnet only)`** 여야 한다. `Funnel on` 이 보이면 **즉시** `tailscale funnel reset`.

> **serve 설정은 재부팅해도 유지**된다. 다시 칠 필요 없음.
> `serve`(내 기기끼리·비공개) ↔ `funnel`(인터넷 전체 공개) — 반드시 **serve**를 쓸 것. ⛔ **funnel 금지.**
> 실제 주소는 저장소에 적지 않는다(기기명·테일넷 노출 방지). 필요하면 위 명령으로 확인.

#### 왜 종료 도우미는 `--tcp 8189` 가 아니라 `--https=8443` 인가
`tailscale serve --bg --tcp 8189 tcp://localhost:8189` 로 열면 주소가 **`http://100.x.x.x:8189`(평문 http)** 가 된다.
앱은 **https**(github.io)라서 브라우저가 http 주소로 가는 요청을 **혼합 콘텐츠로 막는다**(127.0.0.1 만 예외) → 폰 크롬에서 안 된다.
`--https=8443` 은 Tailscale 이 인증서를 붙여 **https** 로 열어 주고, 똑같이 **tailnet only** 다. 노출 범위는 같고 브라우저에서 동작한다.

#### 크롬이 「로컬 네트워크 기기 접근」을 물으면
크롬 최신판은 공개 사이트(github.io)가 내 기기·사설망(Tailscale 100.x 포함)에 요청할 때 **한 번 허락**을 묻는다 → **[허용]**.
거절했으면 주소창 자물쇠 🔒 → 사이트 설정 → 「로컬 네트워크 기기 접근」 → 허용.

---

## 2. 실행 bat (최종본)

앱 메뉴 → **PC 종료** → `종료 도우미 스크립트` 펼치기 → **[실행 bat 받기]** 로 받으면 아래와 같은 파일이 나온다.
ComfyUI 포터블 폴더(`python_embeded` 옆)에 넣고 실행한다. **ComfyUI + 종료 도우미를 한 번에** 띄운다.

```bat
@echo off
REM ComfyUI and the helper listen on 127.0.0.1 only. Reach them from your phone with Tailscale serve.
REM NEVER use "tailscale funnel". NEVER add a bare listen flag (it means 0.0.0.0 = every network).
cd /d "%~dp0"

if not exist "python_embeded\python.exe" (echo [X] python_embeded\python.exe not found & pause & exit /b)
if not exist "shutdown_server.py" (echo [X] shutdown_server.py not found & pause & exit /b)

start "" "%CD%\python_embeded\python.exe" "%CD%\shutdown_server.py"

"%CD%\python_embeded\python.exe" -s "%CD%\ComfyUI\main.py" --windows-standalone-build --disable-auto-launch --enable-cors-header https://intionma.github.io
pause
```

### 각 요소가 왜 필요한가 (⚠️ 삽질 기록 — 같은 실수 반복 금지)

| 요소 | 이유 |
|---|---|
| **listen 옵션 없음** | 🔒 **보안.** 기본이 `127.0.0.1` 이다. 값 없는 listen 옵션은 `0.0.0.0,::`(모든 네트워크) — 공인 IP 직결 PC 에서 이게 해킹 입구였다. 폰은 `tailscale serve` 가 127.0.0.1 로 넘겨 준다 |
| **`--enable-cors-header https://intionma.github.io`** | **필수 + 값 필수.** 없으면 github.io 에서 접근 차단. **값을 빼면 `*`(모든 사이트 허용)** 이 되어 아무 웹페이지나 내 ComfyUI 를 부를 수 있다 |
| `--disable-auto-launch` | 실행할 때마다 크롬으로 ComfyUI 창이 뜨는 것 방지 |
| `cd /d "%~dp0"` | bat 이 있는 폴더로 이동 — 경로를 손으로 적을 필요가 없다(다른 위치에서 실행해도 됨) |
| **`%CD%` (사용자 변수 대신)** | `set "ROOT=..."` 방식은 변수가 비면 경로가 `\python_embeded\...`가 되어 실패. **`cd /d` 직후의 `%CD%`는 절대 비지 않는다** ← 실제로 이것 때문에 계속 실패했음 |
| **`start ""` (빈 제목)** | `start "종료도우미"`처럼 한글 제목을 쓰면 파싱이 깨질 수 있음. 빈 제목이 표준 안전형 |
| **`if not exist` 사전 검사** | `start`는 실행 파일을 못 찾으면 **에러 없이 빈 CMD 창만** 띄운다 → 원인 파악 불가. 미리 검사해 화면에 이유를 띄운다 |
| **글자는 ASCII 만** | cmd 는 bat 을 OEM 코드페이지로 읽는다 — 한글이 깨지면 줄이 통째로 어긋날 수 있다 |

### 자동 실행
`Win + R` → `shell:startup` → 이 배치파일의 **바로가기** 넣기 (하나로 둘 다 실행됨)

> PowerShell에서 경로를 쓸 땐 **반드시 따옴표**로 감쌀 것 — 경로에 `#`이 있으면 PowerShell이 주석으로 처리해 뒤를 통째로 무시한다.

---

## 3. 원격 PC 종료 · 종료 예약 (종료 도우미 v3)

### 스크립트 받기 (앱이 만들어 준다)
앱 메뉴 → **`PC 종료`**

1. **주소** `https://<PC이름>.<테일넷>.ts.net:8443`
2. **토큰은 앱이 무작위로 만든다**(32자). 처음 열면 자동으로 생기고, **[🔑 새 토큰]** 으로 바꿀 수 있다.
   - 「이 기기에 토큰 기억」을 끄면 이번에만 쓰고 앱을 닫을 때 잊는다(브라우저 저장소에 안 남음).
   - 토큰은 **백업 파일·HTML 저장에 들어가지 않는다.** 새 기기에서는 새 토큰을 만들고 파일을 다시 받는다.
3. `종료 도우미 스크립트` 펼치기 → **[shutdown_server.py 받기]** → **토큰이 박힌 파일**. 열어서 고칠 필요 없음.
   - 「도우미가 받을 곳」은 **127.0.0.1(권장)** 그대로. `0.0.0.0` 은 경고 확인을 거쳐야만 고를 수 있다.
4. 받은 `shutdown_server.py`를 **ComfyUI 포터블 폴더**에 넣기 (**예전 v2 파일은 반드시 덮어쓴다**)
5. bat 재실행 → 창 2개(ComfyUI + `종료 도우미 v3 실행 중 — 127.0.0.1:8189 · 토큰 abcd…(32자) …`)
   - 콘솔에는 토큰 **앞 4자만** 나온다.
6. 앱에서 **[연결 확인]** → `✅ 연결됨 — 종료 도우미 v3 · 토큰 맞음`

### 기능
- **즉시 종료**
- **예약 종료**: 15분 / 30분 / 1시간 / 2시간(최대 24시간) → 상단바에 카운트다운, 거기서 **취소** 가능

### v3 가 막는 것
| 항목 | v2 (사고 당시) | v3 |
|---|---|---|
| 바인드 | `0.0.0.0` | **`127.0.0.1`** (0.0.0.0 은 옵션 + 경고) |
| 토큰 | 기본값 `change-me-1234` | **무작위 32자**. 비었거나 24자 미만이면 **아예 안 켜짐** |
| 토큰 전달 | 주소 `?token=` (로그·기록에 남음) | **머리글** `Authorization: Bearer …` 또는 `X-Token` |
| 토큰 비교 | `!=` | `hmac.compare_digest` |
| CORS | 모든 사이트(`*`) 허용 | **`https://intionma.github.io` 만**(다른 Origin 의 POST 는 403) |
| 틀린 토큰 | 무제한 시도 | **5번 틀리면 60초 잠금**(429) |
| 콘솔 | 토큰 전체 출력 | **앞 4자만** |

### 앱 ↔ 도우미 규약 (개발 참고)
| 호출 | 용도 |
|---|---|
| `GET /ping` | 연결 확인 (종료하지 않음 · 토큰 불필요) → `promptlab-shutdown v3` |
| `POST /check` + 토큰 머리글 | 토큰 확인만 (종료하지 않음) |
| `POST /shutdown?delay=<초>` + 토큰 머리글 | 즉시/예약 종료 (0~86400초) |
| `POST /cancel` + 토큰 머리글 | 예약 취소 |
| `OPTIONS` | CORS 사전 요청 — 허용 Origin 에만 `Access-Control-Allow-Origin: <그 주소>` |

- 스크립트 원본: `index.html`의 `_SHUTDOWN_SCRIPT` (v3) · 토큰·바인드 주입 `_shutdownScriptText()` · bat `_shutdownBatText()`
- 토큰 저장: `shutdown_token_v1`(기억) / sessionStorage(세션만). `shutdown_settings_v1` 에는 주소·바인드만(백업 대상).
- 로컬 수신 포트는 **8189 고정**. 터널 주소면 8189를 유지한다(터널이 `:8443` → `8189`로 전달하므로).
- 시험: 환경 변수 `PL_SHUTDOWN_DRYRUN=1` 이면 실제로 끄지 않고 명령만 찍는다(`secure-test`).

---

## 4. 매일 쓰는 흐름

1. PC 켜두고 나감 (배치파일 실행 상태)
2. 폰: **Tailscale 토글 ON** → 프롬프트 랩 열기 → 생성
3. 끝나면 앱 메뉴 → **PC 종료** (또는 예약)

---

## 5. 문제 해결

| 증상 | 원인 / 해결 |
|---|---|
| `tailscale serve`가 인증서 오류 | **admin/dns에서 HTTPS Certificates 미활성화** (가장 흔함) |
| 빈 CMD 창만 뜨고 도우미가 안 켜짐 | `start`가 경로를 못 찾음 → **2장 배치파일(`%CD%` + 빈 제목 + 사전 검사)** 사용 |
| 실행할 때마다 크롬이 열림 | `--disable-auto-launch` 추가 |
| 연결은 되는데 생성 시 CORS 오류 | `--enable-cors-header https://intionma.github.io` 누락 (값까지 정확히 — 끝에 `/` 없이) |
| 폰에서 주소를 못 찾음 | Tailscale 토글 OFF 이거나 **다른 계정**으로 로그인 |
| 잘 되다가 자꾸 끊김 | 폰 배터리 최적화 예외 미설정 |
| 종료 도우미가 안 잡힘 | ① 도우미 창이 떠 있는지(**파일을 받아만 두면 안 되고 실행**해야 함) ② 주소에 **`:8443`** 붙였는지 ③ 토큰 일치(파일을 새로 받으면 자동 일치) ④ **예전 v2 파일**이면 「예전(v2) 도우미」라고 뜬다 → 새로 받아 덮어쓰기 — v9.166.0부터 **[연결 확인]이 8443·8189를 대신 두드려 보고 주소를 자동으로 고쳐 준다** |
| "구버전 도우미"라고 떴었다 | v9.166.0 이전의 **오진**이다. 아무 서버나 응답만 하면 도우미로 쳤고, **ComfyUI 주소를 넣어 두면 도우미가 없는데도 「연결됨」**으로 보였다. 지금은 `/ping` 본문의 서명(`promptlab-shutdown`)을 확인한다 |
| https 앱에서 `http://` 주소가 안 됨 | 브라우저가 막는다(혼합 콘텐츠). **localhost·127.0.0.1만 예외.** 밖에서 쓰려면 반드시 `tailscale serve --https=8443` 을 거친 **https 주소**를 쓸 것 |
| 도우미 단독 테스트 | PC 브라우저에서 `http://127.0.0.1:8189/ping` → `promptlab-shutdown v3` |
| 「토큰이 여러 번 틀려 잠깐 막혔어요」 | 토큰이 5번 틀려 60초 잠김(429). 파일을 다시 받아 실행한 뒤 1분 뒤에 |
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
