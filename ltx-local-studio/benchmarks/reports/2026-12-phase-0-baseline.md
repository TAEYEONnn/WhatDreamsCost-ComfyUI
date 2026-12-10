# Phase 0 baseline

| 케이스 | 구분 | 실행 | 성공률(%) | OOM | 시간 초과 | cold(초) | warm 중앙값(초) | 최대 VRAM(GiB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| motion.ltx2b.legacy.photo | baseline | 10 | 100 | 0 | 0 | 61.3 | 53.3 | 7.5 |

## 실행 조건

- 날짜: 2026-12-10 09:43–09:52
- 입력: 캐릭터가 없는 일반 사진 1장(JPEG 1200×800). 비공개 폴더에만 두고 저장소에는 넣지 않는다.
- 설정: `benchmarks/cases.public.json`의 `motion.ltx2b.legacy.photo`(768×512, 97프레임, strength 0.85, 프롬프트 "slow zoom in, gentle natural movement")
- seed: 1001~1010. r번째 실행은 1001 + (r − 1)이다. 첫 실행만 모델을 내린 뒤 시작했다(cold).
- ComfyUI: 기본 설정에 `--listen 127.0.0.1 --port 8188`
- 다른 앱: GPU를 쓰는 앱을 닫았고, 시작 전 GPU 메모리 사용량은 724MiB였다. 최대 VRAM은 GPU 전체 사용량이라 이 값이 들어 있다. ComfyUI는 남는 VRAM을 최대한 쓰므로 최대 VRAM은 최소 필요량이 아니다.
- 결과 영상 10개는 모두 768×512, 97프레임, 24fps, 4.04초였다. 가운데 프레임이 빈 화면이 아니었고, 첫 프레임과 마지막 프레임이 달랐다.

## Phase 0 관문

| 항목 | 결과 |
| --- | --- |
| 테스트(Task 1) | `pnpm test` 101개 통과(generation-core 79, web 22). lint, typecheck, build도 통과했다. 지금 브랜치(300cfdb)는 스크립트 테스트 99개를 더해 200개가 통과한다 |
| UI 생성(Task 1) | 앱에서 768×512, 4초 영상을 만들었다. ComfyUI 실행 시간은 77초(ComfyUI를 켠 뒤 첫 실행)였고, 결과 mp4(768×512, 4.04초)가 앱에서 재생됐다 |
| 사양 | Windows 11 Pro(10.0.26300), i7-12700, RAM 31.7GiB, RTX 3060 Ti 8GiB, ComfyUI 0.27.0, PyTorch 2.12.1+cu130. 자세한 내용은 [2026-12-inventory.md](2026-12-inventory.md) |
| 1.0 워크플로 10회 | 성공 10/10, OOM 0, 시간 초과 0. cold 61.3초, warm 중앙값 53.3초, 최대 VRAM 7.5GiB |

통과 조건(설계 10장)과 판정:

- 1.0 생성 재현: 통과. 앱(Task 1)과 벤치마크 도구(10회) 양쪽에서 영상을 만들었다.
- 테스트 101개 통과: 통과(Task 1).
- 사양 기록: 통과(2026-12-inventory.md).

판정: Phase 0 관문을 통과했다.
