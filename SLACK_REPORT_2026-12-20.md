🧪 *Ki-Meetup 통합 테스트 + 답변 길이(절약형/일반형) 기능 추가 완료*

*1) 검증 결과 (재검증 포함)*
• `npx tsc --noEmit` ✅ 통과 (오류 0)
• `npx vitest run` ✅ *12개 파일 · 109개 테스트 전부 통과* (기존 78 → 109, +31)
• `CI=1 npx expo export --platform web --max-workers 1` ✅ 성공 (286 modules, JS 628KB)

*2) 추가·실행한 통합 테스트*
• 도메인+리듀서 통합 9개 (`scenarios.integration.test.ts`): 방 개설→사람/AI 초대 URL 생성→외부 AI 1~3명(루나·코코·모모) 무료 입장→4번째 유료 안내 차단 / 토큰 폐기·재발급 / 도구 AI 추가 시 대화 AI 3명 한도·인원 제외 / 72시간 경계(71:59:59 가능, 정확히 72:00:00 만료·읽기 전용·전송 차단) / 닉네임 20pt 경계(한글10·영문20·혼합20 통과, 21·22pt 차단) / 4개 언어 i18n / 배경·폰트 5종(SIL OFL 1.1) / `@멘션` 라우팅·샌드박스 실행
• 실제 DOM 인터랙션 통합 10개 (`App.integration.test.tsx`, happy-dom+React DOM): 모달 클릭·텍스트 입력·Switch 토글·iframe 브릿지까지 실제 이벤트로 검증 — 초대 링크/외부 AI 입장 차단, 참여자 관리(도구 AI 제외), 만료 읽기 전용 전환, 프로필 닉네임 경계, 4개 언어 즉시 전환+번역 토글, 폰트 5종·사진/기본 복원, `@` 자동완성·전송, 샌드박스 `sandbox="allow-scripts"`·CSP·허용 브릿지(ready/resize/saveResult)·출처 검증, 답변 길이 토글
• 기존 스모크·유닛 78개 유지 + 신규 포함 전부 통과

*3) 발견해서 수정한 버그 3건*
• `InviteModal`: 4번째 대화 AI 입장이 유료 안내로 차단돼도 일회성 토큰 사용 횟수가 증가하던 문제 → 실제 입장 성공 시에만 토큰 사용 처리
• `SandboxModal`: 결과물 저장(`saveResult`) 직후 브릿지 로그가 지워지고, 닫았다 다시 실행해도 실행 횟수가 늘지 않던 문제 → 열림 전환 시점에만 실행 횟수 증가·로그 초기화
• 새 메시지 id가 데모 메시지(`msg_1`~`msg_5`)와 충돌해 React key 중복 경고가 나던 문제 → 기존 최대 번호(5)에서 seq 시작(`msg_6`부터)

*4) 신규 기능 — 답변 길이 선택 (절약형 / 일반형)*
• UI: 입력창 상단에 `📏 답변 길이` 토글(⚡ 절약형=한 줄로 짧게 / 💬 일반형=보통 길이, 기본 일반형·힌트 표시) + 설정 모달에 답변 길이 섹션 추가
• 로컬 데모 응답 생성: 응답 대상 대화 AI(최대 3턴)에게 선택한 길이로 현재 언어 응답 생성(절약형 한 줄 / 일반형 2~4문장), 4개 언어(ko·en·ja·es) 템플릿 × 길이별 3변형. 데모 초기화 후에도 설정 유지
• i18n: ko/en/ja/es 4개 언어에 답변 길이 라벨·힌트·안내 6개 키 추가
• `supabase/functions/ai-proxy/index.ts`: `replyLength` 수용 → 시스템 프롬프트에 `Answer length (concise|normal)` 지시문 삽입, `max_output_tokens` 절약형 256 / 일반형 1200 분기 + 출력 절단에도 동일 적용, 응답에 `replyLength` 포함
• 관련 테스트 `replyLength.test.ts` 12개 추가(정규화·토큰 분기·4개 언어 생성·상태 전환·ai-proxy 정적 검증)

*5) `dist/` 번들 점검*
• `dist/index.html` 1,204B → `/_expo/static/js/web/index-0f7a03c1d416845cb631a570bda3ebe9.js` 참조 확인
• JS 번들 628,244B(286 modules): 새 기능 문구 4개 언어(절약형/일반형/Answer length/節約型/Breve·replyLength·generateDemoReply) 포함, `SERVICE_ROLE_KEY`/`service_role` 문자열 없음
• 폰트 5종(NotoSansKR 10.4MB·Pretendard 6.7MB·Jua 2.1MB·NanumSquareRound 1.1MB·Montserrat 745KB) + B 베이스 배경 730KB 모두 번들에서 참조, favicon 14.5KB, metadata 49B, `dist/` 총 22MB

*6) 미실행 범위*
• 실기기·실브라우저 인터랙션(네이티브 사진 피커, 클립보드 복사, 실제 브라우저 iframe 애니메이션·파일 저장, iOS/Android WebView)은 이 컨테이너에서 직접 확인하지 못해 DOM 통합 테스트(사진 피커·클립보드는 모킹, iframe은 속성·브릿지 핸들러 검증)와 SSR 스모크로 대체했습니다
• Supabase 프로젝트 적용·Edge Function 배포·실제 AI 제공자 호출은 하지 않았습니다(초기비용 0원·결제 미연결)

*확인된 실현 수익 0원 유지* · 검증 기록: `ki-meetup/VERIFICATION.md`, `ki-meetup/verification-log-2026-12-20.txt`
