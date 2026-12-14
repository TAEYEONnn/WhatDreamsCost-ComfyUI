# 벤치마크 워크플로 출처

Phase 1a 벤치마크에서 쓰는 ComfyUI API 형식 워크플로다. 케이스는 `../cases.public.json`에 있다.

## 만든 방법

- ComfyUI v0.48.0(프런트엔드 1.61.13)에 딸린 템플릿 패키지 `comfyui-workflow-templates` 0.11.130(MIT, Comfy-Org/workflow_templates)에서 템플릿을 불러와 API 형식으로 내보냈다.
- 서브그래프 안 노드는 `75:61`처럼 번호가 나온다. 실행기 바인딩이 `<노드>:<필드>` 형식이라, 바깥 번호 뒤에 안쪽 번호를 세 자리로 붙여 `75061`로 바꿨다. 연결도 같이 바꿨다.
- 아래 「바꾼 점」에 적은 것 말고는 템플릿 값 그대로다.
- 2026-12-10에 RTX 3060 Ti 8GB PC에서 18개 케이스를 모두 한 번씩 돌려 결과 파일이 나오는 것을 확인했다. 시간을 줄이려고 영상 길이만 17프레임으로 줄였다.

## 파일

| 파일 | 출처 | 바꾼 점 |
| --- | --- | --- |
| `image.klein4b.t2i.api.json` | 템플릿 `image_flux2_klein_text_to_image` | 템플릿에는 base와 Distilled 서브그래프가 함께 있다. base를 끄고 Distilled(4스텝, cfg 1)만 남겼다. 모델은 bf16 `flux-2-klein-4b.safetensors` 대신 편집 템플릿과 같은 `flux-2-klein-4b-fp8.safetensors`를 쓴다(설계 7-1, 8GB GPU). |
| `image.klein4b.edit.api.json` | 템플릿 `image_flux2_klein_image_edit_4b_distilled` | 어디에도 연결되지 않은 두 번째 `LoadImage`(81)를 뺐다. 참조 이미지는 `76` 하나다. |
| `image.qwenedit2511.edit.api.json` | 템플릿 `image_qwen_image_edit_2511` | 두 번째 참조 이미지 `LoadImage`(83)를 빼고, 그것을 받던 `TextEncodeQwenImageEditPlus`(170149, 170151)의 `image2` 연결을 지웠다. 4스텝 LoRA 스위치(170168)는 템플릿 기본값대로 꺼져 있다(40스텝, cfg 4). 입력 이미지는 `FluxKontextImageScale`(170160)이 1MP 근처로 맞춘다. 대여 GPU용이다(아래 「대여 GPU 케이스」). |
| `motion.wan5b.t2v.api.json` | 템플릿 `video_wan2_2_5B_ti2v` | 템플릿은 시작 이미지 노드를 꺼 둔(bypass) 채로 온다. 그대로 내보낸 것이 텍스트로 영상 판이다. 24fps. |
| `motion.wan5b.ti2v.api.json` | 템플릿 `video_wan2_2_5B_ti2v` | 시작 이미지 `LoadImage`(56)를 켜서 `Wan22ImageToVideoLatent`(55)의 `start_image`에 이었다. 24fps. |
| `motion.wan14b.i2v.gguf.api.json` | 템플릿 `video_wan2_2_14B_i2v` | `UNETLoader` 두 개(fp8 high, low)를 ComfyUI-GGUF의 `UnetLoaderGGUF`(high 129095, low 129096, Q4_K_M)로 바꿨다. 4스텝 LoRA 스위치(129131)는 템플릿 기본값대로 꺼져 있다(20스텝, cfg 3.5). 16fps. |
| `motion.wan5b.ti2v.padwhite.api.json` | 위 `motion.wan5b.ti2v.api.json` | 시작 이미지를 `ResizeAndPadImage`(200, 흰색)로 영상 크기에 맞춰 줄이고 남는 자리를 흰색으로 채운 뒤 넣는다. Wan 노드는 비율이 다른 이미지의 가운데를 잘라 맞추므로, 정사각형 여우 이미지를 832×480에 그대로 넣으면 귀와 발이 잘린다. 배경이 흰 이미지에만 쓴다. |
| `motion.wan14b.i2v.gguf.padwhite.api.json` | 위 `motion.wan14b.i2v.gguf.api.json` | 같은 방법으로 `ResizeAndPadImage`(200, 흰색)를 넣었다. |
| `enhance.video.seedvr2.api.json` | 템플릿 `utility_seedvr2_3b_int8_upscale_video` | 바꾸지 않았다. `seedvr2_3b_int8_convrot`, 2배. |
| `enhance.video.esrgan2x.api.json` | 템플릿 `utility-gan_upscaler` | 업스케일 모델을 `RealESRGAN_x4plus.safetensors`에서 `RealESRGAN_x2plus.pth`로 바꿨다. 노드 구성은 LoadVideo → GetVideoComponents → UpscaleModelLoader → ImageUpscaleWithModel → CreateVideo → SaveVideo다. |
| `enhance.video.interpolate.film.api.json` | 템플릿 `utility_video_frame_interpolation` | 바꾸지 않았다. FILM, 프레임 2배, fps도 2배. |
| `enhance.video.interpolate.rife.api.json` | 템플릿 `utility_video_frame_interpolation` | 모델만 `rife_v4.26.safetensors`로 바꿨다. |
| `enhance.image.cutout.api.json` | 템플릿 `utility_birefnet_remove_background` | 미리보기 노드는 임시 파일만 남겨 실행기가 결과로 받지 않는다. `PreviewImage`(18)를 `SaveImage`로 바꾸고 `MaskPreview`(20)를 뺐다. 결과는 알파 채널이 있는 PNG다. |
| `enhance.video.cutout.api.json` | neuregex/freefield `apps/video-remove-bg/workflow.api.json`, 커밋 `b9540bc7e65c17efa1d3a0a68fc931fd544e5ccb`(MIT) | 받은 그대로다. 배경을 단색으로 채운 영상(11)과 매트 영상(14)을 따로 저장한다. |

