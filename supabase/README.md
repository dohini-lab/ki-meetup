# Ki-Meetup Supabase 설계 · 보안 메모 (1차 MVP)

> 상태: **설계/스키마 반영 단계**. 앱은 지금 로컬 데모 상태(`src/domain/mockData.ts`)로 모든 화면이 동작하며,
> Supabase 프로젝트 생성·유료 과금 연동은 하지 않았다. (초기비용 0원 · 확인된 실현 수익 0원)

## 파일
- `schema.sql` — 테이블(`profiles`, `rooms`, `room_members`, `messages`, `artifacts`, `invites`), 트리거, RPC, RLS 정책, Storage 버킷 정책
- `functions/ai-proxy/index.ts` — AI 호출 전용 Edge Function (service_role · AI 제공자 키는 여기서만 사용)
- `functions/redeem-invite/index.ts` — 초대 URL 수락 Edge Function (사람 입장 / 외부 AI 일회성 토큰 검증)

## 핵심 규칙 (앱 `src/domain/pricing.ts`와 동일)
| 항목 | 규칙 |
|---|---|
| 무료 체험 | 대화 AI(`dialogue_ai`) 3명까지, `rooms.room_created_at`부터 72시간 |
| 72시간 만료 | 무료 방은 읽기 전용 (`messages` INSERT 트리거 `ROOM_READ_ONLY`) |
| 대화 AI 4명째 | `plan = 'free'`면 차단 (`enforce_dialogue_ai_limit` 트리거) / 유료 플랜에서만 허용 |
| 도구 AI(`tool_ai`) | 대화 인원 수에서 제외. `credits_per_run`으로 실행 시 크레딧 별도 차감 |
| 실제 결제 | **미연결** — 앱의 구독/크레딧 버튼은 "준비 중" 상태 |

## 보안 분리 구조
1. **클라이언트(Expo 앱)**
   - `.env`에는 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`만 둔다 (`src/lib/supabaseConfig.ts`).
   - 로그인 사용자 JWT로 `anon` 권한 + RLS 안에서만 DB에 접근한다.
   - `SUPABASE_SERVICE_ROLE_KEY` / AI 제공자 키는 앱 번들·저장소·환경변수 어디에도 넣지 않는다.
2. **서버(Edge Function)**
   - `SUPABASE_SERVICE_ROLE_KEY`와 `AI_PROVIDER_API_KEY`는 Supabase Edge Function 시크릿(`supabase secrets set`)으로만 등록한다.
   - `ai-proxy`는 ① 사용자 JWT 검증 ② 방 멤버 확인 ③ 72시간 만료 확인 ④ 대화 AI 3명 한도 확인 ⑤ 도구 AI 크레딧 확인 ⑥ 입력 6,000토큰·출력 1,200토큰 하드캡 ⑦ 최근 15메시지 + 이전 요약(300토큰) 컨텍스트 컷 ⑧ Rate Limit 순으로 검사한 뒤 AI를 호출한다.
   - `redeem-invite`는 초대 토큰을 SHA-256 해시로 비교하고, 폐기·만료·사용 횟수·대화 AI 한도를 확인한 뒤에만 멤버를 추가한다.
3. **RLS**
   - 모든 테이블 RLS 활성화, `anon` 역할 권한 회수.
   - `invites`는 방장만 조회 가능(토큰 해시가 손님에게 노출되지 않음). 손님 입장은 Edge Function(service_role) 경유.
   - `messages` INSERT는 “그 방의 human 멤버 본인”만 가능하고, AI 메시지는 Edge Function만 기록한다.
4. **결과물 샌드박스**
   - `artifacts.code`(HTML)는 앱에서 직접 실행하지 않는다.
   - 웹: `<iframe sandbox="allow-scripts" srcdoc=...>` (allow-same-origin 없음) + HTML 내부 CSP `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:`
   - 네이티브: `react-native-webview` `originWhitelist=['about:blank','data:text/html']`, `allowFileAccess={false}`, `domStorageEnabled={false}`
   - 결과물 → 앱 브릿지는 `ready` · `resize` · `saveResult` 3개만 수용한다.

## 적용 순서 (Supabase 프로젝트를 만들 때)
```bash
# 1) 스키마 적용 (Supabase CLI)
supabase db push            # 또는 psql -f supabase/schema.sql

# 2) Edge Function 시크릿 (서버 전용 · 절대 앱에 넣지 않음)
supabase secrets set AI_PROVIDER_API_KEY=... AI_PROVIDER_URL=... AI_MODEL=...

# 3) 함수 배포
supabase functions deploy ai-proxy
supabase functions deploy redeem-invite
```
> `ai-proxy`는 `credit_wallets` 테이블과 `spend_credits(p_user_id, p_credits)` RPC를 참조한다.
> 크레딧 기능은 아직 결제 연동 전이므로 해당 테이블/RPC는 유료 단계에서 추가한다.
