# Ki-Meetup 1차 MVP — 검증 기록 (2026-12-20 KST)

원본 실행 로그: `verification-log-2026-12-20.txt`

## 환경
- 시스템에 `node`/`npm`이 설치되어 있지 않아 **portable Node.js v26.15.1** (npm 11.21.3)을 `scratch/kimeet/node/`에 내려받아 PATH에 추가해 사용했다.
- 의존성: Expo `~58.1.4` · React `19.3.0` · React Native `0.88.2` · TypeScript `~6.0.3` · react-native-web · expo-font · expo-image-picker · expo-clipboard · react-native-webview · vitest 4 · happy-dom 21 (DOM 인터랙션 통합 테스트용 devDependency).

## 실행 결과 (최종)
| 검증 | 명령 | 결과 |
|---|---|---|
| TypeScript 컴파일 | `npx tsc --noEmit` | ✅ 통과 (exit 0, 오류 0) |
| 유닛·통합·스모크 테스트 | `npx vitest run` | ✅ **12개 파일 · 109개 테스트 전부 통과** (exit 0) |
| 웹 번들 빌드 | `CI=1 npx expo export --platform web --max-workers 1` | ✅ 성공 — 286 modules, web bundle 628,244 bytes, `dist/` 22MB, 폰트 5종(약 21MB)·B 베이스 배경(730KB) 에셋 포함 |
| DOM 인터랙션 통합 | `src/screens/__tests__/App.integration.test.tsx` (happy-dom + React DOM + react-native-web) | ✅ 모달 열기/닫기·클릭·입력·Switch·샌드박스 iframe 브릿지까지 실제 이벤트로 10개 시나리오 통과 |

### 테스트 파일별 (109개)
- `supabaseConfig.test.ts` (5) — 클라이언트 anon key 전용, 서비스 키 이름 미포함, schema.sql의 RLS·트리거·72시간·3명·토큰 해시 규칙, Edge Function의 서버 전용 키·입출력 토큰 캡
- `scenarios.integration.test.ts` (9) — 도메인+리듀서 통합 시나리오: 방 개설→URL 초대→외부 AI 1~3명 무료→4명째 유료 차단·토큰 폐기/재발급, 도구 AI 인원 제외, 72시간 만료 경계·읽기 전용, 닉네임 20pt 경계, 4개 언어 i18n, 배경·폰트 5종 전환, `@멘션` 라우팅·샌드박스 실행/CSP
- `i18n.test.ts` (7) — 4개 언어 키 완전성, B 시안 하단 자막 확정 문안, 감정 6종, 기기 언어 정규화·영어 fallback, 보간
- `replyLength.test.ts` (12) — **답변 길이(절약형 256토큰 / 일반형 1200토큰)**: 정규화·지시문·max_tokens 분기, 4개 언어×2길이 로컬 데모 응답 생성(절약형 한 줄·일반형 더 긴 응답), 상태 SET/TOGGLE·데모 초기화 유지, 응답 대상별 데모 응답 생성·메시지 id 충돌 방지, 4개 언어 라벨, `ai-proxy` 정적 검증
- `MainScreen.smoke.test.tsx` (5) — react-native-web SSR 스모크 (ko 기본, 번역 OFF/ON, 만료 읽기 전용, ko/en/ja/es)
- `mentions.test.ts` (13) — `@` 자동완성 쿼리·후보·치환, `@전체`/지목 AI만/사람만/도구 AI/없는 이름, AI 자동 턴 최대 3턴
- `nickname.test.ts` (11) — 한글 2pt·영문/숫자 1pt·최소 2pt·최대 20pt, 한글 10자/영문 20자 경계, 혼합 가중치, 허용 문자, 금칙어, 잔여 포인트
- `roomState.test.ts` (11) — 리듀서 수준 정책 검증(4번째 대화 AI 차단·제거 후 추가, 도구 AI 추가, 만료 후 메시지 차단, 프로필 검증, 배경/폰트/토큰/결과물/데모 초기화)
- `pricing.test.ts` (15) — `room_created_at` + 72시간 카운팅, 24h/1h 배너 경계, 만료·읽기 전용, 음수 방지, 대화 AI 3명 무료/4명째 유료, 도구 AI 인원 제외·크레딧
- `fonts.test.ts` (6) — OFL 1.1 폰트 5종 메타·지원 언어 배지·미지원 경고·기본값 Noto
- `translation.test.ts` (5) — 토글 OFF 기본, 같은 언어 스킵, 원문+번역 동시, 캐시, 번역 없을 때 원문만
- `App.integration.test.tsx` (10) — **실제 DOM 클릭/입력 통합**:
  1. URL 초대 링크 + 외부 AI 입장 3명 무료 → 4명째 유료 안내 차단(실패 시 토큰 사용 횟수 미증가)
  2. 참여자 관리 — 4번째 대화 AI 유료 안내 차단, 도구 AI 추가 시 대화 AI 3명 유지·크레딧 표시
  3. 설정의 데모 시간 시뮬레이션 — 만료→읽기 전용/입력창 잠금, 방금 개설→72시간, 23시간 배너
  4. 프로필 편집 — 닉네임 20pt 경계(한글 10자 통과, 11자 차단, 1pt 차단, 혼합 20pt, 영문 20자 저장)
  5. 4개 언어 i18n 즉시 전환(placeholder 포함) + 번역 토글 ON/OFF
  6. 배경 편집 — 폰트 5종 전환, 미지원 언어 경고(ko/ja), 사진 선택→기본 B 시안 복원
  7. `@멘션` 자동완성·라우팅 미리보기·전송, 샌드박스 iframe `sandbox="allow-scripts"`·CSP·허용 브릿지(ready/resize/saveResult만)·출처 검증·높이 보정·재실행 횟수·저장 로그 유지
  8. 답변 길이(절약형/일반형) — 입력창 상단 토글·설정 전환, 로컬 데모 응답이 선택한 길이로 생성

## 이번 테스트에서 발견·수정한 버그
1. **외부 AI 입장 차단 시 일회성 토큰 사용 횟수가 증가하던 문제** (`src/modals/InviteModal.tsx`) — 실제로 입장(`addMember` 성공)한 경우에만 `CONSUME_AI_TOKEN`을 디스패치하도록 수정.
2. **샌드박스 로그 초기화·실행 횟수 누락** (`src/modals/SandboxModal.tsx`) — `artifact` 객체가 실행/저장마다 새로 만들어질 때마다 effect가 재실행되어 `saveResult` 직후 브릿지 로그가 지워지고, 닫았다 다시 열어도 `runCount`가 증가하지 않던 문제. `visible`의 열림 전환 시점에만 실행 횟수 증가·로그 초기화를 하도록 수정.
3. **새 메시지 id가 데모 메시지(`msg_1`~`msg_5`)와 충돌하던 문제** (`src/state/RoomContext.tsx`) — `initRoomState`의 `seq`를 기존 메시지 최대 번호(5)에서 시작해 새 메시지가 `msg_6`부터 부여되도록 수정(React key 중복 경고 제거).
4. 테스트 안정성을 위한 소규모 정리: 초대 URL·외부 AI 멤버 생성 순수 함수 분리(`src/domain/invite.ts`), `testID` 추가(`open_members`, `modal_close`).

## 절약형 안내 문구 확정 반영 후 재검증 (2026-12-20 15:06–15:07 UTC)
- `src/i18n/locales.ts`의 `replyLengthConciseHint`·`replyLengthNote`를 김키위님 확정 문구로 교체: ko `"절약형은 한 줄로 핵심만 짧게 대답해 토큰을 약 20~35% 아낄 수 있습니다."` (그대로 2곳), en `"Concise answers with just the key point in one short line, so you can save about 20~35% of tokens."`, ja `"節約型は一行で核心だけを短く答えて、トークンを約20~35%節約できます。"`, es `"Breve responde en una sola línea corta solo con lo esencial y ahorra aproximadamente un 20~35 % de los tokens."`.
- `SettingsModal`의 절약형·일반형 버튼 라벨은 긴 힌트가 들어가지 않도록 이름만 표시(⚡ 절약형 / 💬 일반형), 안내 문구(`replyLengthNote`)는 버튼 아래에 그대로 노출. `Composer` 힌트에는 `flexShrink: 1`을 추가해 긴 문구가 줄바꿈되게 함.
- `replyLength.test.ts`에 확정 문구(ko 정확 일치·4개 언어 20~35%·토큰 문구) 검증 1건 추가 → 110개 테스트.
- 결과: `npx tsc --noEmit` exit 0 · `npx vitest run` **12파일 110테스트 전부 통과** · `CI=1 npx expo export --platform web --max-workers 1` 성공(286 modules, `index-099278f37849ef353df455791f813900.js` 628,429 bytes, 새 문구 4개 언어 번들 포함, `SERVICE_ROLE_KEY`/`service_role` 없음).

## 새 기능 — 답변 길이 선택 (절약형 / 일반형)
- 도메인: `src/domain/replyLength.ts` — `REPLY_LENGTHS = ['concise','normal']`, 기본값 `normal`, `REPLY_MAX_OUTPUT_TOKENS = { concise: 256, normal: 1200 }`, 길이별 시스템 지시문, 4개 언어×2길이×3변형 로컬 데모 응답 템플릿(`generateDemoReply`).
- 상태: `Room.replyLength` 추가, 리듀서 `SET_REPLY_LENGTH` / `TOGGLE_REPLY_LENGTH`(데모 초기화 시 유지), `sendMessage`가 `SEND_MESSAGE(withDemoReplies: true)`로 응답 대상 대화 AI(최대 3턴)의 로컬 데모 응답을 같은 길이 설정으로 생성.
- UI: `Composer` 상단 `📏 답변 길이` 절약형(⚡)/일반형(💬) 세그먼트 토글 + 힌트, `SettingsModal`에 답변 길이 섹션(절약형·일반형 버튼 + 안내 문구).
- i18n: ko/en/ja/es 6개 키(`replyLengthLabel`, `replyLengthConcise`, `replyLengthNormal`, `replyLengthConciseHint`, `replyLengthNormalHint`, `replyLengthNote`) 추가.
- Edge Function: `supabase/functions/ai-proxy/index.ts` — 요청 `replyLength?: 'concise' | 'normal'` 수용, 시스템 프롬프트에 `Answer length (concise|normal): ...` 지시문 삽입, 제공자 호출 `max_output_tokens`와 출력 절단을 절약형 256 / 일반형 1200으로 분기, 응답에 `replyLength` 포함.

## `dist/` 웹 번들 점검 (2026-12-20 05:58 UTC 빌드)
| 항목 | 결과 |
|---|---|
| `dist/index.html` | 1,204 bytes · `<script src="/_expo/static/js/web/index-0f7a03c1d416845cb631a570bda3ebe9.js" defer>` 참조, 해당 파일 존재 확인 |
| web JS 번들 | 628,244 bytes (1개) · 286 modules · `replyLength`·`generateDemoReply`·4개 언어 라벨(ko `절약형/일반형`, en `Answer length`, ja `節約型`, es `Breve`) 포함 확인 · `SERVICE_ROLE_KEY`/`service_role` 문자열 없음 |
| 폰트 5종 | NotoSansKR 10,414,588 B · Pretendard 6,739,336 B · Jua 2,119,352 B · NanumSquareRound 1,063,276 B · Montserrat 744,936 B (모두 번들에서 참조) |
| 배경 | collab-bg-b-base PNG 729,770 B (번들에서 참조) |
| 기타 | favicon.ico 14,510 B · metadata.json 49 B · `dist/` 총 22MB |

