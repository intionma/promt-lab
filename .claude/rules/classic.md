---
paths:
  - "tests/editor-test.js"
  - "tests/keeporder-test.js"
  - "tests/lorapin-test.js"
---

# 클래식 엔진 · 에디터 · LoRA 트리거

> 2026-12-24 에 뿌리 CLAUDE.md 에서 글자 그대로 옮겼다. 새 규칙도 여기에 더한다.

## ⚡ 클래식 엔진은 지연 실행된다 (v9.135.0)

`index.html` 안 `<script type="text/plain" id="pl-classic-engine">` 블록(637KB)에
클래식 계열 코드(태그 DB·에디터·조합·추천·DB 관리 등)가 **문자열로** 들어 있다.
`_plEnsureClassic()` 이 `<script>` 엘리먼트에 넣어 **전역 스코프에서 동기 실행**한다.

- 클래식/스튜디오/이미지변환/인페인팅으로 들어오면 **부팅 중 즉시** 실행 → 예전과 동일.
- Anima(및 `?shared=1` 공유 진입)면 **아예 싣지 않는다.** 레이아웃 선택기를 열 때
  또는 실제로 클래식 계열로 옮길 때만 싣는다.
  > 지금은(2026-12-24 확인): v9.204 부터 메뉴 항목을 누를 때와 메뉴를 연 뒤 220ms 에도 싣는다.
  ⚠ **자동 예열(유휴 예열)을 다시 넣지 말 것** — 637KB는 쪼갤 수 없는 통짜 실행이라
  도는 동안 메인 스레드가 통째로 멈춘다. v9.135.0에서 넣었다가 '앱 뜬 직후 1초 렉'으로
  나타나 v9.137.0에서 제거했다.

### 이 블록을 고칠 때 반드시 지킬 것
- **`document.readyState === 'loading'` 을 전제로 한 코드를 넣지 말 것.**
  지연 실행 시점엔 이미 `loading` 이 아니라서 `else`(=즉시) 분기로 들어간다.
  그 즉시 분기가 블록 **아래쪽에 선언된 `let/const`** 를 건드리면 TDZ 오류로 터진다.
  (실제로 `_fixedPrefixInit()` 이 이렇게 터졌다 → `setTimeout(..., 0)` 으로 한 박자 미뤄 해결)
- 블록 안에 `</script>` 문자열을 넣지 말 것(HTML 파서가 거기서 끊는다).
- 블록은 **메인 `<script>` 보다 앞**에 있어야 한다 — `_plEnsureClassic()` 이
  `getElementById` 로 찾기 때문이다. 뒤로 옮기면 조용히 실패한다.
- Anima 쪽 코드가 이 블록의 함수를 부를 수 있으면 `typeof f === 'function'` 로 감쌀 것.
- ⚠ **`#app-container` 바깥 UI(상단바·전역 모달)에서 이 블록의 함수를 부르면 안 된다.**
  상단바는 Anima에서도 보이기 때문에 눌러도 아무 일이 안 일어난다(실제로 v9.135.0에서
  '내보내기/불러오기'가 Anima에서 안 열리게 됐다 → v9.139.0에서 수정).
  꼭 필요하면 그 진입점에서 먼저 `_plEnsureClassic()` 을 부른다.
  지금 그렇게 처리된 곳: `toggleGtMenu()`(상단 메뉴), 상단바 고정 핀 클릭,
  `openNewbieMode()`, `openLayoutPicker()`, `applyLayout()`.
- ⚠ **코드만 싣는 걸로는 부족하다.** 클래식 화면(계층 입력칸·캡슐·사이드바)은 `initApp()`이 만든다.
  Anima로 부팅하면 블록 안 부팅 분기가 `initApp`을 건너뛰므로, 그 화면을 읽는 기능
  (예: 레이어 재배치)이 터진다 → `_plEnsureClassic()` 이 마지막에 `initApp()`까지 부른다.

## 🧷 `renderChips()` 안에서 컨테이너에 `addEventListener` 하지 말 것 (v9.142.0)

`renderChips(n)` 은 `#chip-container-n` 의 **안쪽만** 새로 그린다 — 컨테이너 엘리먼트 자체는
앱이 뜰 때 한 번 만들어지고 계속 같은 것이 쓰인다. 그래서 이 함수 안에서
`container.addEventListener(...)` 를 부르면 **다시 그릴 때마다 핸들러가 한 겹씩 쌓인다.**
오래 쓸수록 한 번 놓았을 뿐인데 옛 목록을 들고 있는 핸들러들이 줄줄이 실행돼
엉뚱한 캡슐이 딸려가거나 Delete 가 여러 번 먹는다. (drop·click·keydown 셋 다 이랬다)

