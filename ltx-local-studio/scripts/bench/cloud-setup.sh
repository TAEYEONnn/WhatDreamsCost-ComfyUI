#!/usr/bin/env bash
# Prepares a rented Linux GPU box (a RunPod PyTorch pod or similar, with a /workspace volume) for
# benchmarks/cases.cloud.json, with the versions used on the local PC (benchmarks/workflows/SOURCES.md).
# Only the generic cases go to a rented box; company character files never do (design ch. 3).
# Usage on the box: bash cloud-setup.sh   (W defaults to /workspace; safe to re-run)
set -euo pipefail
W=${W:-/workspace}
cd "$W"

[ -d ComfyUI ] || git clone -q --depth 1 --branch v0.48.0 https://github.com/Comfy-Org/ComfyUI.git
G=ComfyUI/custom_nodes/ComfyUI-GGUF
if [ ! -d "$G/.git" ]; then
  git init -q "$G"
  git -C "$G" fetch -q --depth 1 https://github.com/city96/ComfyUI-GGUF.git 6ea2651e7df66d7585f6ffee804b20e92fb38b8a
  git -C "$G" checkout -q FETCH_HEAD
fi

[ -x venv/bin/python ] || python3 -m venv venv || { python3 -m pip install -q virtualenv && python3 -m virtualenv -q venv; }
# cu130 wheels need driver 580+; torch 2.12.1 has no cu128 build, so older drivers get cu129
driver=$(nvidia-smi --query-gpu=driver_version --format=csv,noheader | head -1 | cut -d. -f1)
cu=$([ "$driver" -ge 580 ] && echo cu130 || echo cu129)
venv/bin/pip install -q torch==2.12.1 torchvision torchaudio --index-url "https://download.pytorch.org/whl/$cu"
venv/bin/pip install -q -r ComfyUI/requirements.txt -r "$G/requirements.txt" "huggingface_hub[hf_xet]"

[ -x node/bin/node ] || { mkdir -p node && curl -fsSL https://nodejs.org/dist/v24.18.0/node-v24.18.0-linux-x64.tar.gz | tar -xz -C node --strip-components=1; }

# repo, revision, file, ComfyUI models folder. Every repo is public (no token) and Apache-2.0.
models=(
  "Comfy-Org/Flux-2-Klein-4B 5b3abca5c0dc1ecd4eaf3340868d09063fc1c965 split_files/diffusion_models/flux-2-klein-4b.safetensors diffusion_models"
  "Comfy-Org/Flux-2-Klein-4B 5b3abca5c0dc1ecd4eaf3340868d09063fc1c965 split_files/text_encoders/qwen_3_4b.safetensors text_encoders"
  "Comfy-Org/Flux-2-Klein-4B 5b3abca5c0dc1ecd4eaf3340868d09063fc1c965 split_files/vae/flux2-vae.safetensors vae"
  "Comfy-Org/Qwen-Image-Edit f68ace85e60b4a02a323e394253731947657b7d2 split_files/diffusion_models/qwen_image_edit_2511_fp8mixed.safetensors diffusion_models"
  "Comfy-Org/Qwen-Image 1f12b17be14c89b026c51a91d67c32f84bb047bc split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors text_encoders"
  "Comfy-Org/Qwen-Image 1f12b17be14c89b026c51a91d67c32f84bb047bc split_files/vae/qwen_image_vae.safetensors vae"
  "lightx2v/Qwen-Image-Edit-2511-Lightning 107d238d68b8387e32843d0b4a2e24ceb0d3ad86 Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors loras"
  "Comfy-Org/Wan-2.2 5df3a4a3ed0628002308022198249dbbbd045d09 split_files/diffusion_models/wan2.2_ti2v_5B_fp16.safetensors diffusion_models"
  "Comfy-Org/Wan-2.2 5df3a4a3ed0628002308022198249dbbbd045d09 split_files/vae/wan2.2_vae.safetensors vae"
  "Comfy-Org/Wan-2.2 5df3a4a3ed0628002308022198249dbbbd045d09 split_files/vae/wan_2.1_vae.safetensors vae"
  "Comfy-Org/Wan-2.2 5df3a4a3ed0628002308022198249dbbbd045d09 split_files/loras/wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors loras"
  "Comfy-Org/Wan-2.2 5df3a4a3ed0628002308022198249dbbbd045d09 split_files/loras/wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors loras"
  "Comfy-Org/Wan-2.1 d6258323e18f14c60d37899da97ca555f3118259 split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors text_encoders"
  "QuantStack/Wan2.2-I2V-A14B-GGUF 6c6717459277b9cd1f72579d78a0fd62a79e57dc HighNoise/Wan2.2-I2V-A14B-HighNoise-Q8_0.gguf unet"
  "QuantStack/Wan2.2-I2V-A14B-GGUF 6c6717459277b9cd1f72579d78a0fd62a79e57dc LowNoise/Wan2.2-I2V-A14B-LowNoise-Q8_0.gguf unet"
)
for m in "${models[@]}"; do
  read -r repo rev file folder <<<"$m"
  echo "download $repo $file"
  venv/bin/hf download "$repo" "$file" --revision "$rev" --local-dir "hf/$repo" >/dev/null
  mkdir -p "ComfyUI/models/$folder"
  ln -sfn "$W/hf/$repo/$file" "ComfyUI/models/$folder/$(basename "$file")"
done

# self-check: every model resolves to a non-empty file and torch sees the GPU
for m in "${models[@]}"; do
  read -r _ _ file folder <<<"$m"
  [ -s "ComfyUI/models/$folder/$(basename "$file")" ] || { echo "missing model: $folder/$(basename "$file")" >&2; exit 1; }
done
venv/bin/python -c "import torch; assert torch.cuda.is_available(); print(torch.__version__, torch.cuda.get_device_name(0))"
echo "setup ok"