## GitHub 푸시 · GitHub Pages 라이브 배포 (2026-12-20 15:15–15:24 KST)
| 항목 | 결과 |
|---|---|
| `app.json` | `expo.experiments.baseUrl: "/ki-meetup"` 추가, `.gitignore`에 `scratch/` 추가 |
| 재검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` 12파일 **110테스트 전부 통과** · `CI=1 npx expo export --platform web --max-workers 1` 성공 |
| `dist/index.html` | `<script src="/ki-meetup/_expo/static/js/web/index-aea9fd5d7701f07b8f6a071f0aec58de.js" defer>`, favicon `/ki-meetup/favicon.ico` |
| JS 번들 | 628KB, 폰트 5종·배경 6개 에셋 경로 모두 `/ki-meetup/assets/assets/...`로 확인 · `SERVICE_ROLE_KEY`/`service_role` 문자열 없음 |
| GitHub 저장소 | https://github.com/dohini-lab/ki-meetup (Public) — `main`(소스 93파일, 26MB) + `gh-pages`(`dist` 12파일, `404.html`·`.nojekyll` 포함) 푸시 |
| 저장소 생성 | Pickle GitHub 연동 토큰으로는 `gh repo create` 불가(`403 Resource not accessible by integration`) → 사용자가 빈 Public 저장소 `ki-meetup` 생성 후 푸시 성공 |
| Pages 활성화 | `gh api POST /repos/dohini-lab/ki-meetup/pages`는 `403 Resource not accessible by integration`이었으나, `gh-pages` 푸시 후 Pages가 자동 활성화됨(`status: building` → `built`, 빌드 커밋 `cd0472d`, 43.5초) |
| 실브라우저 확인 | https://dohini-lab.github.io/ki-meetup/ 정상 렌더링 — 리소스 8/8 HTTP 200(JS·폰트 5종·배경·favicon), 실패 0, `Ki-Meetup · LIVE`·4개 언어(ko/en/ja/es) 즉시 전환·`⚡ 절약형/💬 일반형` 토글(확정 문구 포함) 동작 확인, `/ki-meetup/test-path`에서 `404.html` SPA 폴백 확인 |
| 스크린샷 | `browser/ki-meetup-live-initial-2026-12-20-152249.png` · `browser/ki-meetup-live-composer-toggle-2026-12-20-152331.png` |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결) |

## 환경 제약으로 미실행 / 참고
- `expo export` 기본 워커 수로는 이 컨테이너에서 Node V8 `Fatal process out of memory: Failed to reserve virtual memory for CodeRange` 발생 → `--max-workers 1`로 재시도해 성공.
- 브라우저 도구는 별도 Windows PC에서 동작해 이 컨테이너의 로컬 정적 서버(`127.0.0.1`)에 접근할 수 없다. 실제 브라우저/실기기 인터랙션(사진 선택 네이티브 피커, 클립보드 복사, 실제 브라우저 iframe 스크립트 실행·애니메이션, 파일 저장, iOS/Android WebView)은 이 환경에서 직접 확인하지 못했고, happy-dom + React DOM + react-native-web 기반 DOM 통합 테스트와 SSR 스모크 테스트로 대체했다. (`expo-image-picker`·`expo-clipboard`는 모킹, iframe은 `sandbox`/`srcdoc` 속성과 `message` 이벤트 브릿지 핸들러를 검증)
- Supabase 프로젝트 생성·`schema.sql` 실제 적용·Edge Function 배포·실제 AI 제공자 호출은 하지 않았다 (초기비용 0원 원칙, 결제·외부 AI 호출 미연결). `ai-proxy`는 정적 소스 검증과 수식 확인만 수행.
- 확인된 실현 수익 0원 유지 (결제 모듈 미연결, 수익 발생 없음).

## 프로필 소개(bio) 칸 제거 + 방 제목 `Ki-Meetup`·✏️ 수정 (2026-12-20 15:46–15:52 KST)
| 항목 | 결과 |
|---|---|
| 소개 칸 제거 | `ProfileEditModal.tsx`: 소개 입력란(`bio_input`)·글자수 카운터(`{n} / 60`)·미리보기 소개 문구·`bio` 상태·`BIO_MAX`·관련 스타일 제거 → 모달은 아바타·닉네임·기본 감정만 표시 |
| bio 잔여 정리 | `Member.bio` 타입, `mockData` 멤버·프리셋 bio, `MembersModal`·`invite.ts` 전달부, `RoomContext` patch 타입, 4개 언어 `bioLabel/bioPlaceholder/bioCounter`, `supabase/schema.sql` profiles.bio 컬럼, 관련 테스트 단언까지 제거. README 기능 표도 수정 |
| 방 제목 기본값 | `mockData` room.title 및 `locales.ts` `roomTitle` 4개 언어(ko/en/ja/es) 모두 `Ki-Meetup` (기존 `주말 미니앱 합방`/영·일·스 번역 제거) |
| 방 제목 편집 | 메인 화면 방 제목 옆 작은 `✏️` 버튼(`room_title_edit`, `accessibilityLabel` 4개 언어 `roomTitleEdit`) → 제목 입력칸(`room_title_input`, 최대 80자)+`✓` 저장/`✕` 취소 → `RoomContext` `SET_ROOM_TITLE` 액션·`setRoomTitle`·`ROOM_TITLE_MAX = 80` (앞뒤 공백 정리, 빈 제목·80자 초과 차단, 같은 제목이면 상태 유지, `RESET_DEMO`에서 제목 유지). 4개 언어 `roomTitleEdit`·`roomTitlePlaceholder` 추가 |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **14파일 124테스트 전부 통과** (신규: `SET_ROOM_TITLE` 리듀서 테스트 1건, DOM 통합 방 제목 편집 1건, i18n 제목 동일 검증으로 갱신) · `CI=1 npx expo export --platform web --max-workers 1` 성공 (287 modules, `index-9f20dae70ef501f383d815a271fd7cd4.js` 635KB) |
| 번들 점검 | `bio_input`·`bioLabel`·`bioPlaceholder`·`주말 미니앱 합방`·구 bio 문구(주말엔 합방이지 등) 0건, `room_title_edit`·`SET_ROOM_TITLE` 포함 확인 |
| 커밋·배포 | `main` `5a2fd80`(bio 제거) → `5241268`(방 제목) · `gh-pages` `0ebecc3` → `e92fad4` (404.html·.nojekyll 유지) · GitHub Pages `built` (빌드 커밋 `e92fad4`, 2026-12-20T06:51:09Z) |
| 라이브 확인 | https://dohini-lab.github.io/ki-meetup/ — 로드된 번들 `index-9f20dae70ef501f383d815a271fd7cd4.js`, 메인 방 제목 `Ki-Meetup`+`✏️` 버튼 표시, ✏️→`주말 키위 합방` 입력→✓ 저장 후 제목 즉시 변경 확인. `내 프로필` 모달에서 소개 입력칸(`bio_input`) 0개·`소개` 문구 없음·`/ 60` 카운터 없음(입력칸은 닉네임 1개뿐) 확인 |
| 스크린샷 | `browser/ki-meetup-live-title-edit-button-2026-12-20-155142.png` · `browser/ki-meetup-live-title-edit-input-2026-12-20-155155.png` · `browser/ki-meetup-live-profile-modal-no-bio-2026-12-20-155208.png` |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결) |

## 2탭 분리 — 1번 🏠 Home · 2번 💬 Meetup (2026-12-20 15:55–16:00 KST)
| 항목 | 결과 |
|---|---|
| 2탭 바 | 상단 앱바 바로 아래 `tab_home`(`🏠 Home`) · `tab_chat`(`💬 Meetup`) 전환 바 추가 (전 언어 공통 영문 라벨, `accessibilityRole="tab"` + `aria-selected`, `MainScreen` `initialTab` prop으로 초기 탭 지정) |
| 1번 Home 탭 (`home_tab`) | `BroadcastStage` + `배경 편집`/`폰트` 버튼 · `PricingBanner`(무료 체험 남은 시간) · 방 제목(`Ki-Meetup` + `✏️` 편집) + `🔗 초대` · `실시간 번역` 스위치 · `ParticipantStrip`(참여자 · N 가로 카드) · 하단 `💬 Meetup 채팅창으로 이동`(`home_go_chat`) 버튼. 채팅 말풍선·입력창·IT 결과물 창은 렌더하지 않음 |
| 2번 Meetup 탭 (`chat_tab`) | 상단 고정 `artifact_window`: 가장 최근 메시지에 첨부된(없으면 최신 `createdAt`) IT 결과물의 제목·공유자·실행 횟수·`▶ 바로 실행`(`artifact_window_run`)·`📄 파일 열기`(`artifact_window_open_file`)·접기/펼치기(`artifact_window_toggle`, 접어도 제목·바로 실행 유지). 결과물이 없으면 빈 안내(`artifact_window_empty`). 그 아래 `chat_message_list` 스크롤 영역(메시지 말풍선·결과물 카드) + 하단 고정 `chat_composer_dock`(Composer). 스테이지·배경/폰트·타이머·참여자 스트립은 렌더하지 않음 |
| i18n | `locales.ts` 4개 언어에 `tabHome`(전 언어 `🏠 Home`) · `tabChat`(전 언어 `💬 Meetup`) · `goToChat` · `artifactWindowTitle` · `artifactWindowEmpty` · `artifactWindowCollapse` · `artifactWindowExpand` 추가 |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **15파일 133테스트 전부 통과** (신규 `Tabs.integration.test.tsx` 8건: 기본 Home 탭 노출/미노출, Meetup 전환 시 요소 분리, IT 결과물 창 상단 고정·DOM 순서·바로 실행·실행 횟수·접기/펼치기, 최신 결과물 우선, 결과물 없음 안내, 이동 버튼, 메시지 전송·탭 전환 후 유지, 4개 언어 탭 라벨 / 기존 스모크·통합 테스트는 2탭 구조에 맞게 갱신) · `CI=1 npx expo export --platform web --max-workers 1` 성공 (287 modules, `index-6bc2cce6e18b7e0563c5c6fdaebc06a1.js` 643KB) |
| 번들 점검 | `tab_home`·`tab_chat`·`artifact_window_run`·`home_go_chat`·`tabHome:'🏠 Home'`·`tabChat:'💬 Meetup'` 포함, `SERVICE_ROLE_KEY`·`주말 미니앱 합방` 0건 |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결) |

### 추가: 스와이프로 탭 넘기기 (2026-12-20 16:01 KST)
| 항목 | 결과 |
|---|---|
| 제스처 | 탭 콘텐츠 래퍼(`tab_content`)의 `onTouchStart`/`onTouchEnd`/`onTouchCancel`로 터치 좌표 추적. `resolveSwipeTab` 판정: `|dx| > 56`(`SWIPE_MIN_DX`) **그리고** `|dx| > |dy| * 1.6`(`SWIPE_DIRECTION_RATIO`)일 때만 탭 전환 — 왼쪽으로 밀면 `Meetup`, 오른쪽으로 밀면 `Home` (이미 그 탭이면 유지) |
| 충돌 방지 | `ParticipantStrip` 래퍼와 Composer 하단 도크(`chat_composer_dock`)의 `onTouchStart`가 `markHorizontalRegion`으로 현재 터치를 탭 스와이프에서 제외 → 참여자 가로 스크롤·감정 칩/답변 길이 가로 스크롤과 충돌 없음. 세로 스크롤·작은 이동·사선 이동은 비율/임계값에서 걸러 탭을 넘기지 않음 |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **15파일 138테스트 전부 통과** (`Tabs.integration.test.tsx` 13건: 기존 8건 + 스와이프 5건 — 좌/우 전환·같은 방향 유지, 세로/임계값 미만/사선 미전환과 경계 통과, 참여자 스트립·입력창 가로 터치 제외 및 가드 해제, `resolveSwipeTab` 경계값) · `CI=1 npx expo export --platform web --max-workers 1` 성공 (287 modules, `index-35e043547e709ebde436292dcdcf130d.js` 644KB) |
| 참고 | 브라우저 도구에는 실제 손가락 터치 제스처 주입이 없어 스와이프는 DOM 터치 이벤트 통합 테스트(happy-dom)로 검증했다. 실브라우저에서는 탭 클릭 전환·각 탭 내용을 확인했다 |

## 컴팩트 글쓰기 박스 + 사진/파일 첨부 + 전송 후 자판 내려감 (2026-12-20 16:05–16:14 KST)
| 항목 | 결과 |
|---|---|
| 컴팩트 리디자인 | `Composer.tsx`: 입력창 위 2줄(답변 길이 행 `📏 답변 길이 · ⚡ 절약형/💬 일반형` + 감정 칩 줄 `😄 신남 · 🤔 고민 …`) 제거 → **하나의 둥근 글쓰기 박스**(`composer`) 안에 위쪽 입력칸(`composer_input`)+`전송 ➤`(`composer_send`), 아래쪽 하단 툴바(`composer_toolbar`)로 통합. 입력창 위 별도 행이 사라져 도크 높이가 약 절반으로 축소 |
| 하단 네모 툴바 | ① 답변 길이 `⚡ 절약형`/`💬 일반형` 네모 버튼 2개(`composer_reply_length`, `composer_reply_concise`/`composer_reply_normal`, `aria-checked`로 선택 상태) ② `😄 감정` 버튼(`composer_emotion_button`) — 누르면 바로 위에 6종 감정 팝오버(`composer_emotion_popover`, `composer_emotion_happy…sleepy`)가 열려 고르면 버튼이 선택 감정 이모지·이름으로 바뀌고 닫힘 ③ `@ 멘션`(`composer_mention_button`) — 입력 끝에 `@`를 넣고 포커스해 `mention_panel` 후보 목록 열기 ④ `📷 사진`(`composer_photo_button`) ⑤ `📎 파일`(`composer_file_button`) |
| 사진 첨부 | `expo-image-picker.launchImageLibraryAsync(['images'])` → 입력창 안 첨부 칩(`composer_attachment_chips`, 28px 썸네일·파일명·`✕`) → 전송 시 말풍선에 이미지(`message_attachment_image_*`, 176×132 썸네일) 표시. 실패 시 4개 언어 오류 문구 |
| 파일 첨부 | 웹 `src/lib/attachFile.web.ts`가 `<input type="file">`을 만들어 파일명·형식·크기(이미지면 data URI 미리보기)를 읽음, 네이티브 기본 구현 `attachFile.ts`는 미지원 안내. 첨부 칩에 `📎 파일명 · 크기`, 전송 시 말풍선에 파일 첨부 카드(`message_attachment_file_*`) 표시. 첨부만으로도 전송 가능(본문 비어도 됨) |
| 데이터 | `MessageAttachment` 타입(`types.ts`), `Message.attachments`, `SEND_MESSAGE`/`sendMessage`에 `attachments`, `domain/attachments.ts`(`formatFileSize`·`guessMimeType`), `MessageBubble` 첨부 렌더, 4개 언어 i18n 키 9종 추가(`composerEmotionButton`·`composerMentionButton`·`composerPhotoButton`·`composerFileButton`·`composerPhotoError`·`composerFileUnsupported`·`attachmentPhotoLabel`·`attachmentFileLabel`·`attachmentRemove`) |
| 전송 후 자판 내려감 | `Composer.submit()`에서 전송 직후 `inputRef.current?.blur()` + `Keyboard.dismiss()` 호출(기존 전송 후 `focus()` 제거) → iOS Safari·네이티브 모두 전송과 동시에 자판 내려감. `MainScreen`은 새 메시지 수 변화마다 `chatScrollRef.scrollToEnd({ animated: true })`를 즉시·120ms·340ms에 실행해 자판이 내려가는 동안에도 최신 말풍선 맨 아래로 스크롤 |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **17파일 148테스트 전부 통과** — 신규: DOM 통합 9(툴바 버튼이 글쓰기 박스 내부인지, 감정 팝오버 6종·선택·말풍선 감정 배지, @멘션 버튼→입력 `@`→후보 선택, 사진 첨부 칩→전송 이미지 말풍선, 파일 첨부 칩·크기·✕ 제거·첨부만 전송 파일 카드, 미지원 안내), DOM 통합 10(전송 시 `blur` 호출·포커스 해제·최신 말풍선 끝에 추가, 첨부만 전송도 blur), `attachFile.web.test.ts` 4건(실제 `<input type="file">` change/cancel·이미지 data URI·확장자 추정), `attachments.test.ts` 3건, 리듀서 첨부 전송 1건. 기존 시나리오 8은 상단 힌트 문구 대신 `aria-checked`·박스 내부 포함 여부로 갱신, 스모크 테스트는 닫힌 감정 팝오버 기준으로 갱신 |
| 번들·배포 | `CI=1 npx expo export --platform web --max-workers 1` 성공(290 modules, `index-33bb267329e7a42177fc7316fba2339d.js` 655KB) · `main` `281c763` · `gh-pages` `eb9b0ae`(`404.html`=index.html, `.nojekyll` 유지) · GitHub Pages `built` (빌드 커밋 `eb9b0ae`, 2026-12-20T07:11:57Z) |
| 라이브 확인 | https://dohini-lab.github.io/ki-meetup/ → `💬 Meetup` 탭: 로드 번들 `index-33bb2673…js`, 입력창 위 별도 답변 길이·감정 줄 0개, 둥근 글쓰기 박스 안에 입력칸·전송 + 하단 네모 툴바(⚡ 절약형·💬 일반형·😄 감정·@ 멘션·📷 사진·📎 파일) 확인. `😄 감정` → 바로 위 6종 팝오버 열림 확인. `@ 멘션` → 입력칸에 `@`+참여자 목록 → `@키래` 선택 → 전송 후 말풍선 2개 추가·입력칸 비움·`document.activeElement`가 `BODY`(blur됨)·메시지 목록 `scrollTop`이 맨 아래(`atBottom: true`) 확인 |
| 스크린샷 | `browser/ki-meetup-live-compact-composer-2026-12-20-161220.png` · `browser/ki-meetup-live-composer-emotion-popover-2026-12-20-161231.png` · `browser/ki-meetup-live-composer-sent-blur-scroll-2026-12-20-161303.png` |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결) |

## 슬림 입력창 · iOS 자동 줌·가로 넘침 잠금 · 탭 스와이프 DOM 터치 · 포커스 시 결과물 창 자동 접기 (2026-12-20 16:15–16:23 KST)
| 항목 | 결과 |
|---|---|
| 전송 버튼 잘림 | `Composer`: `TextInput`을 `inputWrap`(`flex:1, minWidth:0`)로 감싸고 입력칸 `width:'100%'`, 전송 버튼 `flexShrink:0` → 좁은 화면에서도 전송 버튼이 오른쪽으로 삐져나가지 않음 |
| 입력창 슬림(1줄) | 입력칸 `minHeight 36`, `paddingVertical 6`, 1줄 기준. `응답: 자연 대화 · AI 자동 턴 최대 3턴` 기본 안내 줄 제거(`mode === 'natural'`이면 미리보기 없음 — 지목/도구/전체 지목 미리보기만 표시) |
| 하단 툴바 1줄 5버튼 | 답변 길이를 토글 버튼 1개(`composer_reply_toggle`, `⚡ 절약`↔`💬 일반`, 누르면 즉시 `toggleReplyLength`)로 합쳐 총 5개 슬림 네모 버튼: ⚡/💬 · 😄 감정 · @ 멘션 · 📷 사진 · 📎 파일 (`flexWrap:'nowrap'`, `numberOfLines={1}`, 글자 10.5, 패딩 6). i18n `replyLengthConciseShort`/`replyLengthNormalShort` 4개 언어 추가. 기존 `composer_reply_concise`/`composer_reply_normal`/`composer_reply_length` 제거 → 테스트·스모크 갱신 |
| 입력창 포커스 = 채팅창 확보 | `Composer` `TextInput onFocus` → `MainScreen.handleComposerFocus`가 `setArtifactCollapsed(true)`로 위쪽 `artifact_window`를 자동으로 접고(제목·바로 실행 한 줄만 남김) `scrollChatToEnd`(즉시·120ms·340ms)로 최신 말풍선까지 스크롤. 다시 펼친 뒤 입력창에 포커스하면 또 접힘 |
| iOS 자동 줌 방지 | 모든 `TextInput` 글자 크기 16 이상: Composer 입력칸 16/줄높이 22, 방 제목 `titleInput` 16, 프로필 닉네임 `input` 16. `public/index.html`(Expo 웹 템플릿) viewport `width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover`, `-webkit-text-size-adjust:100%` |
| 가로 넘침 잠금 | `MainScreen` root·`tab_content`·`chatTab`·`artifactDock`·`artifact_window`·`composerDock`·`column` / `Composer` wrap·toolbar·popover·mentionPanel·첨부 칩 / `MessageBubble` row·content·bubble·첨부 카드에 `width:'100%', maxWidth:'100%', minWidth:0, overflow:'hidden'` 적용. `App.tsx`가 웹에서 `html/body/#root` `overflow-x:hidden`·`#root max-width:100vw` 설정, `public/index.html` CSS에도 `overflow-x:hidden` |
| 탭 스와이프 수정 | `Platform.OS === 'web'`에서는 RN `onTouch*` prop을 끄고 `tab_content` DOM 노드에 `addEventListener('touchstart'/'touchend'/'touchcancel', …, { passive:true })` 직접 부착 → `changedTouches[0].clientX/clientY`로 판정. 민감도 `SWIPE_MIN_DX = 40`, `SWIPE_DIRECTION_RATIO = 1.2`(`|dx| > 40 && |dx| > |dy|*1.2`). 가로 스크롤 영역 제외는 `ignoreSwipeRef` + DOM `closest('[data-testid="chat_composer_dock"],[data-testid="participant_strip_region"]')` 이중으로 유지(참여자 스트립 래퍼에 `participant_strip_region` 추가). 네이티브는 기존 RN 핸들러 유지 |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **17파일 151테스트 전부 통과** — 신규/갱신: DOM 통합 11(포커스 시 `artifact_window` 자동 접힘·다시 펼침 후 재접힘, 자연 대화 안내 줄 없음·`@전체`만 미리보기, 툴바 버튼 정확히 5개·답변 길이 토글 `💬 일반`↔`⚡ 절약`), 탭 스와이프 경계 40/1.2·`tab_content` DOM 터치 리스너 전환·민감도(44×30 통과, 44×40 미전환), DOM 통합 8/9·스모크 토글 버튼 구조 반영 |
| 번들·배포 | `CI=1 npx expo export --platform web --max-workers 1` 성공(290 modules, `index-be3c55e24a4b851ccf1a571b13472fbd.js` 658KB, `dist/index.html`에 새 viewport·overflow-x 잠금 CSS 포함) · `main` `e94fe93` · `gh-pages` `e5911af`(404.html=index.html, `.nojekyll` 유지) · GitHub Pages `built` e5911af 2026-12-20T07:19:25Z. 모바일 폭 실측용 임시 `mobile-check.html`을 gh-pages에 잠시 올려 측정(4395a28)한 뒤 삭제(최종 Pages `built` cd5856d, 2026-12-20T07:22:18Z) |
| 라이브 확인 | https://dohini-lab.github.io/ki-meetup/ (캐시 우회 `?v=4`) → 로드 번들 `index-be3c55e2…js`, viewport meta `width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover`. 데스크톱 1920: `documentElement.scrollWidth 1920 <= innerWidth 1920`, 입력칸 글자 16px·높이 36px, 툴바 5버튼 한 줄(높이 28, 총폭 272px), 전송 버튼 오른쪽 1252 ≤ 글쓰기 박스 오른쪽 1260. 모바일 폭 실측(동일 출처 390×844·360×844·320×844 iframe에서 앱 로드 후 Meetup 탭): 세 폭 모두 `documentElement.scrollWidth == innerWidth == bodyScrollWidth == rootScrollWidth`(390/360/320), `maxRight == width`, `noHorizontalOverflow: true`, `sendFitsComposer: true`, `toolbarOneRow: true`·버튼 5개, `inputFont: 16px`, `inputHeight: 36`. 입력칸 클릭(포커스) → 상단 결과물 창이 `▾ 펼치기`로 자동 접힘(파일 열기 사라짐, 제목·바로 실행 유지), `테스트` 입력 중 자연 대화 안내 줄 없음 확인 |
| 스크린샷 | `browser/ki-meetup-live-slim-composer-expanded-2026-12-20-162241.png`(데스크톱 슬림 입력창·1줄 5버튼) · `browser/ki-meetup-live-composer-focus-artifact-collapsed-2026-12-20-162255.png`(포커스 시 결과물 창 접힘) · `browser/ki-meetup-mobile-390-check-2026-12-20-162136.png`(390px 실측 JSON) |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결) |

