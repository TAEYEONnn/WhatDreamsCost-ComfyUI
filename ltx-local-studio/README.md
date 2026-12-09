# LTX Local Studio

Windows PC에서 Next.js와 ComfyUI를 함께 실행하는 개인용 AI 제작 도구. 모든 접속은 이 PC의 127.0.0.1로만 받는다.

## 빠른 시작

```bash
# 의존성 설치
pnpm install

# Mock Mode로 개발 서버 실행 (GPU 불필요)
pnpm dev

# 브라우저에서 http://127.0.0.1:3000 열기
```

## 실행 (Windows)

```powershell
# 비공개 데이터 폴더(저장소 밖, 예시 경로). 새 터미널부터 적용된다
setx STUDIO_PRIVATE_DATA_DIR "D:\StudioPrivate"

# ComfyUI (ComfyUI 폴더에서)
python main.py --listen 127.0.0.1 --port 8188

# Next.js (ltx-local-studio 폴더에서)
pnpm dev
```

접속 주소: `http://127.0.0.1:3000`

## 모노레포 구조

```
ltx-local-studio/
├── vendor/WhatDreamsCost-ComfyUI/   # Fork Clone (참고용, 수정 금지)
├── apps/web/                         # Next.js 제작 도구 UI
├── packages/
│   ├── shared-types/                 # Zod 스키마, TypeScript 타입
│   └── generation-core/              # Provider 인터페이스, Mock/ComfyUI/NVIDIA
└── docs/                             # 문서
```

## Provider 설정

`.env.local` 파일 생성:

```bash
# Mock Mode (기본, 외부 서버 불필요)
NEXT_PUBLIC_DEFAULT_PROVIDER=mock

# ComfyUI Mode (같은 PC의 ComfyUI)
NEXT_PUBLIC_DEFAULT_PROVIDER=comfyui
COMFYUI_BASE_URL=http://127.0.0.1:8188
```

## 검증

```bash
pnpm lint        # ESLint
pnpm typecheck   # TypeScript
pnpm test        # Vitest
pnpm build       # Production build
```

## 문서

- [아키텍처](docs/architecture.md)
- [LTX Director 분석](docs/ltx-director-audit.md)
- [ComfyUI 연동](docs/comfyui-integration.md)
- [LTX 워크플로우 Adapter](docs/ltx-workflow-adapter.md)
- [NVIDIA Build 연동](docs/nvidia-build-integration.md)
- [Upstream 상태](docs/upstream-status.md)
- [결정 사항](docs/decisions.md)
- [다음 단계](docs/next-steps.md)

## Vendor 초기 설정

```bash
git clone https://github.com/TAEYEONnn/WhatDreamsCost-ComfyUI.git vendor/WhatDreamsCost-ComfyUI
cd vendor/WhatDreamsCost-ComfyUI
git remote add upstream https://github.com/WhatDreamsCost/WhatDreamsCost-ComfyUI.git
```
