# 냉털셰프 AI

냉장고 재료로 요리를 추천하는 한국어 웹앱입니다. 사진 속 재료 인식·편집, 프로필에 맞는 레시피 3종 추천, 조리 단계 체크, 선택한 요리에 대한 AI 셰프 대화를 지원합니다. 프로필과 대화 기록은 브라우저 localStorage에 저장합니다. 홈의 냉털 아이디어를 선택하면 AI 셰프에게 바로 질문합니다.

## 로컬 실행

Node.js 22.22.2 이상(22.x)과 Python 3.12 이상을 사용합니다. 프로젝트 루트에서 두 터미널을 사용합니다.

### Flask · PowerShell

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
Copy-Item backend/.env.example backend/.env # 최초 설정 시에만 실행
backend/.venv/Scripts/python.exe -m flask --app backend.app run --port 5000
```

macOS와 Linux에서는 가상환경 실행 경로를 `backend/.venv/bin/python`으로 바꿉니다.

서버 실행 전에 `backend/.env`의 `GEMINI_API_KEY`를 입력합니다. `GEMINI_MODEL`로 사용할 모델을 지정하며 예시 설정은 `gemini-3.1-flash-lite`입니다. `.env`는 Git에서 제외됩니다.

### React · Vite

```sh
cd frontend
npm ci
npm run dev
```

http://localhost:5173 에서 화면을 확인합니다. Vite는 /api 요청을 127.0.0.1:5000으로 전달합니다. 화면·프로필 기능은 키 없이 사용할 수 있고, 사진 인식·추천·채팅에는 유효한 API 키가 필요합니다.

## 검증

```powershell
backend/.venv/Scripts/python.exe -m unittest discover -s backend
npm --prefix frontend test
npm --prefix frontend run build
```

- GET /api/health → 200
- POST /api/scan/ingredients → 사진 속 재료 인식
- POST /api/scan → 사진 또는 편집한 재료로 레시피 3종 추천
- POST /api/chef/chat → 프로필·대화·선택한 레시피를 반영한 답변

자동 테스트는 외부 AI 응답을 대체합니다. 실제 연결은 예시 사진 선택 → 식재료 인식 → 추천 → 요리 선택 → “이 요리 AI 셰프에 물어보기” → 질문 전송 순서로 확인합니다. 알레르기 검사는 키워드 기반이므로 조리 전 가공품의 성분을 직접 확인해야 합니다.

## 설계 문서

- [제품·기술 명세서 v1.3](docs/냉털셰프%20AI%20제품·기술%20명세서%20v1.3.md)
- [MVP 목표 API 계약](docs/FridgeChef-v1.3.openapi.json)