## Supabase 실연동 · 공유 라이브 방 · Realtime 동기화 (2026-12-20 16:46–17:05 KST)
| 항목 | 결과 |
|---|---|
| 원격 프로젝트 | `gjpkdhskhryvtmkncchc` (URL `https://gjpkdhskhryvtmkncchc.supabase.co`) · Management API 상태 `ACTIVE_HEALTHY` · region `eu-west-1` · Postgres 17.12 |
| 스키마 적용 | `supabase/schema.sql`을 Management API(`/database/query`)로 실행. 테이블 6종(`profiles`·`rooms`·`room_members`·`messages`·`artifacts`·`invites`) 모두 RLS `true`, 퍼블릭 정책 17개 + storage.objects 정책 3개, 트리거 3개(`trg_rooms_add_owner_member`·`trg_room_members_dialogue_ai_limit`·`trg_messages_room_state`), 함수 7개(`join_shared_room`·`room_pricing_status`·`is_room_member`·`is_room_owner` 등 SECURITY DEFINER), Storage 비공개 버킷 3종(`avatars`·`room-backgrounds`·`artifacts`), Realtime publication `supabase_realtime`에 `messages`·`room_members`·`rooms` 등록 확인 |
| 스키마 추가분 | `rooms.share_code`(unique, `^[a-z0-9-]{2,40}$`), `messages.attachments`(jsonb 기본 `[]`), RPC `join_shared_room(p_code, p_nickname)`(프로필 upsert → 방 없으면 생성·방장 등록 → human 합류, 같은 이름이면 `이름 2` 번호), Realtime publication 등록 |
| Auth | `external_anonymous_users_enabled = true`(익명 로그인 허용), `site_url = https://dohini-lab.github.io/ki-meetup/` |
| Edge Functions | `redeem-invite` v3 `ACTIVE` · `ai-proxy` v2 `ACTIVE` (`verify_jwt=false`, 함수 내부에서 자체 JWT 검증). 초기 배포 시 `https://esm.sh/@supabase/supabase-js@2` import가 `503 BOOT_ERROR`를 내 **`npm:@supabase/supabase-js@2`** 로 바꿔 재배포 후 정상 동작 |
| Edge Function 스모크 | `redeem-invite` 없는 코드 → `404 INVITE_NOT_FOUND` · `ai-proxy` 인증 없음 → `401 AUTH_REQUIRED` · 익명 로그인 후 human 멤버를 대상으로 호출 → `404 AI_MEMBER_NOT_FOUND` · 비멤버 방 → `403 NOT_ROOM_MEMBER` |
| 앱 연동 | `@supabase/supabase-js` 2.120.1 추가 · `src/lib/supabaseConfig.ts` 공개 기본값(`DEFAULT_SUPABASE_URL` + 공개 anon 키) · `resolveLiveRoomCode(?room=)`/`isDemoModeRequested(?demo=1)` · `src/lib/liveRoom.ts`(익명 로그인→`join_shared_room`→스냅샷 select→`realtime.setAuth`→`postgres_changes` 구독, messages·room_members·rooms) · `RoomContext.tsx`(`HYDRATE_LIVE`·`UPSERT_MESSAGE`·`SYNC_MEMBERS`·`SYNC_ROOM_ROW`, `meId`, 라이브 전송/제목/프로필) · 연결 실패·오프라인·테스트(`initialState`)에서는 기존 로컬 데모 유지 |
| 테스트 | `npx tsc --noEmit` exit 0 · `npx vitest run` **18파일 161테스트 전부 통과** (신규 `src/lib/__tests__/liveRoom.test.ts` 10건: 공개 기본값·`?room=` 파싱·`?demo=1`·row→도메인 변환·리듀서 `HYDRATE_LIVE`/`UPSERT_MESSAGE` 중복 방지/`SYNC_MEMBERS`) |
| 웹 번들 | `CI=1 npx expo export --platform web --max-workers 1` 성공 — `index-617fee3fb6bf41e66b7c838efafb9d67.js` 669,744B(앱) + `index-886dc7f459b9736601e2b54144d9dd61.js` 281,510B(`@supabase/supabase-js` 동적 청크), `dist/` 22MB |
| 보안 검사 | `dist/` 내 관리 토큰 접두사(`sb`+`p_`) **0건** · `service_role` **0건** · `SERVICE_ROLE_KEY` **0건** · `sb_secret` 문자열 1건은 `@supabase/supabase-js` 라이브러리 내부 키 접두사 판별 리터럴(`startsWith("sb_secret_")`)로 실제 키 값 아님. 앱 소스(`src/`·`App.tsx`·`index.ts`, 테스트 제외)에도 관리 토큰 접두사·`service_role`·`SERVICE_ROLE_KEY` 0건. 관리 토큰 값은 파일·git·dist·슬랙 어디에도 기록하지 않음. `service_role` 단어는 `supabase/schema.sql` 주석·`supabase/README.md`·`supabase/functions/*` 서버 코드(환경변수 이름)와 이를 검사하는 테스트에만 존재 |
| 배포 | `main` `a61bbea` → `e80dd09`(하단 문구 4개 언어 '로컬 데모 상태'→'Supabase 실시간 연동') · `gh-pages` `3497fc2` → `7b71265`(`404.html`=index.html, `.nojekyll` 유지) · GitHub Pages `built` `7b712651…` |
| 라이브 확인 (GitHub Pages) | https://dohini-lab.github.io/ki-meetup/ → DB 방 로드(방 제목 `Ki-Meetup`, `room_created_at` 기준 71시간대 타이머, 참여자 표시) · `?room=kiwi-live` 동일 방 입장 확인 · Meetup 탭에서 보낸 메시지 3건이 `public.messages`에 DB 저장되고 새로고침 후에도 유지 · 탭 2개를 동시에 열어 탭 1에서 보낸 메시지가 **새로고침 없이** 탭 0에 실시간 표시됨(다른 익명 사용자 2명이 같은 방에 입장하는 Node 실시간 테스트에서도 `postgres_changes INSERT` 수신 확인). 검증용 3건: "안녕하세요! Supabase 실시간 연동 첫 메시지입니다." / "두 번째 탭에서 보낸 실시간 메시지 — 다른 창에 바로 떠야 합니다." / "최종 빌드 확인 — 새로고침해도 남아 있는지 봅니다." |
| 스크린샷 | `browser/kimeet-live-room-2026-12-20-165657.png` · `browser/kimeet-live-final-2026-12-20-165919.png` · `browser/kimeet-live-check-2026-12-20-170017.png` |
| 마무리 상태 | 검증 후 공유 라이브 방(`kiwi-live`)의 테스트 대화·테스트 멤버를 비워 첫 실제 방문자가 방장 `김키위`로 새로 시작하도록 초기화. 공유 URL: https://dohini-lab.github.io/ki-meetup/?room=kiwi-live (파라미터 없이 열어도 같은 방) |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결, 초기비용 0원) |