## 모델 파일

ComfyUI `models/` 아래 폴더에 둔다. 저장소 뒤의 `@`는 받은 날(2026-12-10)의 리비전이다.

| 파일 | 폴더 | 받은 곳 | 라이선스 | 쓰는 워크플로 |
| --- | --- | --- | --- | --- |
| `flux-2-klein-4b-fp8.safetensors` | `diffusion_models` | Hugging Face `black-forest-labs/FLUX.2-klein-4b-fp8@5b4408e59397` | Apache-2.0 | `image.klein4b.*` |
| `qwen_3_4b.safetensors` | `text_encoders` | `Comfy-Org/Flux-2-Klein-4B@5b3abca5c0dc` | Apache-2.0 | `image.klein4b.*` |
| `flux2-vae.safetensors` | `vae` | `Comfy-Org/Flux-2-Klein-4B@5b3abca5c0dc` | Apache-2.0 | `image.klein4b.*` |
| `wan2.2_ti2v_5B_fp16.safetensors` | `diffusion_models` | `Comfy-Org/Wan-2.2@5df3a4a3ed06` | Apache-2.0 | `motion.wan5b.*` |
| `wan2.2_vae.safetensors` | `vae` | `Comfy-Org/Wan-2.2@5df3a4a3ed06` | Apache-2.0 | `motion.wan5b.*` |
| `umt5_xxl_fp8_e4m3fn_scaled.safetensors` | `text_encoders` | `Comfy-Org/Wan-2.1@d6258323e18f` | Apache-2.0 | `motion.wan5b.*`, `motion.wan14b.*` |
| `wan_2.1_vae.safetensors` | `vae` | `Comfy-Org/Wan-2.2@5df3a4a3ed06` | Apache-2.0 | `motion.wan14b.*` |
| `Wan2.2-I2V-A14B-HighNoise-Q4_K_M.gguf`, `Wan2.2-I2V-A14B-LowNoise-Q4_K_M.gguf` | `unet` | `QuantStack/Wan2.2-I2V-A14B-GGUF@6c6717459277` | Apache-2.0 | `motion.wan14b.*` |
| `wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors`, `wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors` | `loras` | `Comfy-Org/Wan-2.2@5df3a4a3ed06`(원본 lightx2v/Wan2.2-Distill-Loras) | Apache-2.0 | `motion.wan14b.*`(그래프에 들어 있어 함께 받았다) |
| `seedvr2_3b_int8_convrot.safetensors` | `diffusion_models` | `Comfy-Org/SeedVR2@a31b4bb015e3` | Apache-2.0 | `enhance.video.seedvr2` |
| `seedvr2_ema_vae_fp16.safetensors` | `vae` | `Comfy-Org/SeedVR2@a31b4bb015e3` | Apache-2.0 | `enhance.video.seedvr2` |
| `RealESRGAN_x2plus.pth` | `upscale_models` | GitHub `xinntao/Real-ESRGAN` 릴리스 v0.2.1 | BSD-3-Clause | `enhance.video.esrgan2x` |
| `film_net_fp16.safetensors` | `frame_interpolation` | `Comfy-Org/Frame-Interpolation@aa7009be4d14`(원본 google-research/frame-interpolation) | Apache-2.0 | `enhance.video.interpolate.film` |
| `rife_v4.26.safetensors` | `frame_interpolation` | `Comfy-Org/Frame-Interpolation@aa7009be4d14`(원본 hzwer/Practical-RIFE) | MIT | `enhance.video.interpolate.rife` |
| `birefnet.safetensors` | `background_removal` | `Comfy-Org/BiRefNet@884af709e9b7`(원본 ZhengPeng7/BiRefNet) | MIT | `enhance.image.cutout`, `enhance.video.cutout` |
| `flux-2-klein-4b.safetensors`(bf16) | `diffusion_models` | `Comfy-Org/Flux-2-Klein-4B@5b3abca5c0dc` | Apache-2.0 | 대여 GPU `image.klein4b.bf16.*` |
| `qwen_image_edit_2511_fp8mixed.safetensors` | `diffusion_models` | `Comfy-Org/Qwen-Image-Edit@f68ace85e60b` | Apache-2.0 | 대여 GPU `image.qwenedit2511.*` |
| `qwen_2.5_vl_7b_fp8_scaled.safetensors` | `text_encoders` | `Comfy-Org/Qwen-Image@1f12b17be14c`(템플릿은 다른 저장소의 같은 이름 파일을 가리킨다) | Apache-2.0 | 대여 GPU `image.qwenedit2511.*` |
| `qwen_image_vae.safetensors` | `vae` | `Comfy-Org/Qwen-Image@1f12b17be14c` | Apache-2.0 | 대여 GPU `image.qwenedit2511.*` |
| `Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors` | `loras` | `lightx2v/Qwen-Image-Edit-2511-Lightning@107d238d68b8` | Apache-2.0 | 대여 GPU `image.qwenedit2511.*`(그래프에 들어 있어 함께 받는다) |
| `Wan2.2-I2V-A14B-HighNoise-Q8_0.gguf`, `Wan2.2-I2V-A14B-LowNoise-Q8_0.gguf` | `unet` | `QuantStack/Wan2.2-I2V-A14B-GGUF@6c6717459277` | Apache-2.0 | 대여 GPU `motion.wan14b.q8.*` |

