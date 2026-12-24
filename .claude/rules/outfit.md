---
paths:
  - "data/attire-lexicon.json"
  - "tests/ofmode-test.js"
  - "tests/ofqwen-test.js"
---

# 의상 입히기 · 정밀 입히기

> 2026-12-24 에 뿌리 CLAUDE.md 에서 글자 그대로 옮겼다. 새 규칙도 여기에 더한다.

## 👗 의상 입히기 — Anima 의 두 번째 방식 (v9.205.0 — 사용자 요청, 설계는 `docs/IMPROVE-2026-10-11.md`)
사용자: "몸은 칩으로 상세하게 고르고, **의상은 내가 첨부한 이미지의 옷을 입기**(캐릭터를 따라하는 게 아니라 옷만)."
- **새 레이아웃을 만들지 않았다.** `pl_layout` 은 그대로 `'anima'` 이고 `_anima.mode`(`'edit'|'outfit'`) 하나로 갈린다.
  부팅 지름길·공유 진입·클래식 엔진 건너뛰기가 전부 `=== 'anima'` 를 보므로, 새 이름을 만들면 그 자리를 전부 손봐야 한다
  (CLAUDE.md '흩어진 목록이 조용히 샌다'). 선택기의 「의상 입히기」 카드는 `_plPickLayout('outfit')` → 방식을 정하고 `applyLayout('anima')`.
  `applyLayout('outfit')` 도 같은 뜻으로 받는다. 화면 위 「🎨 편집 / 👗 의상 입히기」 단추는 `window._animaSetModePre(m)`.
- **1단계 = 태그 방식**: 참고 이미지 → WD14(임계값 0.3) → `data/attire-lexicon.json` 으로 **옷 태그만**(`_ofFilterTags`).
  사전은 block(정체성·몸·동작·**아동 연상**) → exact(단부루 attire 1,489개) → words 순으로 본다. 읽은 옷은 원본(srcKey)마다 기억(최대 30개).
- **생성은 참고 패치 없이 글로만**(`_animaBuildWorkflow` 의 `S.mode === 'outfit'` → `ApplyCosmosReferenceModelPatch`·`CosmosReferenceConditioning` 없음,
  KSampler 는 `_mref`, 양성은 `['67',0]`). 이름에 `edit` 가 든 LoRA(편집 LoRA)는 빼고 보낸다. 「옷 그림 참고」(0.3/0.5)를 켰을 때만 Cosmos 참조를 그 세기로.
  ⚠ **편집 모드 워크플로우는 한 글자도 안 바뀌어야 한다** — `ofmode-test` 가 편집 경로(69·71·원본 크기·편집 LoRA)를 못 박는다.
- 그림 크기는 고른 비율(`_OF_RATIOS`, 기본 832×1216)을 `snap.srcWH` 로 넘긴다. denoise 1 고정, 커스텀 워크플로우는 안 쓴다.
- 프롬프트는 `_ofCompose()` — **서술(쉼표 없음) 앞 + 태그 뒤**(Anima/Qwen 규칙). **`adult` 를 서술·태그 양쪽에 늘 넣는다**(cfg 1 이라 부정이 안 먹는다).
- ⚠ **연령 축은 20대부터(성인만)**. 어려 보이게 하는 선택지·문구를 넣지 말 것. 옷 사전의 block 에서 아동 연상 태그(loli·kindergarten·randoseru·school swimsuit·buruma …)를 빼지 말 것.
- 축은 `_OF_AXES` 한 곳 — 칩 그리기·조립·요약이 전부 여기서 읽는다. 기존 옵션 칩(가슴·후타·표정·포즈…)은 **편집 모드와 상태를 공유**한다.
  노출 교체(`kind:'base'`) 칩·아이콘은 이 방식에선 숨긴다(옷은 참고 이미지에서 온다).
- 옷을 안 읽은 채 실행하면 `_animaGenerate` 가 먼저 읽는다 → 공유 자동 생성도 그대로 된다.
- 저장: `_anima.mode`·`_anima.of` 는 `_animaSave` 목록에 있다(→ `anima_settings_v1` → 백업 포함). 모양은 `_ofState()` 가 매번 맞춘다(망가진 저장분 대비).
검사: `ofmode-test`(옷만 남기기 · 아동 연상 차단 · adult · 쉼표 없는 서술 · 참고 패치 없음 · **편집 워크플로우 무손상** · 안 읽고 실행하면 먼저 읽기 · 새로고침 유지 · 선택기 카드 · 저장 레이아웃 'anima').