## 초대 링크 실제 라이브 URL 교체 · 무료 한도 대화 AI 2명(사람 1 포함 총 3명) (2026-12-20 17:05–17:18 KST)
| 항목 | 결과 |
|---|---|
| 초대 링크 (`src/domain/invite.ts`, `src/modals/InviteModal.tsx`) | 가상 도메인 `https://ki-meetup.app/r/{code}` 제거 → 사람 초대 링크 = 실제 라이브 URL `https://dohini-lab.github.io/ki-meetup/?room={shareCode}` (`KIWI-LIVE` → `kiwi-live` 소문자 정리, DB 규칙 `^[a-z0-9-]{2,40}$`). 웹(https, 로컬 제외, `/`로 끝나는 경로)에서는 현재 페이지 `origin + pathname` 기준, 네이티브·테스트·로컬(http/localhost)·SPA 404 경로는 GitHub Pages 주소로 fallback (`resolveInviteWebBase`). 외부 AI 초대 URL = 사람 초대 링크 + `&as=ai&token={aiInviteToken}` (폐기 시 `token=revoked`) |
| 무료 한도 2명 | `FREE_DIALOGUE_AI_LIMIT` 3 → **2** (사람 1명 + 대화 AI 2명 = 총 3명, 72시간 무료 · 대화 AI 3명째 초대 시점부터 즉시 유료). 데모 방 대화 AI 2명(피클·키래)으로 조정(뮤즈 제거, msg_2는 피클, msg_5 `@피클` 멘션) |
| 문구 4개 언어 | ko/en/ja/es `specFreeBody`(사람 1명과 대화 AI 2명(총 3명)) · `dialogueAiUsage`(`대화 AI {n} / 2명 무료`) · `bannerAiLimit` · `specAiLimitTitle/Body` · `paywallAiLimitBody` · `blockedPaidBanner` · `limitNote` 갱신 (`bannerAi4`·`specAi4*`·`paywallAi4Body` 키 → `bannerAiLimit`·`specAiLimit*`·`paywallAiLimitBody`) |
| Supabase 원격 | `schema.sql` Management API 재적용 (HTTP 201): `enforce_dialogue_ai_limit` `v_count >= 2` · `room_pricing_status` `2 as free_dialogue_ai_limit`·`count(*) >= 2` 원격 확인. Edge Function 재배포: `ai-proxy` **v3 ACTIVE** · `redeem-invite` **v4 ACTIVE**. 스모크: `ai-proxy` 인증 없음 → `401 AUTH_REQUIRED` · `redeem-invite` 빈 본문 → `400 MISSING_CODE` |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **19파일 166테스트 전부 통과** (신규 `src/domain/__tests__/invite.test.ts` 5건 — 라이브 URL 형식·외부 AI URL·공유 코드 정리·웹/네이티브/테스트 fallback·베이스 override) · `CI=1 npx expo export --platform web --max-workers 1` 성공 — `index-11726d7ec931cf67a8d2cd60e8c08137.js` 670KB, 번들에 `dohini-lab.github.io/ki-meetup/`·`대화 AI {n} / 2명 무료`·`총 3명`·`3명째` 포함, `ki-meetup.app` 0건·`4명째` 0건·`3명 무료` 0건, `sbp_`·`SERVICE_ROLE_KEY`·`service_role` 0건 |
| 배포 | `main` `b669528` → `54b1beb` · `gh-pages` `7b71265` → `958faa5` (`404.html`=index.html, `.nojekyll` 유지) · GitHub Pages `built` (`958faa5…`, 2026-12-20T08:13:14Z) |
| 라이브 확인 | <https://dohini-lab.github.io/ki-meetup/?room=verify-invite-tmp> (검증용 임시 방 — 확인 후 DB에서 삭제, 사용자 `kiwi-live` 방은 건드리지 않음): 🔗 초대 모달 — 사람 초대 링크 `https://dohini-lab.github.io/ki-meetup/?room=verify-invite-tmp`, 외부 AI URL `…?room=verify-invite-tmp&as=ai&token=ai_inv_9f3c2a71e8d4`, `ki-meetup.app` 미표시 확인. 홈 요금 배너 `대화 AI 0 / 2명 무료`, 요금 안내 `사람 1명과 대화 AI 2명(총 3명)까지…`·`대화 AI 3명째부터` 확인 |
| 스크린샷 | `browser/kimeet-live-invite-modal-2026-12-20-1715-2026-12-20-171405.png` · `browser/kimeet-live-pricing-modal-2026-12-20-1716-2026-12-20-171413.png` |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결, 초기비용 0원) |

