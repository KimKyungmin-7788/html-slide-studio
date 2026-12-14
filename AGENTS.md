# HTML 슬라이드 스튜디오

교사가 자기 컴퓨터의 Codex·Claude Code를 연결해 장마다 대본과 화면을 맞춰 가며 HTML 발표를 만드는 로컬 프로그램.

## 문서
- docs/PRD.md: 무엇을, 왜 만드는가
- docs/DEVELOPMENT.md: 어떤 순서로, 어떻게 만드는가(데이터 구조, AI 호출, 개발 단계)
- docs/DESIGN.md: 편집 화면과 슬라이드 테마·블록·모션 규칙
- docs/reference-knowhow.md: 이전 발표 제작 노하우와 디버깅 기록(참고용 원본)

작업을 시작하기 전에 관련 문서를 읽는다. 문서와 코드가 어긋나면 고치기 전에 먼저 알린다.

## 기술 스택
- Node.js 로컬 서버(TypeScript): AI CLI 호출, 파일 저장, 저장본 기록(git)
- 편집 화면: React + TypeScript + Vite
- 발표 엔진과 내보낸 발표: 라이브러리 없는 순수 HTML·CSS·JS
- PDF 글 읽기: pdfjs-dist
- 글꼴: 학교안심 글꼴(OFL)만

## 실행 명령어
- `npm start`: 편집 화면을 빌드하고 서버를 켠다. 주소는 http://127.0.0.1:4850
- `npm run build`: 편집 화면만 다시 빌드한다(서버를 끄지 않아도 새로고침하면 반영). `engine/`은 빌드 없이 바로 반영되고, `server/`를 고치면 서버를 다시 켠다.
- `npm test`, `npm run typecheck`: 검사
- `HSS_ROOT=<폴더>`: 발표 저장 위치를 바꿔 시험할 때, `HSS_PORT=<번호>`: 포트를 바꿀 때
- 패키지는 `npm install --ignore-scripts`로 설치한다.

## 폴더 구조
- `engine/`: 발표 엔진. `blocks.js`(블록 목록, 편집 화면도 함께 읽음), `play.js`(장·단계 이동, 대본 보기, 발표자 창, 대본 인쇄본), `slides.css`(슬라이드), `play.css`(발표 도구), `themes/`(기본 테마 네 개, 새 발표에 복사), `fonts/`
- `server/`: `index.ts`(주소 처리), `decks.ts`(발표 폴더 만들기·읽기·저장, 테마, 사진), `history.ts`(발표 폴더 안 git 저장본, 지난 모습), `ai.ts`(Codex·Claude Code 찾기와 실행), `ask.ts`(장 단위 요청 글, 답의 형식과 검사, 넘긴 내용 기록), `start.ts`(대본 나누기, 초안), `settings.ts`(고른 AI, 발표 규칙, 사진 허용, 학생 이름 목록), `export.ts`(내보내기 점검과 발표 폴더 만들기), `themes.ts`(참고 캡처로 테마 만들기)
- 설치: `install.sh`(맥), `install.ps1`(윈도우), 안내는 `README.md`, 동료 시험 점검표는 `docs/PILOT.md`
- `editor/src/`: `deck.ts`(발표 데이터 형식과 고치는 규칙), `Home.tsx`, `Editor.tsx`, `SlideForm.tsx`, `Settings.tsx`(테마와 움직임), `ThemePicker.tsx`, `AskBox.tsx`(요청 칸), `Compare.tsx`(전·후 비교), `Preview.tsx`, `diff.ts`(낱말 비교), `Start.tsx`(시작 화면), `PlanEditor.tsx`와 `plan.ts`(장·단계 경계), `extract.ts`(자료에서 글 꺼내기), `Screens.tsx`(여러 장 화면 만들기), `AiSettings.tsx`(AI와 발표 규칙), `Export.tsx`(내보내기 점검), `Blur.tsx`(흐림 도구)
- `test/`: 데이터 규칙, 저장, AI 답 검사
- 발표 저장 위치의 `.studio/`: 설정과 `AI 기록/`(AI에 넘긴 글과 사진 이름, 답). 저장소 밖에 있다.

## 작업 규칙
- 사용자에게 보이는 글(답변, 진행 안내, 화면 문구, 커밋 메시지)은 한국어로 쓴다. 코드·명령어·경로·고유명사만 원래 표기를 둔다.
- 사용자는 비개발자다. 터미널 명령은 에이전트가 직접 실행하고, 로그인처럼 사용자 손이 필요한 일만 어느 화면에서 무엇을 누르는지까지 쉬운 말로 안내한다.
- 한 번에 한 단계만 진행한다. 한 단계를 마치면 docs/DEVELOPMENT.md의 완료 확인 방법대로 점검하고 결과를 알린다.
- 화면이 바뀌는 작업은 `.claude/launch.json` 서버로 미리보기를 열어 캡처로 확인한다. `file://` 주소는 쓰지 않는다.
- 요청한 것만 가장 짧은 코드로 만든다. 한 번만 쓸 추상화나 요청하지 않은 설정은 넣지 않는다.
- 클래스 이름은 블록·화면별 접두사를 붙여 충돌을 막는다. 화면을 교체하면 쓰이지 않게 된 CSS도 함께 지운다.
- 문서에 없는 결정이 필요하면 임의로 정하지 않고 사용자에게 묻는다.
- 결정이 바뀌면 해당 문서도 함께 고친다.
- 한글 글꼴이 필요하면 ~/Documents/hakgyoansim-font-kit 에서 원본 .otf와 fonts/OFL.txt를 복사해 쓴다. 변환·글자 추리기를 하지 않는다.
- 그림(일러스트·아이콘)이 필요하면 직접 그리지 않고 Codex CLI 이미지 생성을 쓴다. 단순 도형만 SVG·CSS로 그린다.

## 하지 말 것
- 이모지와 ★·♥ 같은 그림 기호 문자를 화면·문서·답변에 쓰지 않는다.
- 사용자가 쓴 대본 글자를 승인 없이 바꾸지 않는다.
- 사진·캡처를 사용자 허용 없이 AI CLI에 넘기지 않는다.
- 학생 실명·얼굴이 담긴 파일을 예시·테스트 자료로 저장소에 넣지 않는다.
- GitHub push, 배포, 외부 공개는 사용자 지시 없이 하지 않는다.
- 사용자의 AI 로그인 정보·API 키를 읽거나 저장하지 않는다.