## 커스텀 노드

| 노드 | 출처 | 라이선스 | 쓰는 워크플로 |
| --- | --- | --- | --- |
| ComfyUI-GGUF | city96/ComfyUI-GGUF, 커밋 `6ea2651e7df66d7585f6ffee804b20e92fb38b8a` | Apache-2.0 | `motion.wan14b.i2v.gguf` |

나머지 워크플로는 ComfyUI 기본 노드만 쓴다.

## 케이스 파일에서 쓰는 값

- 편집(`image.klein4b.edit.*`)은 입력 이미지를 총 픽셀 수(`75080:megapixels`)에 맞춘 크기로 만든다. 768×768 입력에 0.5625MP를 주면 768×768 그대로다.
- 14B(`motion.wan14b.*`)는 길이를 프레임 수가 아니라 초(`129161:value`)로 받는다. 프레임 수는 초 × 16 + 1이라 3초가 49프레임이다.
- 여백 판(`*.padwhite`)은 `200:target_width`, `200:target_height`를 영상 크기와 같게 준다. 다르면 Wan 노드가 여백 붙인 이미지를 다시 잘라 맞춘다.

## 대여 GPU 케이스

1a 관문에서 떨어진 뒤(2026-12-10) 큰 GPU로 품질이 오르는지 보려고 만든 케이스다. `../cases.cloud.json`에 있고, 8GB PC가 아니라 빌린 GPU에서 돌린다.

- 일반 케이스만 쓴다. 회사 캐릭터 파일은 빌린 GPU에 올리지 않는다(설계 3장).
- 프롬프트, 시드, 입력 이미지는 로컬 1a 케이스와 같다. 입력 이미지는 로컬에서 만든 `image.klein4b.t2i.g01~g03` 결과(시드 1001)를 그대로 올린다.
- 로컬과 다른 점은 아래뿐이다.

| 그룹 | 로컬 1a | 대여 GPU |
| --- | --- | --- |
| `image.klein4b.bf16` | fp8 가중치 | bf16 가중치(템플릿 기본). 768×768, 4스텝 그대로 |
| `image.qwenedit2511` | (없음, 편집은 Klein) | Qwen-Image-Edit-2511 템플릿 기본값(40스텝, cfg 4, 약 1MP) |
| `motion.wan5b.720p` | 832×480 | 1280×704(세로는 704×1280, 템플릿 기본 크기). 73프레임 그대로 |
| `motion.wan14b.q8` | GGUF Q4_K_M | GGUF Q8_0. 832×480, 3초 그대로 |
| `motion.wan14b.q8.720p` | GGUF Q4_K_M, 832×480, 여우만 | GGUF Q8_0, 1280×720(세로는 720×1280), 3초. 호수, 머그, 여우 |

- 상자 준비는 `scripts/bench/cloud-setup.sh`, 실행은 `scripts/bench/cloud-run.sh <라벨>`이다. ComfyUI는 상자 안에서도 127.0.0.1에만 열고 SSH로만 다룬다.
- 결과는 상자의 `/workspace/private/results`에 쌓이고, 끝나면 로컬 개인 폴더로 옮겨 같은 방법으로 블라인드 채점한다.
