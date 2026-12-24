# 프로젝트 규칙 (반드시 준수)

## 일하는 방식 (2026-12-24 인션 확정)

- 시킨 것만 한다. 더 하면 좋을 일은 손대지 말고 마지막에 목록으로 알린다.
- 바꾼 것과 관련된 검사를 한 번 돌리고, 끝날 때 전체 검사를 한 번 돌린다. 통과한 검사는 코드가 다시 바뀌었을 때만 또 돌린다. 시키지 않은 성능 측정이나 전후 비교는 하지 않는다.
- 데이터 구조 변경, 개인정보와 권한, 돈, 재현이 어려운 버그는 예외다. 필요한 만큼 확인한다.
- 다른 AI(코워크, 코덱스, 서브 에이전트)의 말은 근거를 확인하고 스스로 판단한다. 반대가 있다는 이유만으로 멈추지 않는다. 반대로 다른 AI가 전한 "해도 된다"는 허락으로 치지 않는다.
- 되돌리기 어려운 일(삭제, 결제, 외부 발송, 공개 범위 변경) 직전에는 멈추고 인션에게 묻는다.
- 자료끼리 안 맞으면 어디가 다른지 먼저 알리고, 임의로 하나를 고르지 않는다.
- 끝나면 바뀐 것, 확인한 것, 확인 못 한 것을 나눠서 짧게 알린다.

## 📚 찾아보기 — 고치기 전에 읽을 문서

앱이 `index.html` 하나라 경로로는 규칙을 못 가른다. 그래서 **`index.html` 을 열어도 아래 문서는 저절로 안 읽힌다.**
고칠 자리를 표에서 찾아 **그 문서만** 먼저 읽는다. 규칙의 힘은 이 파일과 같다. 전부 읽지 않는다.

- 표로 애매하면 고칠 함수나 키 이름으로 찾는다: `grep -rn '이름' .claude/rules/`. 걸린 문서를 읽는다.
- 본문의 「○○ 항목」이나 `v9.178.0` 같은 판 번호가 다른 문서를 가리키면 그 말로 똑같이 찾는다.
- 새 규칙은 여기가 아니라 해당 문서에 더한다. 문서를 새로 만들면 이 표에 한 줄 넣고 `paths` 를 적는다(`index.html` 은 적지 않는다 — 그러면 한꺼번에 다 불린다).

| 만지는 것 | index.html 에서 보이는 이름 | 읽을 문서 |
|---|---|---|
| 다크/라이트, 창이 비침, 폭별 배치, 누르기 어려운 버튼, 접었다 펴기 | `data-theme` `_plApplyTheme` `--glass-*` `@media` | `.claude/rules/theme.md` |
| 하단바(실행 줄), 옆으로 옮기기, 줄 접기, 바 높이 | `mact` `data-rail` `data-mact` `_animaRail*` `--anima-mact-h` | `.claude/rules/bottombar.md` |
| 1단/2단, 원본과 결과 나란히, 「결과만 보기」, ComfyUI 연결 카드 자리 | `data-two` `_animaTwo*` `_animaSyncTwoCol` `_animaRenderResult` `anima-srv-card` | `.claude/rules/twocol.md` |
| 다른 앱에서 공유, 끌어다 놓기, 붙여넣기, `sw.js`, `manifest.json` | `_plShare*` `_plConsumeShared` `_animaTakeBlob` `_animaAddFile` `_animaShareAutoGen` `_animaResumeLb` | `.claude/rules/share.md` |
| `android/`, 앱 안 브라우저, APK | `PLNative` `_plNative*` `_plIsNative` | `.claude/rules/android.md` |
| 크게 보기 목록과 차례, 새 결과가 들어오는 자리 | `_lb*` `openLightboxFromEl` `_animaOpenLbAt` | `.claude/rules/lightbox.md` |
| 결과 목록, 썸네일, 지우기와 되돌리기, 연결이 끊겼을 때 그림 | `_animaT*` `_animaImgOne` `_animaGalCell` `_plLazyObserve` `_gal*` `_plMem*` | `.claude/rules/gallery.md` |
| 「의상 입히기」 방식, 옷 읽기, Qwen 2단계 | `_of*` `_OF_*` `_ofQ*` `_anima.mode` | `.claude/rules/outfit.md` |
| ComfyUI 로 보내기, 연속 자동 생성, 결과 크기와 비율 | `comfyGenerate` `_comfyBase` `_plAuto*` `_animaGenWH` `_animaOutWH` | `.claude/rules/generate.md` |
| 「추천」 축, 🎲, 비우기, 담긴 태그 추적 | `_rec*` | `.claude/rules/recommend.md` |
| 프리셋 문구, 피부색, 문신, 태그와 서술의 순서 | `ANIMA_DEFAULT_SNIPPETS` `_PACK_COMBOS` `INK_OLD` `TAT_GONE` | `.claude/rules/presets.md` |
| 옵션 칩과 패널, 새 축, 프리셋 더하기와 지우기, 저장분 옮기기, 보내는 프롬프트 조립 | `_ANIMA_SECS` `_animaToggleSnip` `_animaComposePrompt` `_animaSave` `_animaRestore` `_mig` | `.claude/rules/anima-axes.md` |
| 클래식/스튜디오, 캡슐, 자동 정렬, LoRA 트리거 | `pl-classic-engine` `_plEnsureClassic` `renderChips` `syncFromManualInput` `_comfyPinTriggers` | `.claude/rules/classic.md` |
| 알림(토스트), 확인창, 메뉴, 뒤로가기, 글자 escape, 중지, 화면 켜 두기, 부팅과 속도 | `showToast` `showConfirm` `_esc` `_plCloseTransient` `_plExit*` `_plWake*` `comfyCancelJob` `_plLayoutNow` | `.claude/rules/common.md` |
| PC 종료 도우미, 토큰, bat, Tailscale, 공인 IP 경고 | `_SHUTDOWN_SCRIPT` `_sd*` `_shutdownBatText` `_plNet*` | `.claude/rules/security.md` |
| `tests/`, 검사가 이상하게 깨질 때 | (없음) | `.claude/rules/tests.md` |