- 컨테이너에 거는 것은 `if (!container.dataset.plBound) { container.dataset.plBound = '1'; ... }`
  안에 넣어 **딱 한 번만** 건다.
- 그 핸들러는 클로저에 잡힌 `rawTags` 를 쓰면 안 된다(옛 값이다) —
  실행 시점에 `textarea.value` 를 **다시 읽는다.**
- 캡슐(`.prompt-chip`) 자체에 거는 건 상관없다. 캡슐은 매번 새로 만들어진다.

## 🔤 자동 정렬을 함부로 끄지 말 것 — LoRA 트리거 핀을 겸하고 있다 (v9.148.0)

`syncFromManualInput()` 의 `sortLayerByDB()` 는 **정렬만 하는 게 아니다.**
그 안에서 `_comfyTrigPins()` 로 **LoRA 트리거 워드를 프롬프트 맨 앞으로 끌어올린다.**

v9.141.0에서 "메모장처럼 쓰고 싶다"는 요청에 맞춰 텍스트 칸 blur 경로를
`keepOrder=true`(정렬 건너뜀)로 바꿨는데, 그게 **트리거 핀까지 함께 건너뛰었다.**
→ 트리거가 친 자리(대개 뒤쪽)에 묻혀 75토큰 앞머리를 벗어나고 **LoRA 가 약하게 걸린다.**
→ 사용자 증상: "얼굴이 달라진다 · 피부질감이 다르다 · 구도가 다르다 · 로라가 가끔 안 먹는다".
   캡슐 경로는 여전히 정렬해서 **간헐적으로 보였다.**

**교훈: 정렬을 끄는 변경은 프롬프트 내용 변경이다.** 순서가 바뀌면 그림이 바뀐다.
- 지금은 `editor_keeporder_v1`(기본 꺼짐 = 예전처럼 정렬) 스위치로 사용자가 고른다.
- `_IO_ETC_KEYS` 에도 등록돼 있다.
- 확인 방법: `keeporder-test`(정렬/유지 양쪽 + 트리거 위치 + 백업 포함)

### ✅ v9.170.0 — 트리거 핀을 '보낼 때' 한 번 더 (메모장 모드에서도 LoRA 가 걸리게)
정렬을 끄면 트리거 핀도 함께 꺼지는 구조 자체가 남아 있었다 → `comfyGenerate` 가
`_comfyPinTriggers(pos)` 로 **보낼 프롬프트만** 손본다. 화면의 계층 글은 안 건드린다
(메모장 모드의 뜻 유지).
- ⚠ **'구조'지 '정렬'이 아니다.** 트리거가 이미 앞머리(`_COMFY_HEAD_CHARS` = 260자 ≈ 75토큰)
  안에 있으면 **아무것도 안 한다.** 무조건 맨 앞으로 올렸더니 `score_9` 보다 앞으로 가서
  **기본 경로의 전송 프롬프트가 예전과 달라졌다** — 사용자가 항의한 "그림이 달라진다"를
  내가 그대로 재현한 꼴이라 되돌렸다.
- 검사: `lorapin-test`(정렬 켬/끔 × 짧은/긴 프롬프트 + **최적화 직전 버전과 payload 글자 비교**).
  비교본은 `git show fd2c8ac:index.html > /tmp/v112app/index.html` 로 만든다(v9.134.0 = 지연 실행 직전).

### ⚠ 스위치는 `syncFromManualInput` 안에서 보면 안 된다 (v9.148.1에서 겪음)
`keepOrder=true` 는 텍스트 칸 blur 말고도 **사용자가 일부러 배치한 경로**가 함께 쓴다:
캡슐을 다른 계층으로 끌어 옮기기(`_chipMoveRanges`) · 같은 계층 순서 바꾸기 ·
전체 모드 **[저장(적은 그대로)]**(`saveFullEditorText`).
함수 안에서 스위치를 물리면 **끌어 놓자마자 DB 순서로 튄다.**
→ `keepOrder` 는 '정렬하지 않는다'는 뜻 그대로 두고, **스위치는 blur 호출부에서만** 넘긴다
  (`onblur="... syncFromManualInput(i, _editorKeepOrderOn())"`).

### ⚠ 드래그·정렬 검사는 **실제 DB에 있는 태그**로 할 것
`aaa, bbb, ccc` 같은 가짜 태그는 `sortLayerByDB` 가 순서를 안 바꾼다(사전에 없어 전부 Infinity).
그래서 **정렬 회귀가 검사에 안 잡힌다** — v9.148.0의 위 사고를 그때의 캡슐 끌기 검사가 통과시켰다(지금은 persona p2 에 있다).
`promptDB` 에서 태그를 뽑아 쓰고, 'DB 순서와 반대로' 넣어 확인한다.
