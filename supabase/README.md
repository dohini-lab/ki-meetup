# Ki-Meetup Supabase 설계 · 보안 메모 (1차 MVP)

> 상태: **원격 프로젝트 `gjpkdhskhryvtmkncchc` 적용·배포 완료** (2026-12-20).
>  · `schema.sql` 적용: 테이블 6종 · RLS 정책 · 트리거 · RPC · Realtime publication(`messages`·`room_members`·`rooms`) · Storage 비공개 버킷 3종
>  · Auth: 익명 로그인(`external_anonymous_users_enabled`) 활성화 — 회원가입 벽 없이 JWT 세션으로 참여
>  · Edge Function 배포: `redeem-invite`(v4, ACTIVE) · `ai-proxy`(v3, ACTIVE), `verify_jwt=false`(함수 내부에서 자체 검증), Deno `npm:@supabase/supabase-js@2` import 사용 (2026-12-20 한도 2명(총 3명) 규칙으로 재적용·재배포)
>  · 앱은 `?room=<share_code>`(기본 `kiwi-live`)로 공유 라이브 방에 실시간 연결되며, 오프라인·미설정 시 로컬 데모로 fallback한다.
>  · 유료 과금 연동은 하지 않았다. (초기비용 0원 · 확인된 실현 수익 0원)

## 파일
- `schema.sql` — 테이블(`profiles`, `rooms`, `room_members`, `messages`, `artifacts`, `invites`), 트리거, RPC(`join_shared_room`·`room_pricing_status`·...), RLS 정책, Realtime publication, Storage 버킷 정책
- `functions/ai-proxy/index.ts` — AI 호출 전용 Edge Function (서버 전용 키 · AI 제공자 키는 여기서만 사용)
- `functions/redeem-invite/index.ts` — 초대 URL 수락 Edge Function (사람 입장 / 외부 AI 일회성 토큰 검증)

## 공유 라이브 방 (`join_shared_room`)
- `rooms.share_code`(unique, `^[a-z0-9-]{2,40}$`)로 방을 구분한다. URL은 `/?room=<code>`, 파라미터가 없으면 기본 `kiwi-live`.
- `join_shared_room(p_code text, p_nickname text)` (SECURITY DEFINER, authenticated만 실행):
  1) 방을 먼저 조회하고 기존 human 멤버면 저장된 이름을 유지 2) 새 입장은 `p_nickname`이 비어 있거나 앱 기본값이면 **새 방은 `호스트`, 기존 방은 `참여자`**로 정함 3) 프로필(닉네임) upsert 4) 방이 없으면 생성(방장 = 호출자, 트리거가 방장 멤버 자동 등록) 5) 호출자를 human 멤버로 합류(같은 표시 이름이 있으면 `참여자 2`처럼 번호를 붙임) 6) `room_id` 반환
- 앱의 역할·표시 용어: 방장=**호스트**(`Host`) · 초대된 사람=**참여자**(`Guest`) · 초대된 대화 AI=**AI 게스트**(`AI Guest`). 사용자가 직접 바꾸지 않은 기본 닉네임은 상단 언어 전환 시 현재 언어 값으로 즉시 바뀐다.
- 클라이언트는 입장 후 `messages`·`room_members`·`rooms`를 `postgres_changes`로 구독한다. Realtime RLS를 위해 구독 전에 `realtime.setAuth(access_token)`를 호출한다.
- **호스트 참여자 내보내기**: `kick_room_member(p_room_id, p_member_id)` RPC(SECURITY DEFINER, authenticated만 실행)는 `is_room_owner(p_room_id)`인 방장만 호출할 수 있고, 방장 본인(`is_owner` 또는 호출자 `user_id`)은 `CANNOT_KICK_OWNER`로 차단한 뒤 대상 `room_members` 행을 삭제한다. `room_members` DELETE RLS 정책도 방장이 자기 자신(owner 행)을 제외한 다른 멤버만 삭제하도록 제한했다. `room_members`는 `REPLICA IDENTITY FULL`로 설정해 DELETE 이벤트의 `old`에 `room_id`가 실려 `room_id=eq.<id>` Realtime 필터로 다른 탭·기기에 즉시 반영된다.
- **합방 배경화면 저장**: `update_room_background(p_room_id uuid, p_background jsonb)` RPC(SECURITY DEFINER, authenticated만 실행)는 `is_room_owner(p_room_id)` 인 **호스트만** `rooms.background` 를 갱신하고 갱신된 `public.rooms` 행을 반환한다(→ `rooms` Realtime UPDATE 로 방 안 다른 참여자에게도 전파). `source`(`default`·`custom`) · `fontId`(noto·pretendard·nanum·jua·montserrat) · `brightness`(0.5~1.3) · `overlay`(0~0.7) · `customUri`(작은 `data:image/(png|jpeg|jpg|webp);base64,…` ≤ 200,000자 ≈ 150KB 또는 `http(s)://…`, `blob:`·`file://` 거부)를 검증한다. `fontSize` 는 기기별 설정이라 DB에 저장하지 않는다. 2026-12-20 원격 프로젝트에 적용 완료.
- 실시간 동기화로 추가된 컬럼: `rooms.share_code`, `messages.attachments`(jsonb, 기본 `[]`)