### ✨ 2단계 — 정밀 입히기(Qwen-Image-Edit) (v9.206.0 — 사용자 요청)
「입히는 방식」 = `_anima.of.how`(`'tag'` 기본 | `'qwen'`). 1단계 그림(고른 몸 + 옷 태그)을 **같은 ComfyUI 요청 안에서**
Qwen-Image-Edit 에 넘긴다: 그림 1 = 1단계 출력(`_outRef` — 노드끼리 바로 잇는다, 다시 올리지 않는다) · 그림 2 = 참고 이미지(`73`).
노드 200~212 를 **뒤에 덧붙이기만** 하고 `SaveImage` 만 `212` 로 바꾼다. 배선은 ComfyUI 공식 2511 워크플로우
(UNET → (Lightning LoRA) → ModelSamplingAuraFlow 3.1 → CFGNorm · CLIPLoader `qwen_image` · TextEncodeQwenImageEditPlus 양·음 ·
FluxKontextMultiReferenceLatentMethod `index_timestep_zero` · KSampler euler/simple denoise 1).
- ⚠ **편집 모드·태그 방식 워크플로우는 v9.205.1 과 한 글자도 같아야 한다** — `ofqwen-test` 가 옛 코드(`git show 1a7fa62`)로 직접 만들어 대조한다.
- ⚠ **FluxKontextImageScale 을 넣지 말 것.** 1단계 크기(`_OF_RATIOS`)가 이미 약 1MP · 16 격자라 거기서 다시 반올림하면 비율이 틀어진다
  ('결과 크기는 노드에게 맡기지 말 것'). latent 은 그림 1 크기 그대로.
- **준비물은 `/object_info` 로 찾는다**(`_ofQDetect` — 파일 이름 하드코딩 금지): 모델 2511 > 2509 > 번호 없음, 같은 판이면 bf16(38GB)보다 가벼운 것,
  nunchaku(svdq) 제외 · GGUF(`UnetLoaderGGUF`·`CLIPLoaderGGUF`, mmproj 제외)도 받는다 · Lightning 은 **모델과 판이 맞을 때만**(이름의 N steps, cfg 1),
  Lightning 을 **미리 섞은 모델**(lightx2v `…_lightning_4steps…`)만 있으면 LoRA 를 또 걸지 않고 그 스텝 · 텍스트 인코더는 fp8 > 원본 > nvfp4,
  없으면 20스텝 cfg 4 · CFGNorm·참조 방식 노드는 있으면 건다. 옛 형식(`[목록]`)·새 형식(`'COMBO'`+options) 둘 다 읽는다.
- **없으면 막지 않는다** — 화면에 '무엇이·어느 폴더에·받을 곳'(`_OF_Q_NEED`)을 적고, 실행하면 **태그 방식으로 뽑으며 알린다**(keep 토스트, 세션당 한 번,
  고쳐지면 `_ofQWarned` 를 되돌린다). 못 붙으면 '빠졌다'가 아니라 '확인 못 함'(`conn:false`). 태그 방식을 고른 동안은 PC 에 아무것도 묻지 않는다.
- 2단계 지시문(`_ofQPrompt`)은 문장이다(Qwen 은 쉼표로 안 쪼갠다). 노드가 붙이는 **Picture 1/2** 로 부른다. **성인 · 그림 2에서는 옷만**을 못 박는다.
- 큰 모델이라 결과 대기 한도가 400 → **1200번**(약 30분, `job.settings.ofQ` 일 때만). 결과 이름표 `👗✨`.
- 고른 방식은 `_anima.of` 안이라 백업에 이미 들어간다. 감지 결과(`_ofQInfo`)는 그때뿐이라 저장하지 않는다(주소가 바뀌면·못 붙었던 결과는 20초 뒤 다시 본다).
- IPAdapter 길은 **안 만들었다** — Anima(Cosmos) 모델에는 IPAdapter 가 없어 SDXL 로 1단계를 통째로 바꿔야 하고, 그러면 그림체가 달라진다.
