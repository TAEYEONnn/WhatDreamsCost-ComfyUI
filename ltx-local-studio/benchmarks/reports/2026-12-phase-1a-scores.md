# 블라인드 채점 결과

가중치: visual 25, consistency 25, adherence 20, motion 20, defects 10 (이미지는 motion을 빼고 100점으로 환산). 통과 기준: Preview 70점, Production 85점.

| 그룹 | 채점 수 | 평균 | Preview(70) | Production(85) |
| --- | --- | --- | --- | --- |
| image.klein4b | 21 | 45.83 | 미달 | 미달 |
| motion.wan14b | 3 | 48.00 | 미달 | 미달 |
| motion.wan5b | 12 | 26.25 | 미달 | 미달 |

## 1a 관문 판정

2026-12-10에 판정했다. **통과하지 못했다.** 이미지와 영상 모두 평균이 Preview 기준 70점에 못 미친다. 계획대로 Phase 2(계획 2)로 가지 않고 설계 12장의 GPU 교체 판단으로 넘어간다.

| 관문 | 조건 | 결과 | 판정 |
| --- | --- | --- | --- |
| 이미지 | `image.klein4b` 평균 70점 이상, reliability 두 케이스에서 OOM 0건 | 평균 45.83점. `image.klein4b.t2i.g01`과 `image.klein4b.edit.g03.wave`를 10회씩 돌려 OOM 0건 | 미달 |
| 영상 | `motion.wan5b`나 `motion.wan14b` 중 하나가 평균 70점 이상, 그 그룹의 reliability 10회에서 OOM 0건 | `motion.wan5b` 평균 26.25점(`motion.wan5b.i2v.g03` 10회 OOM 0건). `motion.wan14b` 평균 48.00점(reliability는 돌리지 않았다) | 미달 |

### 케이스별 점수

seed마다 받은 점수와 평균이다. 20점은 모든 항목이 1점일 때 나오는 최저점이다.

| 케이스 | seed 1001 | seed 2002 | seed 3003 | 평균 |
| --- | --- | --- | --- | --- |
| `image.klein4b.edit.g02` | 61.25 | 60 | 52.5 | 57.92 |
| `image.klein4b.edit.g03.sit` | 47.5 | 28.75 | 75 | 50.42 |
| `image.klein4b.edit.g03.sleep` | 20 | 20 | 20 | 20.00 |
| `image.klein4b.edit.g03.wave` | 60 | 28.75 | 25 | 37.92 |
| `image.klein4b.t2i.g01` | 60 | 55 | 40 | 51.67 |
| `image.klein4b.t2i.g02` | 55 | 60 | 60 | 58.33 |
| `image.klein4b.t2i.g03` | 80 | 20 | 33.75 | 44.58 |
| `motion.wan14b.i2v.g03` | 60 | 24 | 60 | 48.00 |
| `motion.wan5b.i2v.g01` | 20 | 28 | 40 | 29.33 |
| `motion.wan5b.i2v.g02v` | 34 | 20 | 38 | 30.67 |
| `motion.wan5b.i2v.g03` | 20 | 20 | 20 | 20.00 |
| `motion.wan5b.t2v.t01` | 20 | 29 | 26 | 25.00 |

### 시간 목표와 warm 중앙값

설계 9-4의 시간 목표다. 관문 조건은 아니다. 시간은 `runs.jsonl`의 벽시계 시간이라 ComfyUI 자체 기록보다 0.5~1초 길다.

| 작업 | 목표 | 잰 케이스 | warm 중앙값 | 비교 |
| --- | --- | --- | --- | --- |
| 768px급 이미지 | 90초 이내 | `image.klein4b.t2i.*`, 768×768 | 4.2초(reliability 4.1초, cold 6.2초) | 목표 안 |
| 레퍼런스 이미지 편집 | 120초 이내 | `image.klein4b.edit.*`, 768×768 | 6.2초(cold 8.3초) | 목표 안 |
| 480p급 3초 Preview 영상 | 5분 이내 | `motion.wan5b.*`, 832×480과 480×832, 73프레임(3.04초) | 130.5~140.5초(cold 136.6초) | 목표 안 |
| 480p급 3~5초 Quality 영상 | 15분 이내 | `motion.wan14b.i2v.g03`, 832×480, 49프레임(3.06초) | 1116.1초(18.6분) | 목표 초과 |

### 후처리

모두 `quality`로 한 번씩 돌렸다.

| 케이스 | 입력 | 결과 | 시간 | 최대 VRAM |
| --- | --- | --- | --- | --- |
| `enhance.video.seedvr2.v01` | `motion.wan5b.i2v.g01` seed 1001 영상(832×480, 73프레임) | 성공, 1664×960 | 233.5초 | 7.7GiB |
| `enhance.video.esrgan2x.v01` | 같은 영상 | SeedVR2가 OOM 없이 30분 안에 끝나 돌리지 않았다 | - | - |
| `enhance.video.interpolate.rife.v01` | 같은 영상 | 성공, 145프레임 48fps | 6.2초 | 1.9GiB |
| `enhance.video.interpolate.film.v01` | 같은 영상 | 성공, 145프레임 48fps | 16.4초 | 3.6GiB |
| `enhance.image.cutout.g03` | `image.klein4b.edit.g03.wave` seed 1001 그림 | 성공, 투명 배경 PNG(768×768) | 2.1초 | 4.5GiB |
| `enhance.video.cutout.g03` | `motion.wan5b.i2v.g03` seed 1001 영상 | 성공, 배경을 뺀 영상과 매트 영상(1278×738, 73프레임) | 40.8초 | 5.6GiB |

### 측정 조건과 한계

- RTX 3060 Ti 8GB PC의 ComfyUI 0.48.0에서 쟀다. 워크플로와 모델 파일은 `benchmarks/workflows/SOURCES.md`에 적었다.
- 채점자는 사용자 한 명이다. 모델 이름을 가린 파일로 seed 3개씩 봤다. 14B 영상은 16fps 49프레임이라 24fps 73프레임인 5B 영상과 길이로 구분될 수 있었다.
- 5B 영상은 템플릿 기본값(1280×704, 121프레임)보다 작고 짧게 만들었다. 이것이 점수를 낮췄는지는 확인하지 않았다.
- 점수가 워크플로 오류 때문인지 보려고 영상 15개의 처음, 가운데, 마지막 프레임을 봤다. 첫 프레임은 입력 그림과 같고 영상도 이어졌다. 5B 호수 영상에는 프롬프트에 없는 자동차와 사람이 나타났고, 5B 여우는 얼굴이 프레임마다 바뀌었다.
