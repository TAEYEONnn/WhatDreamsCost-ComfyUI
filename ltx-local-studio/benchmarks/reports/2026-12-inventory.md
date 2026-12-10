# 사양과 설치 목록

## 사양

- OS: win32
- ComfyUI: 0.27.0 (GPL-3.0)
- Python: 3.12.10 (tags/v3.12.10:0cc8128, Apr  8 2025, 12:21:36) [MSC v.1943 64 bit (AMD64)]
- PyTorch: 2.12.1+cu130
- RAM: 31.7 GiB
- GPU: cuda:0 NVIDIA GeForce RTX 3060 Ti : cudaMallocAsync (VRAM 8 GiB)
- CPU: 12th Gen Intel(R) Core(TM) i7-12700
- 남은 디스크: 610.6 GiB

## 모델 파일

| 파일 | 크기(GiB) | 라이선스 |
| --- | --- | --- |
| checkpoints/ltx-video-2b-v0.9.5.safetensors | 5.91 | 1.0 회귀 확인용으로만 쓴다(설계 7-3). 회사 결과물 사용 불가 |
| text_encoders/t5xxl_fp16.safetensors | 9.12 | 원본 google/t5-v1_1-xxl은 Apache-2.0. 여기서는 LTX 2B 회귀 확인에만 쓴다(설계 표에 없음) |

## 커스텀 노드

| 이름 | 원격 | 커밋 | 라이선스 |
| --- | --- | --- | --- |
| ComfyUI-KJNodes | https://github.com/kijai/ComfyUI-KJNodes.git | bc8e4ce4254bcd0050383386ee2f9d753dbf1fa5 | GPL-3.0 |
| ComfyUI-LTXVideo | https://github.com/Lightricks/ComfyUI-LTXVideo.git | aceeae9635f6d493f2893ba3c411a1c36031788a | LTX-2 Community License(2026-01-05판). 회사 결과물 사용 불가. 지금은 불러오기에 실패한다(kornia) |
| ComfyUI-VideoHelperSuite | https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git | 4ee72c065db22c9d96c2427954dc69e7b908444b | GPL-3.0 |

1.0 워크플로(`ltxv-i2v-0.9.5.json`)는 ComfyUI 기본 노드만 쓰고, 위 커스텀 노드는 쓰지 않는다.