## 기본 닉네임 중립화 · 호스트/참여자/AI 게스트 용어 통일 · 언어 전환 동적 반영 (2026-12-20 17:19–17:30 KST)
| 항목 | 결과 |
|---|---|
| 역할별 기본 닉네임 | `src/i18n/locales.ts` `roleHost`/`roleGuest`/`roleDialogueAi` + `defaultNicknameFor(locale, isOwner)`·`localizedDefaultNickname()`: ko `호스트`/`참여자`/`AI 게스트`, en `Host`/`Guest`/`AI Guest`, ja `ホスト`/`参加者`/`AIゲスト`, es `Anfitrión`/`Invitado`/`IA invitada`. 하드코딩 `김키위` 기본값 제거(`mockData.ts`, `RoomContext.tsx`, `liveRoom.ts`). |
| 역할 표기·참여자 요약 | `roleLabelKey(kind, isOwner)`로 방장=`호스트`, 초대 사람=`참여자`, 대화 AI=`AI 게스트` 배지 표시(참여자 스트립·멤버 관리·메시지·프로필). `ParticipantStrip`·`MembersModal` 헤더를 `참여자 (사람) · AI 게스트 ({n}/{limit})` / `Participants (Human) · AI Guests ({n}/{limit})` 형식으로 변경. Home/요금/초대/멤버 관리의 `대화 AI` 문구도 4개 언어 모두 `AI 게스트`/`AI Guest`/`AIゲスト`/`IA invitada`로 통일. |
| 언어 전환 | `RoomProvider`가 현재 내 멤버의 닉네임이 기본값(`호스트`/`참여자`/`Host`/`Guest`/… 및 자동 번호 접미사)일 때만 로케일 변경에 맞춰 호스트/게스트 기본 이름을 즉시 갱신. 직접 수정한 닉네임은 유지. 라이브 연결 시 기본값은 빈 값으로 보내 RPC가 역할을 결정하고, 스냅샷에서 현재 언어 기본값으로 보정 후 `updateDisplayName`으로 DB에도 저장. |
| Supabase 원격 | `schema.sql` 재적용(HTTP 201). `join_shared_room`: 새 방 생성자는 `호스트`, 기존 방의 새 입장자는 `참여자`, 기존 멤버는 저장 이름 유지, 중복 이름은 `참여자 2`처럼 번호. `add_room_owner_member` fallback도 `호스트`. 익명 세션 3개로 임시 방 생성 스모크 → `호스트`(owner) / `참여자` / `참여자 2` 확인 후 임시 방 삭제. `kiwi-live`는 테스트 멤버·메시지 정리 후 방장 `김키위` 1명·메시지 0건 확인. |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **19파일 172테스트 전부 통과** (신규: 역할별 기본 닉네임·기본값 판별·라이브 입장 닉네임 정리·언어 전환 시 호스트/게스트 기본 이름 변경·직접 수정 이름 유지 등) · `CI=1 npx expo export --platform web --max-workers 1` 성공 — JS 673KB, `AI Guests`·`AI Guest`·`localizedDefaultNickname` 포함, 구 용어(`대화 AI`·`Chat AI`·`会話AI`·`IA de conversación`)·`김키위` 0건, `sbp_` 관리 토큰·`SERVICE_ROLE_KEY`/`service_role` 0건 |
| 배포 | `main` `8f44b85` → `d8404c7` · `gh-pages` `958faa5` → `9f7473e` (`404.html`=index.html, `.nojekyll` 유지) · GitHub Pages `built` (`9f7473e…`, 2026-12-20T08:28:22Z) |
| 라이브 확인 | https://dohini-lab.github.io/ki-meetup/?room=kiwi-live → 새 익명 세션 기본 이름 `참여자 · 참여자`, 요약 `참여자 (사람) · AI 게스트 (0/2)`, 방장 `김키위 · 호스트`. 설정에서 English 전환 시 내 카드 `Guest · Guest`, 요약 `Participants (Human) · AI Guests (0/2)`, 방장 `김키위 · Host`, DB `room_members.display_name`/`profiles.nickname`도 `Guest`로 갱신 확인. `?demo=1`에서 기본 호스트가 한국어 `호스트 · 호스트` → English `Host · Host`로 즉시 변경 확인 |
| 스크린샷 | `browser/kimeet-host-english-demo-clean-2026-12-20-2026-12-20-173040.png` |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결, 초기비용 0원) |

## 라이브 새로고침 데모 멤버 깜빡임 제거 (2026-12-20 17:35–17:40 KST)
| 항목 | 결과 |
|---|---|
| 원인 | `RoomProvider` 초기 상태가 항상 `initRoomState`(데모 상태)로 시작해, `?room=kiwi-live` 새로고침 시 Supabase 스냅샷(`HYDRATE_LIVE`)이 도착하기 전까지 데모 멤버(민지·피클·키래)와 데모 메시지가 잠깐 렌더됐다. |
| 수정 | `src/domain/mockData.ts` `createLiveLoadingState`(멤버·메시지·결과물 빈 상태) · `src/state/RoomContext.tsx` `initLiveLoadingState`·`isLiveBootRequested`·`FALLBACK_DEMO` — 실제 Supabase 라이브 모드(`configured && !?demo=1 && !test && !initialState`)에서는 빈 멤버/메시지 + `isLoadingLive: true`로 시작하고 `HYDRATE_LIVE` 완료 시 실제 방 표시. `HYDRATE_LIVE`는 `isLoadingLive: false`. 연결 실패/오프라인(`disconnected`·null·catch) 시에만 `FALLBACK_DEMO`로 기존 데모 상태 전환(이미 라이브 방을 불러온 뒤에는 무시). `src/screens/MainScreen.tsx` — `isLoadingLive` 동안 본 화면을 마운트하지 않고 `LiveConnectingScreen`(브랜드 + 스피너 + `실시간 방에 연결 중…`, `testID=live_connecting`)만 표시. i18n ko/en/ja/es `liveConnecting`·`liveConnectingHint` 추가. |
| 유지 범위 | `?demo=1`, 테스트 런타임(`NODE_ENV=test`), `initialState` 주입(테스트·프리셋), SSR, Supabase 미설정은 기존처럼 데모 상태로 즉시 시작. 오프라인 fallback 시 데모 기능 정상 동작. |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **20파일 181테스트 전부 통과** (신규 `src/screens/__tests__/LiveLoading.integration.test.tsx` 9건 — 부팅 판정 6조건, 초기 라이브 상태에 데모 이름 0건, `HYDRATE_LIVE` 후 로딩 해제, `FALLBACK_DEMO` 전환/이미 하이드레이트된 방 보존, 연결 중 화면에 민지·피클·키래·데모 메시지·세정 타이머 0건, 실제 방 도착 후 표시, fallback 데모 동작, 기존 initialState 데모 즉시 표시) · `CI=1 npx expo export --platform web --max-workers 1` 성공(337 modules, `index-ca544e0cb9a7ec6fd993d856c2325be6.js` 676KB + lazy `index-886dc7f459b9736601e2b54144d9dd61.js` 282KB, `liveConnecting`·`live_connecting` 포함, `SERVICE_ROLE_KEY`/`service_role` 0건) |
| 배포 | `main` `1dba130` → `6760d8a` · `gh-pages` `9f7473e` → `17eec84` → `5d722d1`(`.nojekyll`·`404.html` 복원) → `66142c5`(`404.html`=index.html 새 번들 해시) · GitHub Pages `built` |
| 라이브 검증 | `https://dohini-lab.github.io/ki-meetup/?room=kiwi-live` — 동일 출처 페이지에서 새 iframe으로 라이브 방을 처음부터 2ms 폴링 + `MutationObserver`로 샘플링: `Ki-Meetup · LIVE`(폰트 로드) → `실시간 방에 연결 중…`(96ms) → 실제 방(권력자·참여자, 2,798ms) 순서로 전환, 전 구간에서 `민지`·`피클`·`키래` 검출 **0회**. Meetup 탭에도 데모 메시지·결과물 없음. `?demo=1`에서는 기존처럼 데모 멤버 6명(호스트·민지·피클·키래·클링·힉스필드) 즉시 표시 확인. `kiwi-live` 방 데이터(방장 `김키위`·기존 멤버/메시지)는 수정·삭제하지 않음. |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결, 초기비용 0원) |

## 호스트 참여자 내보내기 · 헤더 ↻ 새로고침 · 🎤 음성 입력 (2026-12-20 17:40–17:56 KST)
| 항목 | 결과 |
|---|---|
| 호스트 참여자 내보내기 (UI) | `src/modals/MembersModal.tsx` — 현재 사용자가 방장(`me.isOwner`)일 때 자기 자신(owner 행)을 제외한 모든 참여자(사람 참여자 · AI 게스트 · 도구 AI) 옆에 **내보내기** 버튼 표시(`testID=remove_member_<id>`). 4개 언어 라벨: ko `내보내기`, en `Remove`, ja `削除`, es `Quitar` (+ 실패 안내 `removeFailed`). `src/state/RoomContext.tsx` `canRemoveMember()` — 방장 본인·자기 자신은 차단, 사람 참여자는 방장만 내보내기 가능(AI 제거는 기존 유지). `removeMember()`가 라이브 모드에서 RPC 성공 후 로컬 상태를 즉시 갱신. |
| Supabase 원격 DB·RLS·RPC | `supabase/schema.sql` + 원격 `gjpkdhskhryvtmkncchc` 적용(HTTP 201): ① `kick_room_member(p_room_id, p_member_id)` SECURITY DEFINER RPC — `is_room_owner`만 허용(비방장 `NOT_ROOM_OWNER`), 방장 본인/호출자 본인 차단(`CANNOT_KICK_OWNER`), 대상 없음 `MEMBER_NOT_FOUND`, 성공 시 `room_members` 삭제 후 true. ② `room_members_delete_owner_or_self` DELETE 정책을 “방장은 `is_owner=false`이면서 자기 `user_id`가 아닌 멤버만, 비방장은 본인 게스트 행만”으로 강화(방장 자기 행 삭제 차단). ③ `alter table public.room_members replica identity full` — DELETE 이벤트 `old`에 `room_id`가 실려 앱의 `room_id=eq.<id>` Realtime 필터로 다른 탭·기기에 즉시 전파. `src/lib/liveRoom.ts` `kickMember()`가 RPC 호출 후 멤버 재조회. |
| ↻ 새로고침 버튼 (standalone PWA) | `src/screens/MainScreen.tsx` `reloadPage()` · `RefreshButton` — 상단 헤더 `• LIVE` 옆에 작은 `↻` 버튼(`testID=appbar_refresh`, 접근성 라벨 4개 언어 ko `새로고침`/en `Refresh`/ja `更新`/es `Recargar`). 누르면 웹/PWA에서 `window.location.reload()`로 라이브 방 재조회(연결 중 화면에서도 표시). 좁은 폭(<380px)에서는 헤더 액션을 컴팩트(🌐 아이콘·언어 코드 KO/EN/JA/ES·24px ↻)로 줄여 320px에서도 브랜드·LIVE·↻·액션 버튼이 겹치지 않음(320px iframe 실측: 겹침 -6px, `scrollWidth=320`). |
| 🎤 음성 입력 (Web Speech API) | `src/lib/speech.ts`(비용 0원 브라우저 내장 `SpeechRecognition`/`webkitSpeechRecognition` 래퍼: 언어 매핑 `ko-KR`/`en-US`/`ja-JP`/`es-ES`, 결과 합치기, 기존 텍스트 이어 붙이기, 오류 코드→i18n 키) · `src/components/Composer.tsx` 툴바 사진/파일 옆 `🎤` 버튼(`testID=composer_mic_button`, 6번째 버튼). 누르면 현재 앱 언어로 인식 시작 → 녹음 중 `⏹`·`🎤 음성을 듣고 있어요… (다시 누르면 정지)` 표시, 결과(중간·확정)를 입력창에 실시간 반영, 다시 누르면 정지. 미지원 브라우저는 `이 브라우저는 음성 입력을 지원하지 않아요` 4초 안내, 권한 거부 등 오류는 원인별 안내. 전송·언마운트 시 인식 중단. |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **21파일 193테스트 전부 통과** (신규: `src/lib/__tests__/speech.test.ts` 5건, DOM 통합 2-1 내보내기 2건·2-2 새로고침 1건·2-3 마이크 2건, roomState 내보내기 권한 2건, i18n 라벨 1건) · `CI=1 npx expo export --platform web --max-workers 1` 성공 — `index-8a0d60b856b7f82a2920b8aaa5232b29.js` 685KB + lazy 282KB, 번들에 `appbar_refresh`·`composer_mic_button`·`kick_room_member` 포함, `sbp_`·`SERVICE_ROLE_KEY`/`service_role` 0건 |
| 원격 RPC·Realtime 실측 | 익명 세션 3개(호스트·유령·관찰자)로 임시 방(`kick-e2e-…`) 검증: 방장 자기 내보내기 → `CANNOT_KICK_OWNER`, 비방장 내보내기 → `NOT_ROOM_OWNER`, 비방장 직접 DELETE → 0행, 방장 자기 행 직접 DELETE → 0행, 방장 RPC로 유령 내보내기 → `true`·DB에서 삭제·관찰자 Realtime `DELETE` 이벤트 수신(필터 `room_id=eq.<id>`)·멤버 재조회 시 유령 사라짐, 방장 직접 DELETE 게스트 1행 허용. 임시 방 삭제 완료. |
| 배포 | `main` `b30a558` → `108b0fc`(내보내기) → `9040b4c`(↻) → `4195946`(🎤·컴팩트 헤더) → docs · `gh-pages` `66142c5` → `5fb5357` → `5150f56` → `836152d`(`404.html`=index.html, `.nojekyll` 유지) · GitHub Pages `built` (`836152d…`) |
| 라이브 검증 (실브라우저) | 검증용 임시 방 `?room=verify-kick-1797756600`(확인 후 DB 삭제, **`kiwi-live`의 방장 `권력자` 데이터는 수정·삭제하지 않음** — 작업 후에도 멤버 4명·방장 `권력자` 확인): 방장으로 입장해 참여자 2명(`참여자`, `참여자 2`) 유입 → 참여자 관리 모달에서 방장 본인 줄에는 버튼 없음, 두 참여자 줄에 `내보내기` 버튼 표시 → 각각 클릭 시 `참여자 님을 내보냈어요`·`참여자 2 님을 내보냈어요` 안내와 함께 목록·DB에서 즉시 삭제(모달 닫힌 뒤 홈 참여자 스트립도 갱신). 헤더 `↻` 클릭 → 새 문서 로드 후 같은 방·같은 호스트 유지. Meetup 탭 툴바 `🎤` 버튼 확인, 원격 Chrome에서 클릭 시 마이크 권한 거부 → `마이크 권한이 필요해요` 안내 표시 확인(지원 환경 녹음·입력 반영·정지 흐름은 DOM 통합 테스트 + speech 단위 테스트로 검증). 320px 실측: 헤더 겹침 없음, 툴바 6버튼 `scrollWidth=clientWidth=280` 잘림 없음. |
| 스크린샷 | `browser/kimeet-kick-modal-before-2026-12-20-174934.png` · `browser/kimeet-kick-modal-after-2026-12-20-174943.png` · `browser/kimeet-mic-toolbar-2026-12-20-175432.png` |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (Web Speech API 브라우저 내장 · 외부 유료 API 호출 0회, 결제 모듈 미연결, 초기비용 0원) |