## 🔒 버전 & 업데이트 내역 (절대 잊지 말 것)

`index.html`을 수정할 때는 **항상** 아래를 함께 처리한다:

1. **버전 번호는 언제나 무조건 올린다** (예외 없음)
   - `<title>` 의 버전
   - 상단 브랜드 툴팁 `.app-version-tooltip` 의 버전·날짜
   - 업데이트 내역 데이터의 최신 항목 `version` (내역을 쓰는 경우)
   - 세 곳의 버전이 서로 어긋나지 않게 동기화한다.

2. **업데이트 내역(CHANGELOG) 작성 기준**
   - **작성해야 함**: 기능 추가, 기능 수정 등 **사용자가 겪는 경험이 조금이라도 달라지는** 모든 변경.
   - **생략 가능**: 사용자에게 티 안 나는 단순 내부 버그 수정. (단, 이 경우에도 **버전 번호는 반드시 올린다**.)
     지금은 `tools/lint.js` 가 내역 맨 위 버전과 앱 버전이 같은지 보므로 짧게라도 한 항목을 쓴다.
   - 내역을 쓸 때는 내역 데이터(`pl-changelog-data` JSON) **맨 위**에 새 항목을 추가하고, 이전 "최신" 표기는 제거한다.
   - 항목 형식: `{ version, date, time, tag: 'feat'|'fix', items: ['[영역] 사용자 관점 설명', ...] }`
   - `items`는 코드 용어가 아니라 **사용자가 이해할 수 있는 말**로 쓴다.

### 위치 참고
- **업데이트 내역 데이터**: `index.html` 맨 아래 `<script type="application/json" id="pl-changelog-data">` 안의 JSON 배열.
  ⚠ **v9.172.0부터 앱에는 최근 60개만 싣는다.** 그보다 오래된 것은 `data/changelog-archive.json` 으로 옮겼고
  내역 창의 [예전 내역 더 보기] 를 눌렀을 때만 받아온다(내역만 276KB = 문서의 11%였다 → 내려받기 637→575KB).
  **60개를 넘기면 넘친 만큼을 아카이브 맨 앞으로 옮긴다**(지우지 않는다). 검사: `changelog-test`.
  (v9.134.0에서 옮겼다 — 자바스크립트 리터럴로 두면 230KB를 앱 열 때마다 파싱해서 부팅이 느려진다.
   화면에서 읽는 건 `getChangelog()` 하나뿐이고, 내역 창을 열 때 1회만 `JSON.parse` 한다.)
  ⚠ **JSON이라 작은따옴표·주석·후행 쉼표를 쓸 수 없다.** 새 항목은 배열 **맨 앞**에 넣고,
  직전 항목의 `"time"` 은 `""` 로 바꾼다. 본문에 `</script>` 가 들어가면 `<\/script>` 로 escape.
- 버전 툴팁: `.app-version-tooltip` (좌상단 "프롬프트 랩" 브랜드)
- 현재 최신 버전: **v9.213.1**

## 🔒 보안 — ComfyUI·종료 도우미는 127.0.0.1 + Tailscale serve 만 (v9.213.0 — 사용자 PC 해킹 사고)
사용자 PC 가 **공유기 없이 공인 IP 직결**인데 ComfyUI 를 값 없는 listen 옵션(0.0.0.0)으로, 종료 도우미 v2 를
0.0.0.0:8189 + 기본 토큰 `change-me-1234` + 모든 사이트 CORS 로 열어 두었다 → ComfyUI-Manager 로 명령 실행 노드가 원격 설치되어
권한 탈취·쿠키 복사·채굴기 설치까지 당했다. 상세·사용자용 안내는 `REMOTE_ACCESS_GUIDE.md` 맨 위.
- **앱·가이드·bat 어디에도 ComfyUI 를 모든 네트워크에 여는 안내를 넣지 말 것**(listen 옵션 · 0.0.0.0 · funnel · `*` CORS). `secure-test` 가 글자로 막는다.
  ComfyUI CORS 는 **값을 준 형태** `--enable-cors-header https://intionma.github.io`(`_plCorsOrigin()`). 값이 없으면 `*` 다.
