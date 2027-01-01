# 재료 사진 인식

프로젝트 루트에서 기존 백엔드 가상환경을 사용한다.

```powershell
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

`backend/.env`의 GEMINI_API_KEY에 키를 입력하고 Flask를 재시작한다. 기본 모델은 gemini-3.1-flash-lite이며 계정에서 사용할 수 있는 모델을 GEMINI_MODEL로 지정할 수 있다. 키를 프론트엔드, 로그, 커밋에 포함하지 않는다.

재료 스캔 화면에서 직접 선택하거나 예시 사진을 불러온 뒤 **식재료 인식하기**를 누른다. 이때만 앱 서버에 전처리 사진과 활성 프로필을 보낸다. Flask는 프로필을 검사하고 사진 픽셀을 JPEG로 다시 인코딩한다. Gemini에는 사진과 인식 지시문만 전달하며 store=False로 호출한다.

## POST /api/scan/ingredients

이 경로는 OpenAPI v1.3의 PhotoRequest를 받는 추가 엔드포인트다. 재료 수정 목록은 허용하지 않는다. 200 응답 예시는 `{"recognizedIngredients":["두부","오이"]}`다. 인식 단계에서는 프로필에 등록된 제외 식품도 표시한다. 실제 사용 전 사용자가 재료를 확인해야 한다.

- 400, 413, 415는 기존 스캔 입력 검증 기준을 따른다.
- 422는 인식된 재료 없음, 429는 호출 제한이다. 재시도 시 Retry-After 초만큼 기다린다.
- 500은 키 미설정, 403은 권한 오류, 502는 형식 또는 외부 서비스 오류, 504는 시간 초과다.

## POST /api/scan

사진과 프로필을 보내면 재료 인식 후 추천을 요청한다. 이미 인식한 재료가 있다면 사진 대신
`ingredientsOverride`에 재료 목록 전체를 보내 인식 호출을 생략한다. 추천 단계에서는
프로필 ID와 이름을 제외한 조리 조건, 메모, 식재료 목록과 관련 양념까지 확장한 제외 식품 목록을 Gemini에 전송한다.

Gemini에 전송하는 JSON 스키마에서만 배열 개수 제한을 제거하며 서버의 Pydantic 검증은 유지한다.
전체 소개(`overview`)의 제외 안내는 채팅과 같은 기준으로 검사하고, 개별 레시피는 기존의 엄격한 기준으로 검사한다.
추천 상세의 “이 요리 AI 셰프에 물어보기”를 누르면 선택한 레시피가 채팅 문맥으로 전달되며 채팅에서 해제할 수 있다.

성공 시 OpenAPI v1.3의 ScanResult 형식으로 추천 3종을 반환한다. 각 사용 재료는
입력한 이름과 공백, 분량 순으로 표기한다. 조건에 맞는 요리가 부족하면 422 NO_MATCH,
응답 구조나 요리 개수가 잘못되면 502 AI_INVALID_OUTPUT, 제외 식품 또는 프로필 위반을
검출하면 502 AI_CONSTRAINT_FAILED를 반환한다. 제외 식품 검사는 키워드 기반이며
모든 알레르기 유발 성분을 검출할 수 없다.

키 없이 `backend/.venv/Scripts/python.exe -m unittest discover -s backend -v`로 SDK의 HTTP 전송을 대체한 테스트를 실행할 수 있다. 실제 사진 인식 정확도와 모델 권한은 별도 확인이 필요하다.