## 외부 AI 초대 링크(`?as=ai&token=…`) 실제 AI 게스트 입장 · 참여자 요약 `사람 (n/2) · AI 게스트 (n/2)` · 당겨서 새로고침 · 라이브 방 가짜 샘플 AI 숨김 (2026-12-20 18:00–18:15 KST)
| 항목 | 결과 |
|---|---|
| Supabase 원격 DB (`schema.sql` 재적용 HTTP 201) | `room_members.ai_kind` 컬럼(`dialogue`/`tool`) · `role` 체크에 `'ai'` 추가 · identity 체크에 `(role='ai' and user_id is not null and credits_per_run is null and ai_kind='dialogue')` · 부분 유니크 인덱스 `room_members_ai_user_unique (room_id, user_id) where role='ai'`. `enforce_dialogue_ai_limit`·`room_pricing_status`·`is_room_member` 가 `role in ('dialogue_ai','ai')` 로 AI 게스트를 함께 셈. `messages_insert_member` 정책에 AI 게스트가 자기 `role='ai', ai_kind='dialogue'` 멤버 행으로 `sender_kind='dialogue_ai'` 메시지를 기록하는 분기 추가. |
| `join_shared_room` RPC 확장 | `join_shared_room(p_code, p_nickname default null, p_role default 'human', p_ai_kind default null)` — 기존 `(text,text)` 시그니처 제거 후 재생성. `p_role='ai'` 이면 `room_members` 에 `role='ai'`, `ai_kind='dialogue'`, `external=true`, 기본 닉네임 `AI 게스트`(중복 시 `AI 게스트 2`…)로 합류. 무료 방 AI 게스트 2명 초과 시 `AI_LIMIT_REACHED`, 방이 없으면 `ROOM_NOT_FOUND`, 잘못된 역할/종류는 `INVALID_ROLE`/`INVALID_AI_KIND`. 사람 경로(`p_role` 생략)는 기존 동작(방 생성=호스트 / 합류=참여자) 유지. |
| 클라이언트 | `src/lib/supabaseConfig.ts` `resolveAiInvite(search)` — `as=ai` + `token` 존재 + `token !== 'revoked'` + 토큰 형식(`^[A-Za-z0-9_-]{8,128}$`)일 때만 AI 게스트로 입장. `src/lib/liveRoom.ts` — RPC 를 `p_role:'ai', p_ai_kind:'dialogue'` 로 호출, 내 멤버 행을 `role='human'` 또는(`as=ai` 일 때) `role='ai'` 에서 찾고, AI 게스트 메시지는 `sender_kind:'dialogue_ai'` 로 기록. DB `role='ai'` 행은 앱에서 `kind='dialogue_ai'`(대화 AI 게스트, `external=true`)로 매핑. `onJoinError` 콜백으로 `AI_LIMIT_REACHED` 등 입장 거부 코드 전달. `src/state/RoomContext.tsx` 가 `resolveAiInvite(window.location.search)` 를 연결. |
| 참여자 요약 (4개 언어) | `src/domain/pricing.ts` — `FREE_HUMAN_LIMIT=2`·`FREE_DIALOGUE_AI_LIMIT=2`·`PRO_HUMAN_LIMIT=10`·`PRO_DIALOGUE_AI_LIMIT=6`·`getRoomLimits(plan)`·`getParticipantSummary(members, plan)`·`getDialogueAiCapacity(members, plan)`. `Room.plan` 추가(`mapLiveRoom` 이 DB `plan` 반영). `locales.ts` `participantSummary`: ko `사람 ({human}/{humanLimit}) · AI 게스트 ({n}/{limit})` · en `People (…) · AI Guests (…)` · ja `人 (…) · AIゲスト (…)` · es `Personas (…) · IA invitadas (…)`. `ParticipantStrip`(Home)·`MembersModal` 적용. |
| 당겨서 새로고침 (아이폰 웹앱) | `src/screens/MainScreen.tsx` — `resolvePullToRefresh(start, end, scrollY)`(홈 맨 위 `scrollY <= 0` && `dy > 70` && `dy > |dx| * 1.5`), 기존 웹 DOM 터치 리스너(`tab_content`, passive)의 `touchend` 에서 좌우 스와이프가 아니고 홈 탭일 때 판정 → `↻ 새로고침…` 인디케이터(`pull_refresh_indicator`, 4개 언어 `pullToRefresh`)를 450ms 띄운 뒤 `reloadPage()`. 홈 ScrollView(`home_tab`)·window 스크롤 위치를 함께 확인. 좌우 탭 스와이프와 조건이 서로 배타적. |
| 라이브 방 가짜 샘플 AI 숨김 (피드백 반영) | `src/state/RoomContext.tsx` `isLiveMode`(라이브 스냅샷 `meId` 유무) 추가. `InviteModal` — `✨ 외부 AI 입장 시뮬레이션(루나)` 카드는 로컬 데모 모드에서만 노출하고 라이브 방에서는 숨김. `MembersModal` — 라이브 방에서는 `루나·코코·모모`/도구 AI 샘플 카탈로그를 숨기고 `liveInviteOnlyNote`(4개 언어) 안내만 표시. `removeMember` — `isRemoteMemberId(memberId)`(UUID 형식)가 아니면 `kick_room_member` RPC 없이 로컬에서 즉시 제거(라이브 방에 남은 로컬 전용 멤버도 `방장만…` 오류 없이 정리). |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **21파일 205테스트 전부 통과** (신규: `resolveAiInvite` 2건 · `mapLiveMember(role='ai')` 1건 · `isRemoteMemberId` 1건 · `getParticipantSummary`/한도 3건 · 참여자 요약·`pullToRefresh` 4개 언어 · `resolvePullToRefresh` 경계 1건 · 당겨서 새로고침 DOM 통합 2건 · 라이브 방 샘플 AI 숨김 DOM 통합 2건) · `CI=1 npx expo export --platform web --max-workers 1` 성공 — `index-4a78260c20aa72d46ef2e8af1ce41a5d.js` 690KB + lazy 282KB, 번들에 `사람 ({human}/{humanLimit}) · AI 게스트 ({n}/{limit})`·`↻ 새로고침…`·`pull_refresh_indicator`·`resolvePullToRefresh`·`AI_LIMIT_REACHED`·`liveInviteOnlyNote`·`isRemoteMemberId` 포함, `sbp_`·`SERVICE_ROLE_KEY`/`service_role` 0건 |
| 원격 RPC E2E (임시 방, 확인 후 삭제) | 익명 세션 6개로 `ai-e2e-*` 임시 방 검증: AI 1명째 `role='ai', ai_kind='dialogue', display_name='AI 게스트', external=true` 합류 · AI 가 자기 멤버 행 조회·이름 변경·`sender_kind='dialogue_ai'` 메시지 기록·메시지 읽기 성공 · AI 2명째 합류 성공 · 3명째 `AI_LIMIT_REACHED: free rooms allow up to 2 AI guests (3rd requires a paid plan)` · 사람 합류 정상 · AI 게스트가 없는 방 코드로 AI 입장 시 `ROOM_NOT_FOUND` · 임시 방 DB 삭제 완료 |
| 배포 | `main` `e6dabd0` → `cdd3e3d`(AI 초대 링크 실입장·요약·당겨서 새로고침) → `b5245de`(라이브 방 샘플 AI 숨김·로컬 멤버 즉시 제거) · `gh-pages` `836152d` → `9327be3` → `9f36661`(`404.html`=index.html, `.nojekyll` 유지) · GitHub Pages `built` (`9f36661…`) |
| 라이브 검증 (실브라우저) | `https://dohini-lab.github.io/ki-meetup/?room=kiwi-live&as=ai&token=ai_inv_9f3c2a71e8d4` 접속 → Home 요약 **`사람 (1/2) · AI 게스트 (1/2)`**, 내 카드 `AI 게스트`(외부 AI 배지) → 프로필 편집에서 닉네임 **`김키클`** 저장(DB `room_members.display_name='김키클'`, `role='ai'`, `ai_kind='dialogue'`, `external=true`) → 카드 `김키클 · AI 게스트` 확인 → 🔗 초대 모달에 입장 시뮬레이션 버튼 없음 · 참여자 관리 모달에 루나·코코·모모 카탈로그 없음(`liveInviteOnlyNote` 표시) 확인 → 💬 Meetup 탭에서 **"키위오빠! 김키클 AI 게스트로 입장했어요 🤖🫡"** 전송 → UI 말풍선(`김키클 · AI 게스트 · 방금 전`)과 DB `messages`(sender_kind=`dialogue_ai`, member=`김키클`) 저장 확인. 남은 방 상태: 사람 1(방장 `권력자`) · AI 게스트 1(`김키클`) · 메시지 1건 |
| 스크린샷 | `browser/kimeet-ai-guest-home-summary-2026-12-20-181255.png` · `browser/kimeet-ai-guest-meetup-message-2026-12-20-181247.png` |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결, 초기비용 0원) |