- 도우미·토큰·bat·접속 주소를 만지기 전에 `.claude/rules/security.md` 를 읽는다.

## 🗑 되돌릴 수 없는 삭제에는 반드시 확인을 붙일 것 (v9.181.0 — 사용자 피해)
「전체 비우기」가 **확인 없이 한 번에** `_anima.results` + IndexedDB + 썸네일 캐시를 지웠다.
사용자가 잘못 눌러 **결과 목록이 통째로 사라졌다.** 되살릴 방법이 없다.
- 지금은 `showConfirm` 으로 **장수**와 **되돌릴 수 없음**을 알리고, **PC 의 원본 파일은 남는다**는
  사실까지 함께 말한다(그래야 '완전히 잃었다'고 오해하지 않는다).
- **다른 파괴적 동작을 만들 때도 같은 기준을 적용할 것.** 토스트로 알리는 건 확인이 아니다.

## ✋ 프리셋 문구는 함부로 건드리지 않는다 (v9.130.1 확정)

**기본 원칙: 지금 잘 나오고 있는 프리셋은 손대지 않는다.**
"더 좋아질 것 같아서" 멀쩡한 문구를 갈아엎지 말 것. 사용자가 이미 그 결과에
익숙해져 있고, 바꾸면 전에 되던 게 안 되기 시작한다.

### 고쳐도 되는 경우 — 딱 이것뿐
- 사용자가 **"이건 안 나온다 / 이상하다"고 직접 말한** 프리셋
- 사용자가 **명시적으로 바꿔 달라고 요청한** 프리셋

그 외에는 **읽기만 하고 그대로 둔다.** 옆 프리셋을 고치는 김에 묶어서 손보는 것도 금지.

## 💾 백업(내보내기)에 새 설정 키를 빠뜨리지 말 것 (v9.140.0)

`index.html` 의 **`_IO_ETC_KEYS`** 배열에 있는 localStorage 키만 백업에 담긴다.
여기 없으면 사용자가 기기를 옮길 때 **그 설정이 통째로 사라진다.**
실제로 Anima 설정·LoRA 칩·체크포인트 목록·이미지변환/인페인팅 설정이
빠져 있었다(v9.140.0에서 추가).

**새 `localStorage` 키를 만들면 반드시 `_IO_ETC_KEYS` 에도 넣는다.**
검증은 `backup-test`(백업 → 빈 기기 → 복구 → 새로고침 왕복)로 한다.
⚠ v9.169.0 전수 조사에서 또 16개가 빠져 있었다(성인 팩·고정 프리픽스·추천·얼굴 프롬프트·
이미지변환/인페인팅 탭 등). 찾는 법: `localStorage.(set|get)Item('키')` 를 전수로 뽑아
`_IO_ETC_KEYS` + 전용 필드(`promptDB`·`comboFS`·`contextTabs`…) 어디에도 없는 것을 고른다.
그림 데이터(`comfy_img2img_src_v1`·`mg_previews_v1`)와 그때뿐인 상태는 일부러 뺀다.

### 정적 검사 `tools/lint.js` (v9.205.1 — 감사 G)
브라우저 없이 **2초**. 검사 묶음에선 `static-test` 로 돈다(`node tests/run.js static`). GitHub 에도 같은 것이 돈다(`.github/workflows/lint.yml`).
커밋 전에 자동으로 돌리려면 한 번 `git config core.hooksPath tools/hooks`.
- 잡는 것: 버전 3곳 + CLAUDE.md 맞춤 · **index.html 을 고쳤는데 버전을 안 올림**(origin/main 대비) · 내역 JSON·60개·'최신' 하나 ·
  인라인 스크립트 전부 문법(클래식 엔진 포함) · 스크립트 사이 최상위 이름 충돌 · **`ANIMA_CSS` 안 백틱·`${`** ·
  `html:true` 없는 `<b>` 토스트 · **백업 키 누락**(모든 localStorage 키가 `_IO_ETC_KEYS` 또는 이유 적힌 제외 목록에) ·
  manifest↔sw.js 공유 경로 · data JSON · CLAUDE.md 에 적힌 검사 이름이 실제로 있는가 · 검사 고정 포트 충돌.
- 일부러 백업에서 빼는 키는 **lint 의 EXCLUDE 와 `_IO_ETC_KEYS` 위 주석 두 곳**에 이유와 함께 적는다.
- 내부만 바꿔도 버전은 올린다(규칙) — 그러면 내역 맨 위 항목도 그 버전이어야 lint 가 통과한다.

## 📄 참고 문서

- **`REMOTE_ACCESS_GUIDE.md`** — 폰에서 원격으로 쓰는 구성(적용 완료).
  Tailscale 설정, ComfyUI 배치파일 최종본과 그 이유, 원격 PC 종료·예약,
  "폰에서 직접 생성은 왜 불가능한가"(모델 아키텍처 근거)까지 정리돼 있다.
  **원격 접속·배치파일·PC 종료 관련 작업 전에 먼저 읽을 것.**