## 핵심 규칙 (앱 `src/domain/pricing.ts`와 동일)
| 항목 | 규칙 |
|---|---|
| 무료 체험 | 사람 1명 + 대화 AI(`dialogue_ai`) 2명(총 3명)까지, `rooms.room_created_at`부터 72시간 |
| 72시간 만료 | 무료 방은 읽기 전용 (`messages` INSERT 트리거 `ROOM_READ_ONLY`) |
| 대화 AI 3명째 | `plan = 'free'`면 차단 (`enforce_dialogue_ai_limit` 트리거, 한도 2명) / 유료 플랜에서만 허용 |
| 도구 AI(`tool_ai`) | 대화 인원 수에서 제외. `credits_per_run`으로 실행 시 크레딧 별도 차감 |
| 실제 결제 | **미연결** — 앱의 구독/크레딧 버튼은 "준비 중" 상태 |

## 보안 분리 구조
1. **클라이언트(Expo 앱)**
   - `.env`에는 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`만 둔다 (`src/lib/supabaseConfig.ts`).
   - 로그인 사용자 JWT로 `anon` 권한 + RLS 안에서만 DB에 접근한다.
   - `SUPABASE_SERVICE_ROLE_KEY` / AI 제공자 키는 앱 번들·저장소·환경변수 어디에도 넣지 않는다.
2. **서버(Edge Function)**
   - `SUPABASE_SERVICE_ROLE_KEY`와 `AI_PROVIDER_API_KEY`는 Supabase Edge Function 시크릿(`supabase secrets set`)으로만 등록한다.
   - `ai-proxy`는 ① 사용자 JWT 검증 ② 방 멤버 확인 ③ 72시간 만료 확인 ④ 대화 AI 2명 한도 확인 ⑤ 도구 AI 크레딧 확인 ⑥ 입력 6,000토큰·출력 1,200토큰 하드캡 ⑦ 최근 15메시지 + 이전 요약(300토큰) 컨텍스트 컷 ⑧ Rate Limit 순으로 검사한 뒤 AI를 호출한다.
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

## 적용 완료 기록 (원격 프로젝트)
```bash
# 1) 스키마 적용 (Management API database/query 로 schema.sql 실행)
# 2) Auth 설정: external_anonymous_users_enabled = true, site_url = https://dohini-lab.github.io/ki-meetup/
# 3) 함수 배포 (Management API functions, verify_jwt=false)
#    · redeem-invite → ACTIVE / v4 (2026-12-20 한도 2명 재배포)
#    · ai-proxy     → ACTIVE / v3 (2026-12-20 한도 2명 재배포)
```
- Edge Function 스모크 테스트: `redeem-invite`(없는 코드) → `404 INVITE_NOT_FOUND`, `ai-proxy`(인증 없음) → `401 AUTH_REQUIRED`, `ai-proxy`(로그인했지만 대상이 human 멤버) → `404 AI_MEMBER_NOT_FOUND`.
- `ai-proxy`는 `credit_wallets` 테이블과 `spend_credits(p_user_id, p_credits)` RPC를 참조한다.
> 크레딧 기능은 아직 결제 연동 전이므로 해당 테이블/RPC는 유료 단계에서 추가한다. (AI 제공자 키 미설정 시 `503 AI_NOT_CONFIGURED` 반환)