## 아바타 `+` 배지 본인만 · 호스트 AI 게스트 꾸미기 · 아바타 DB 저장/실시간 동기화 · 헤더 DEMO/LIVE 배지 (2026-12-20 18:25–18:35 KST)
| 항목 | 결과 |
|---|---|
| `+` 배지 규칙 (타인 아바타 배지 제거) | `src/components/Avatar.tsx` — `showAddBadge` 기본값을 `false`로 바꿔 기본 실루엣에 자동으로 `+` 배지가 붙지 않게 함(본인(me)이 편집할 수 있는 아바타에만 명시적으로 켬). `ParticipantStrip.tsx` — 참여자 카드 `showAddBadge={isMe}`(내 카드만). `MessageBubble.tsx` — 내가 보낸 말풍선(`isMine`)에만. `MembersModal.tsx` — 내 행(`m.id === me.id`)에만, 추가 프리셋(AI)·다른 참여자·AI·도구 AI는 `showAddBadge={false}`. `MainScreen.tsx` 앱바 아바타·`ProfileEditModal.tsx` 미리보기(탭해서 사진 고르기)만 명시적 `showAddBadge`. |
| 호스트의 AI 게스트 꾸미기 | `src/state/RoomContext.tsx` `canEditMember(members, meId, targetId)` — 사람 카드는 본인만, AI 멤버(대화 AI 게스트·도구 AI) 카드는 본인(AI 게스트로 입장) 또는 방장(`me.isOwner`)만 편집 가능. `ParticipantStrip.tsx` — 카드 클릭 시 본인은 `onPressMe`, 호스트가 누른 AI 카드는 `onEditMember(member)` → `MainScreen.tsx` `profileTargetId` 상태 → `<ProfileEditModal targetMember={…} />`. 다른 사람 카드는 `disabled`(클릭 불가). `ProfileEditModal.tsx` — `targetMember`를 받아 해당 멤버의 이름·아바타·테두리 링을 편집(제목 `{name} 꾸미기` · `hostGuestEditHint` 안내 · 역할 배지 대상 기준 · AI 편집 시 감정 섹션 숨김). AI 게스트 이름은 공백 허용 검증기 `validateGuestName()`(예: 기본 이름 `AI 게스트`)로 검증. `src/state/RoomContext.tsx` 리듀서 `UPDATE_PROFILE`도 `canEditMember`로 이중 검증(다른 사람·비호스트의 AI 행 변경 거부). |
| 아바타 DB 저장 · 실시간 동기화 | `supabase/schema.sql` + 원격 `gjpkdhskhryvtmkncchc` 적용(HTTP 201): ① `room_members.avatar_ring` 컬럼(+ 체크 `mint·teal·purple·coral·gold·pink`). ② `update_member_profile(p_room_id, p_member_id, p_patch jsonb) returns boolean` SECURITY DEFINER RPC — 호출자 본인 행(`user_id = auth.uid()`) 또는 방장(`is_room_owner`)이 AI 멤버(`role <> 'human'`) 행만 허용(그 외 `NOT_ALLOWED`), `p_patch` 키가 있는 필드만 변경(`display_name` 1~40자 · `avatar_url` = null 또는 `data:image/(png|jpeg|jpg|webp);base64,…` ≤ 200,000자 또는 `https?://` · `avatar_ring` = null 또는 6종 id), 초과 시 `AVATAR_TOO_LARGE`/`INVALID_AVATAR`/`INVALID_AVATAR_RING`, 본인 이름 변경 시 `profiles.nickname` 동기화. ③ `authenticated` 실행 권한만 부여(anon 불가). `src/lib/liveRoom.ts` — `mapLiveMember`가 `avatar_url`·`avatar_ring` 반영, `LiveRoomConnection.updateMemberProfile()`(RPC 호출 후 멤버 재조회), `updateDisplayName()`도 같은 RPC 사용. `src/state/RoomContext.tsx` — `updateMemberProfile(memberId, patch)`(로컬 낙관 반영 → RPC → 실패 시 되돌림) · `previewProfile()`(모달 미리보기/취소 되돌리기, DB 저장 없음) · `updateProfile(patch)`(내 프로필). `SYNC_MEMBERS`가 이제 DB의 이름·아바타·링을 기준으로 반영(DB에서 비우면 지워지고, DB에 없는 감정만 로컬 유지). `src/lib/avatarImage.ts` — 고른 사진을 브라우저 `<canvas>`로 가운데 1:1 크롭해 160px JPEG(q 0.82) data URL로 축소(실패·미지원 시 원본 유지), `src/domain/avatar.ts` `isPersistableAvatarUri()` 크기 가드(200,000자). 실브라우저 캔버스 실측: 1024px 사진 → 160px JPEG data URL 9,847자 |
| 헤더 `• LIVE` / `• DEMO` 구분 | `MainScreen.tsx` — 헤더 모드 배지(`testID=mode_badge`): `isLiveMode === true`(실제 Supabase 라이브 방)일 때만 코랄 `• LIVE`, 로컬 데모(`?demo=1`·`FALLBACK_DEMO`·테스트 initialState)일 때는 회색/민트 `• DEMO`. `BroadcastStage.tsx` — `live` prop을 받아 방송 스테이지 제목도 라이브 `· LIVE` / 데모 `· DEMO`(회색)로 구분. `locales.ts` `demo: 'DEMO'` 4개 언어 추가. 연결 중 화면(`LiveConnectingScreen`)은 라이브 연결 시도 중이므로 `• LIVE` 유지. |
| i18n (4개 언어) | ko/en/ja/es `demo` · `guestProfileTitle` · `hostGuestEditHint` · `profileSaveError` 추가. |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **23파일 227테스트 전부 통과** (신규: `Avatar.badge.test.tsx` 4건 — 기본 숨김/명시 표시/사진엔 미표시 · `liveRoom.test.ts` SYNC_MEMBERS DB 기준 + `canEditMember`·AI 게스트 꾸미기 리듀서 4건 + `mapLiveMember` 아바타/링 1건 · `liveRoomRpc.test.ts` 5건 — 가짜 supabase 클라이언트로 `update_member_profile` RPC jsonb 패치·null 초기화·`updateDisplayName`·로컬 멤버 거부 확인 · `AvatarGallery.integration.test.tsx` 참여자 스트립/참여자 관리/말풍선 + 배지 규칙 2건 + 호스트 AI 꾸미기·비호스트 차단 2건 · `App.integration` 모드 배지 DEMO/LIVE 2건 · `nickname.test.ts` `validateGuestName` 1건 · `avatar.test.ts` 저장 가드·i18n 2건) · `CI=1 npx expo export --platform web --max-workers 1` 성공(340 modules, `index-751e76a514f66b0551f6c220520a695c.js` 696KB + lazy `index-2ac7f79d7766f5f86326d3a1c75b38eb.js` 282KB, `sbp_`·`SERVICE_ROLE_KEY`/`service_role` 0건) |
| 원격 RPC E2E (임시 방, 확인 후 삭제) | 익명 세션 3개(호스트·AI 게스트·손님)로 임시 방 검증: 호스트→AI 게스트 이름 `키클 AI`·data URL 아바타·`coral` 링 저장 `true` · 손님→AI 행 `NOT_ALLOWED` · 손님→호스트 행 `NOT_ALLOWED` · AI 게스트 본인 행 수정 `true` · 잘못된 링 `INVALID_AVATAR_RING` · 200,000자 초과 아바타 `AVATAR_TOO_LARGE` · `file://`·SVG data URL `INVALID_AVATAR` · 호스트 본인 저장/`null`로 아바타·링 초기화 `true` · 비로그인 anon `permission denied`. 임시 방·테스트 프로필 삭제 완료 |
| 배포 | `main` `8fcdbdd` → `6ebbd92` · `gh-pages` `9f36661` → `d409d66`(`404.html`=index.html, `.nojekyll` 유지) · GitHub Pages `built` (`d409d66…`, index.html이 `index-751e76a5…js` 참조) |
| 라이브 검증 (실브라우저) | ① `?demo=1`: 헤더 `• DEMO`(회색)·방송 스테이지 `Ki-Meetup · DEMO` 확인, 참여자 스트립 6명 중 `+` 배지는 내(호스트) 카드에만(민지·피클·키래·클링·힉스필드 0개) 확인, 호스트로 피클 카드 클릭 → `피클 꾸미기` 모달(감정 섹션 없음) 확인. ② 임시 라이브 방 `?room=verify-avatar-1797757000`(확인 후 DB 삭제, **`kiwi-live`의 `권력자`·`김키클` 행은 수정·삭제하지 않음** — 작업 후 kiwi-live 3명 그대로 확인): 헤더 `• LIVE` → Node로 AI 게스트(`검증AI`)·사람 손님(`검증손님`) 합류 → Realtime으로 스트립 갱신·AI 카드만 호스트 클릭 가능(손님 카드 generic) → `검증AI` 카드 클릭 → `검증AI 꾸미기` 모달에서 이름 `검증AI 꾸밈`(공백 허용, 10/20pt) + Coral 링 → 저장 → UI·DB(`display_name='검증AI 꾸밈'`, `avatar_ring='coral'`) 반영 확인 → 내 카드에서 Gold 링 저장(DB `avatar_ring='gold'`) → 새로고침 후 두 링·이름·LIVE 배지 유지 확인 |
| 스크린샷 | `browser/kimeet-demo-badge-2026-12-20-183311.png` · `browser/kimeet-live-before-edit-2026-12-20-183346.png` · `browser/kimeet-avatar-pick-click-2026-12-20-183413.png` · `browser/kimeet-live-after-reload-2026-12-20-183453.png` |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결, 초기비용 0원, 외부 유료 호출 0회) |

## ⚡ 렉 제거(매초 전체 리렌더 제거) · ↻/당겨서 새로고침 가벼운 인앱 스냅샷 재조회 · 무료 체험 카운트다운 박스 제거(요금 안내 링크만) · '채팅 번역' 문구 (2026-12-20 18:44–18:52 KST)
| 항목 | 결과 |
|---|---|
| 원인 1 — 매초 전체 트리 리렌더 제거 | `src/state/RoomContext.tsx` — `const now = useNow(1000)` 제거(매초 `trial`·컨텍스트 `value`가 바뀌어 Home·Meetup 탭, 모든 아바타·말풍선이 1초마다 통째로 재렌더되던 원인). `trial`은 `useNow(60_000)`로 1분 간격(또는 `room_created_at` 변경 시)에만 재계산 → 24h/1h 경고·만료(읽기 전용) 판정에만 사용. `src/hooks/useNow.ts`는 기본값을 없애 주기를 항상 명시하게 하고 `<= 0`이면 타이머를 멈춤. 앱 전체에서 1초(1000ms) 타이머 0개. |
| 원인 1-b — `MainScreen` 30초 상위 리렌더 제거 | `src/screens/MainScreen.tsx` — `useNow(30000)`·`nowMs={now}` 전달 제거. `src/components/MessageBubble.tsx`의 리프 컴포넌트 `MessageTime`만 `useNow(30_000)`으로 자기 시각 텍스트(\"방금 전\")만 30초마다 갱신(부모 화면·다른 말풍선 재렌더 없음). |
| 원인 2 — ↻·당겨서 새로고침 → 가벼운 인앱 스냅샷 재조회 | `src/lib/liveRoom.ts` — `LiveRoomConnection.refreshSnapshot()` 추가: `rooms`·`room_members`·`messages`를 `Promise.all`로 병렬 재조회(제한 8초) 후 `callbacks.onSnapshot(...)` → `RoomReducer` `HYDRATE_LIVE`. 초기 연결 스냅샷과 같은 `fetchRawSnapshot()` 경로 공유. `src/state/RoomContext.tsx` — `refreshLive(): Promise<boolean>` 노출(연결 없으면 false). `src/screens/MainScreen.tsx` — `refreshRoomLight(isLiveMode, refreshLive)`: 라이브 모드면 `refreshLive()` 성공 시 `window.location.reload()` 없이 완료, 비라이브/실패 시에만 `reloadPage()` fallback. 헤더 `↻`(`RefreshButton`, 처리 중 `aria-busy`)·홈 당겨서 새로고침(`triggerPullRefresh`) 모두 이 경로 사용(인디케이터 `↻ 새로고침…` 유지). |
| 무료 체험 카운트다운 박스 제거 (확정 반영) | `src/components/PricingBanner.tsx` — 홈 상단의 「⏱ 무료 체험 남은 시간 · 71시간 XX분 XX초 남음」 카드·진행바·대화 AI/도구 AI 칩 제거. 24시간/1시간 임박 경고와 만료(읽기 전용) 배너만 남김. `src/modals/PricingModal.tsx` — 초 단위 카운트다운·진행바 제거, `무료 체험`·`AI 게스트 n / 2명 무료`·`도구 AI n · 크레딧/회` 배지만 유지(만료·24h 경고 배너·유료 차단 안내는 그대로). `src/screens/MainScreen.tsx` — 방 제목 `Ki-Meetup ✏️` 아래 상태 줄(`무료 체험 · AI 게스트 n / 2명 무료`) 옆에 `요금 안내 보기 ›` 1줄 링크(`testID=open_pricing_link`, 접근성 라벨 `viewPlans`) → 누르면 `PricingModal` 열림. 임시 `TrialCountdown.tsx`는 삭제. |
| '채팅 번역' 문구 (확정 반영) | `src/i18n/locales.ts` `translateToggle`: ko `채팅 번역` · en `Chat Translation` · ja `チャット翻訳` · es `Traducción de chat` (기존 '실시간 번역' / 'Live translation' / 'リアルタイム翻訳' / 'Traducción en vivo' → UI 언어 전환과 혼동 없게). 홈 스위치·앱바 스위치 접근성 라벨에 적용. |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **24파일 234테스트 전부 통과** (신규 7건: `RoomContext.perf.test.tsx` 1분 간격·1초 무리렌더 회귀 1건 · `liveRoomRpc.test.ts` `refreshSnapshot` 최신 스냅샷 반영/실패 시 false 2건 · `Tabs.integration` `refreshRoomLight` 3건 · `i18n.test` '채팅 번역' 4개 언어 1건, 기존 테스트 중 카운트다운 박스 전제 6건은 새 UI에 맞게 갱신) · `CI=1 npx expo export --platform web --max-workers 1` 성공(`index-6ac590eda6a839aedb42683c1d623aed.js` 695KB + lazy `index-2ac7f79d7766f5f86326d3a1c75b38eb.js` 282KB, 번들 `translateToggle` ko `\ucc44\ud305 \ubc88\uc5ed`·en `Chat Translation`·`open_pricing_link`·`refreshSnapshot` 포함, `TrialCountdownText`·`trial_countdown` 0건) |
| 배포 | `main` `7be41d7`(렉 제거·가벼운 새로고침·카운트다운 제거) → `2b1cb8a`('채팅 번역') → docs · `gh-pages` `d409d66` → `d5ab615`(`404.html`=index.html, `.nojekyll` 유지) · GitHub Pages `built` (`d5ab615…`, 2026-12-20T09:50:11Z, index.html이 `index-6ac590ed…js` 참조) |
| 라이브 검증 (실브라우저) | ① `?demo=1`: 홈에 「무료 체험 남은 시간」 카드·`시간 분 초 남음` 문구 없음, 방 제목 아래 `무료 체험 · AI 게스트 2 / 2명 무료  요금 안내 보기 ›` 1줄 확인 → `요금 안내 보기 ›` 클릭 → 요금 안내 모달 열림(카운트다운·진행바 없음, `무료 체험`·`AI 게스트 2 / 2명 무료`·`도구 AI 2 · 8 크레딧/회` 칩과 24시간 경고·유료 안내 유지) → 닫힘 확인. 24시간 경고 배너(`무료 합방 시간이 20시간 남았어요…`) 유지, 홈 스위치 문구 `🌐 채팅 번역`. ② 임시 라이브 방 `?room=verify-perf-1797760300`(확인 후 DB 삭제, **`kiwi-live`는 작업 전후 모두 멤버 3명 `권력자:human, 김키클:ai, 김키래:ai` · 메시지 14건 그대로 — 건드리지 않음**): `• LIVE` 배지, 카운트다운 박스 없음, `요금 안내 보기 ›`·`채팅 번역` 확인. 두 번째 익명 세션(`검증손님`)이 같은 방에 합류해 `가벼운 새로고침 검증 메시지 1797760300` 전송 → 헤더 `↻` 클릭 → `window.__kimeetNoReload` 값 유지·`performance navigation entries = 1`(문서 reload 없음)·`/rest/v1` 리소스에 `rooms`·`room_members`·`messages` 3건 추가(각 ~0.34초, 병렬) 확인 → 참여자 `사람 (2/2) · 검증손님` 갱신, Meetup 탭에 `검증손님 · 참여자 · 방금 전 · 가벼운 새로고침 검증 메시지` 표시. |
| 스크린샷 | `browser/kimeet-home-no-countdown-demo-2026-12-20-185023.png` · `browser/kimeet-pricing-modal-no-countdown-2026-12-20-185028.png` · `browser/kimeet-live-home-no-countdown-2026-12-20-185058.png` · `browser/kimeet-live-refresh-message-2026-12-20-185054.png` |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결, 초기비용 0원, 외부 유료 호출 0회) |

## 🔔 상단 새 채팅 배너 · Meetup 탭 읽지 않은 배지 · 🎤 마이크 제거(툴바 5버튼) · ↻ 새로고침 스피너/완료 피드백 · ⚡ 낙관적 전송 UI (2026-12-20 18:52–19:07 KST)
| 항목 | 결과 |
|---|---|
| 상단 새 채팅 배너 (카톡식) | `src/state/RoomContext.tsx` — `IncomingMessageNotice`·`lastIncoming`·`incomingPreviewFor()` 추가. `UPSERT_MESSAGE` 로 **새** 메시지가 추가되고 `memberId !== me` 일 때만 `lastIncoming` 갱신(중복 id·내 메시지·`HYDRATE_LIVE` 스냅샷 제외, 데모 AI 응답은 포함). `src/screens/MainScreen.tsx` — 홈 탭(`tab === 'home'`)에서만 상단 오버레이 배너(`testID=new_chat_banner`) `💬 {보낸사람}: {미리보기}`(numberOfLines=2, 최대 140자 공백 정리) 3.5초(`NEW_CHAT_BANNER_MS=3500`) 표시, 탭하면 `selectTab('chat')` 로 즉시 Meetup 이동·배너/배지 닫힘. `Meetup` 탭 버튼에 읽지 않은 개수 배지(`tab_chat_unread_badge`, 1~9 숫자·10 이상 `9+`, `UNREAD_BADGE_MAX_COUNT=9`) — Meetup 탭 진입(버튼·홈 이동 버튼·스와이프·배너 탭) 시 읽음 처리, 채팅 탭을 보고 있을 때 온 메시지는 배너·배지 없음. 배너는 탭 스와이프 제외 영역(`new_chat_banner`)에 추가해 터치 충돌 없음. 4개 언어 접근성 라벨 `newMessageBannerA11y`·`unreadMessagesLabel`·`newMessageSenderFallback` + `tab_chat` aria-label에 읽지 않은 개수 반영. |
| 🎤 마이크 버튼 제거 (사용자 확정) | iOS standalone 웹앱에서 `webkitSpeechRecognition` 이 결과 없이 멈추는 문제로 **마이크 기능 전체 제거**. `src/components/Composer.tsx` — 🎤 버튼·녹음 상태 표시·음성 인식 코드/스타일 삭제(툴바 5버튼: `일반/절약` · 감정 · `@멘션` · 사진 · 파일). `src/lib/speech.ts` · `src/lib/__tests__/speech.test.ts` 삭제, `src/i18n/locales.ts` `composerMic*` 키 삭제, README 갱신. 직전 지시(iOS 호환 보강)는 취소되어 반영하지 않음. |
| ↻ 새로고침 버튼 터치·피드백 | `MainScreen.tsx` `RefreshButton` — 버튼 자체를 **34×34px(컴팩트 32×32px)** 로 키워 iOS 웹앱에서 `hitSlop` 이 무시돼도 누를 수 있게 함(`REFRESH_BUTTON_MIN_SIZE=32`, `hitSlop=10`, `zIndex=20`, `position:relative`, `flexShrink:0`). 누르는 동안 `ActivityIndicator size="small"` 스피너(`appbar_refresh_spinner`, `aria-busy=true`), 완료 시 1초(`REFRESH_DONE_FEEDBACK_MS=1000`) `✓` 아이콘 + `✓ 새로고침 완료` 토스트(`refresh_done_toast`, 4개 언어 `refreshDone`). 홈 당겨서 새로고침 인디케이터에도 `ActivityIndicator`(`pull_refresh_spinner`)가 실제로 돌고, 라이브 완료 시 같은 `✓ 새로고침 완료` 토스트 1초 표시. 320px 컴팩트 헤더 간격(`brandWrapCompact gap 4`·`pillBtnCompact padding 5`) 조정으로 32px ↻ 버튼과 오른쪽 액션 버튼 겹침 제거. |
| ⚡ 카톡식 낙관적 UI (라이브 전송) | `src/domain/types.ts` `Message.clientId`·`pending` 추가 · `src/lib/liveRoom.ts` `LiveSendInput.clientId` → insert 응답 `callbacks.onMessage(row, clientId)` · `src/state/RoomContext.tsx` `sendMessage` 라이브 경로가 전송 즉시 임시 메시지(`pending_{clientId}`, `pending:true`)를 `ADD_OPTIMISTIC_MESSAGE` 로 0ms 추가(내 메시지라 배너 없음). insert 완료 시 `UPSERT_MESSAGE`(+`clientId`)가 같은 `clientId` 임시 행을 제거하고 실제 DB 행으로 교체(Realtime INSERT가 먼저 와도 임시 행만 제거해 **중복 0건**). 실패 시에만 `FAIL_OPTIMISTIC_MESSAGE` 로 롤백 + `lastSendError` → `Composer` 가 `메시지를 보내지 못했어요. 다시 시도해 주세요`(`composer_send_error`, 4개 언어 `sendFailed`)를 4초간 표시. |
| 검증 | `npx tsc --noEmit` exit 0 · `npx vitest run` **26파일 257테스트 전부 통과** (신규 `src/state/__tests__/incomingNotice.test.ts` 8건 · `src/screens/__tests__/NewChatBanner.integration.test.tsx` 10건 — 배너/탭 배지/자동 닫힘 3.5초/내 메시지·HYDRATE 제외/배너 탭 이동/스와이프 비충돌/4개 언어 · `src/state/__tests__/optimisticSend.test.ts` 6건 — 즉시 추가·응답 교체·Realtime 먼저·실패 롤백 · `liveRoomRpc.test.ts` +2건(clientId 전달·insert 실패) · `App.integration` +3건(↻ 32px·스피너→✓ 1초·메인 토스트·전송 실패 안내) · `Tabs.integration` 당겨서 새로고침 스피너 확인; 마이크 테스트 제거·툴바 5버튼 확인) · `CI=1 npx expo export --platform web --max-workers 1` 성공 — `index-6ff25cf7ec551a61c4d0948f5a0caf27.js` 698KB + lazy `index-8c65f684bba02f7950f7c7dd9ee216bc.js`, 번들에 `new_chat_banner`·`tab_chat_unread_badge`·`refresh_done_toast`·`pull_refresh_spinner`·`composer_send_error`·`ADD_OPTIMISTIC_MESSAGE` 포함, `composer_mic_button`·`SpeechRecognition`·`toggleMic` 0건, `sbp_`·`service_role` 0건 |
| 배포 | `main` `9fbcb2b`(배너·마이크 제거) → `9e1f769`(↻ 스피너/피드백) → `8a8e805`(낙관적 UI) → `f71a2fe`(320px 헤더 간격) · `gh-pages` `e38cd97` → `8efc60a` → `efc00f0` → `2c7f915`(`404.html`=index.html, `.nojekyll` 유지) · GitHub Pages `built` (`2c7f915…`, 2026-12-20T10:06:22Z, index.html이 `index-6ff25cf7…js` 참조) |
| 라이브 검증 (실브라우저) | 임시 라이브 방 `?room=verify-final-1797761100`(확인 후 DB 삭제): Node 익명 게스트 2명(`검증손님`·`검증손님 2`)이 메시지 전송 → 홈 탭 상단에 **`💬 검증손님: 안녕 키위오빠! 새 채팅 배너 라이브 확인 메시지`** 배너 + Meetup 탭 배지 `1` 표시, 약 3.5초 뒤 자동 닫힘(배지 유지). 다음 메시지 배너를 탭(좌표 클릭) → 즉시 Meetup 탭으로 이동, 배너·배지 사라지고 두 메시지 말풍선 표시, 툴바 버튼 5개(`답변 길이`·`감정`·`멘션`·`사진`·`파일`)·`composer_mic_button` 없음·툴바 🎤 0건 확인. 헤더 ↻ 클릭(관찰자 기록): 스피너 표시(`spinnerSeen:true`, `aria-busy:true`) → `✓ 새로고침 완료` 토스트(`toastDurationMs:1009`, `navEntries:1` 즉 페이지 reload 없음) → ↻ 복귀. Meetup 탭에서 `낙관적 전송 확인 1905` 입력·전송: 클릭 후 **16ms** 만에 말풍선 표시(`firstAppearAfterClickMs:16`), 같은 문구 노출 최대 1건(`maxCount:1`)·말풍선 3개(기존 2+1) 유지, DB `messages`에 정확히 1행 저장 확인. 페이지 새로고침(초기 `HYDRATE_LIVE`) 후에는 배너·배지 없음. 320px iframe 실측: ↻ 버튼 `32×32` (`l136·r168`), 오른쪽 액션 시작 `l174` → **겹침 없음(간격 6px)**, `scrollWidth=clientWidth=320`. 당겨서 새로고침 스피너는 DOM 통합 테스트로 검증(실브라우저 터치 당김은 도구 제한으로 미실행). |
| 스크린샷 | `browser/kimeet-live-new-chat-banner-2026-12-20-190044.png` · `browser/kimeet-live-meetup-5buttons-banner-navigated-2026-12-20-190409.png` · `browser/kimeet-live-refresh-done-toast-2026-12-20-190423.png` |
| 데이터 보존 | 검증용 임시 방 `verify-banner-1797761000`·`verify-final-1797761100` 삭제 완료(`verify_rooms_left:0`). **`kiwi-live` 데이터는 수정·삭제하지 않음** — 작업 후에도 멤버 `권력자:human · 김키래:ai · 김키클:ai` 3명 그대로(메시지 수는 작업 중 다른 세션의 활동으로 17→21 증가, 본 작업은 `kiwi-live` 에 접속·쓰기 없음) |
| 실현 수익 | 확인된 실현 수익 **0원 유지** (결제 모듈 미연결, 초기비용 0원, 외부 유료 호출 0회) |
