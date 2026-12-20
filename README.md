# Ki-Meetup — 1차 MVP (Expo + React Native + TypeScript)

> 사람과 AI가 한 방에서 대화하고, 만든 결과물(IT 미니 앱)을 그 자리에서 바로 실행하는 합방 앱.
> **1차 MVP · Supabase 실시간 연동(공유 라이브 방) · 오프라인/데모 fallback · 실제 결제/과금 모듈 미연결 · 초기비용 0원 · 확인된 실현 수익 0원**
>
> 저장소: https://github.com/dohini-lab/ki-meetup (Public)
> 라이브 웹(GitHub Pages): https://dohini-lab.github.io/ki-meetup/
> 공유 라이브 방: https://dohini-lab.github.io/ki-meetup/?room=kiwi-live (파라미터 없이 열어도 기본 `kiwi-live` 방)

## 실시간 라이브 방 (Supabase)
- Supabase 프로젝트 `gjpkdhskhryvtmkncchc` 무료 프로젝트에 `supabase/schema.sql`(테이블 6종 · RLS · 트리거 · RPC · Realtime publication · Storage 버킷)을 적용하고 Edge Function `redeem-invite` · `ai-proxy`를 배포했다.
- 앱은 켜지면 익명 로그인(`signInAnonymously`)으로 JWT 세션을 만들고, `?room=<code>`(기본 `kiwi-live`) 코드로 `join_shared_room` RPC에 들어간다. 방이 없으면 첫 입장자가 방을 만들고(기본 역할·닉네임 **호스트/`Host`**), 이후 입장자는 human 게스트(**참여자/`Guest`**)로 합류한다. 초대된 대화 AI는 **AI 게스트/`AI Guest`**로 표기한다.
- 메시지는 `messages` 테이블에 INSERT되고, `postgres_changes`(messages · room_members · rooms) 구독으로 다른 기기·브라우저에 실시간 반영된다. 새로고침해도 DB에서 다시 읽어 대화가 유지된다.
- 라이브 전송은 **카톡식 낙관적 UI**다: `전송` 즉시 임시 메시지(`clientId`·`pending`)를 로컬에 0ms 로 추가해 말풍선이 바로 뜨고, Supabase insert 응답이 오면 실제 DB 행으로 교체한다(Realtime INSERT 가 먼저 와도 임시 행만 제거해 중복 0건). 실패 시에만 롤백하고 `메시지를 보내지 못했어요` 안내를 4초간 띄운다.
- 방장(호스트)은 **참여자 관리** 모달에서 자기 자신을 제외한 참여자(사람·AI 게스트·도구 AI) 옆의 **내보내기** 버튼(`ko 내보내기 · en Remove · ja 削除 · es Quitar`)으로 유령/중복 참여자를 내보낼 수 있다. `kick_room_member(p_room_id, p_member_id)` RPC가 방장만 실행하도록 검증한 뒤 `room_members`에서 삭제하고, `room_members` Realtime DELETE(`REPLICA IDENTITY FULL`)로 다른 탭·기기의 참여자 목록에서도 즉시 사라진다.
- 호스트가 바꾼 **합방 배경화면**(사진 · 폰트 · 밝기 · 오버레이)은 `update_room_background` RPC(SECURITY DEFINER · 방장만)로 `rooms.background` 에 저장된다. 사진은 16:9 가운데 크롭 후 1280×720 JPEG data URL(200,000자 ≈ 150KB 이하)로 압축해 저장하고, `↻` 가벼운 새로고침·전체 재접속 후에도 DB에서 복원되며 `rooms` Realtime UPDATE로 방 안 다른 참여자에게 즉시 동기화된다. 글씨 크기(`fontSize`)는 기기별 설정이라 `localStorage` 로만 유지한다.
- 상단 헤더에는 standalone PWA(홈 화면 추가)에서도 쓸 수 있는 **`↻` 새로고침 버튼**(34×34px, 좁은 폭 32×32px · 최소 32px 터치 영역)이 있다. 누르면 스피너(`ActivityIndicator`)가 돌고 완료되면 1초간 `✓ 새로고침 완료` 토스트가 뜨며, 홈 당겨서 새로고침 인디케이터에도 같은 스피너가 돈다. 라이브 모드에서는 `refreshLive()`로 스냅샷만 다시 읽고, 비라이브/실패 시에만 `window.location.reload()`로 fallback 한다.
- `Home` 탭에 있는 동안 다른 사람·AI가 새 메시지를 보내면 카톡처럼 화면 상단에 **`💬 {보낸사람}: {미리보기}` 배너**가 약 3.5초간 뜨고, `Meetup` 탭 버튼에는 읽지 않은 메시지 숫자 배지가 붙는다. 배너를 탭하면 즉시 `Meetup` 탭으로 이동하며 배너·배지가 읽음 처리된다(`HYDRATE_LIVE` 초기 로딩·새로고침 스냅샷과 내가 보낸 메시지는 제외).
- `Meetup` 입력창 툴바는 5개 버튼(답변 길이 `일반/절약` · 감정 · `@멘션` · 사진 · 파일)만 둔다. (iOS 웹앱에서 결과가 비어 끝나는 문제가 있어 🎤 마이크 버튼은 제거함 · 자판 아래 🎤 받아쓰기 사용)
- **동영상·파일 첨부**: 📎 파일(또는 📷 사진 — 사진/동영상 선택)에서 `.mp4` · `.mov` · `.webm` 등 동영상과 일반 파일을 고르면(동영상·파일 최대 **50MB**) 라이브 방은 Supabase Storage **`room-files`** 버킷 `{room_id}/{uuid}/{filename}` 에 먼저 업로드한 뒤 서명 URL(1년)과 `storagePath` 로 메시지를 저장해 Realtime 으로 다른 참여자에게 전파한다. 말풍선에는 **인라인 `<video controls playsInline preload="metadata">` 플레이어**(9:16 세로 236×420 · 16:9 가로 280×158 반응형 박스)와 파일명·`⬇ 다운로드` 버튼이 바로 뜨고, 일반 파일도 카드를 탭해 다운로드/열기할 수 있다. `room-files` 키는 ASCII만 허용하므로 한글 파일명은 Storage 키에서 `file.<확장자>` 로 바꾸고 원본 이름은 첨부 메타·다운로드 파일명에 그대로 유지한다. 데모 모드에서는 `blob:` objectURL 미리보기로 동영상 재생·파일 열기를 지원한다.
- **iOS 홈 화면 웹앱(PWA) 노치 상단바 고정**: `public/index.html` + `App.tsx` 에서 `html, body, #root` 를 `position: fixed; inset: 0; overflow: hidden` 으로 못 박고 `app_bar` 에 `padding-top: max(env(safe-area-inset-top, 0px), constant(safe-area-inset-top, 0px))` 를 적용한다. `visibilitychange`·`pageshow`·`focus` 뿐 아니라 `visualViewport` `resize`/`scroll` 에서도 `window.scrollTo(0, 0)` 으로 원복해 자판이 열렸다 닫힐 때 뷰포트가 밀려 헤더가 노치 뒤로 말려 들어가지 않게 한다(`src/lib/viewportLock.ts`).
- 클라이언트에는 공개 URL과 공개 **anon(publishable) 키**만 있다 (`src/lib/supabaseConfig.ts`의 공개 기본값, 필요 시 `EXPO_PUBLIC_*` 빌드 env로 덮어쓰기). 서버 전용 키는 Edge Function에만 있다.
- 네트워크가 없거나 연결에 실패하면 기존 로컬 데모 상태로 안전하게 동작한다. 강제 데모는 `?demo=1`, 다른 방은 `?room=my-room`.
- 72시간 무료 체험 규칙은 실제 DB 트리거(`ROOM_READ_ONLY`)로도 강제된다. 공유 라이브 방도 개설 시각(`room_created_at`)부터 72시간 뒤 읽기 전용이 된다.

## 실행
```bash
cd ki-meetup
npm install
npm run web          # 웹 프리뷰 (Expo)
npm run android      # Android (Expo Go / 개발 빌드)
npm run ios          # iOS (macOS 필요)
npm run typecheck    # tsc --noEmit
npm test             # vitest run (닉네임 20pt · 72시간 · AI 게스트 2명(총 3명) · 멘션 · 번역 · i18n · 답변 길이 · 통합 시나리오)
npm run export:web   # 정적 웹 번들 (expo export --platform web → dist/)
# 메모리 제약 컨테이너에서는 워커 수를 제한: npx expo export --platform web --max-workers 1
```
검증 기록: `VERIFICATION.md` · `verification-log-2026-12-20.txt`
`EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`가 비어 있어도 로컬 데모 상태로 모든 화면이 동작한다 (`.env.example` 참고).

## 구현 화면 · 기능 (확정 스펙 체크리스트)
| 스펙 | 구현 위치 |
|---|---|
| **B 시안 방송형 합방 UI** — `Ki-Meetup · LIVE` 상단 배지, 사람+AI 프로필 구분, 텍스트 레이어 분리형 배경 | `src/components/BroadcastStage.tsx` (글자 없는 B 베이스 `assets/backgrounds/collab-bg-b-base.png` + 제목·자막 텍스트 레이어 분리 합성), `src/components/ParticipantStrip.tsx`, `src/components/MessageBubble.tsx` |
| **2탭 분리 (1번 🏠 Home · 2번 💬 Meetup)** — 상단 앱바 아래 탭 바. Home 탭: 방송 스테이지·배경/폰트·무료 체험 타이머·방 제목/초대·실시간 번역 스위치·참여자 스트립(채팅 없음). Meetup 탭: 상단 고정 공유 IT 결과물 창(`바로 실행`, 접기/펼치기) + 메시지 스크롤 영역·하단 입력창으로 이루어진 독립 채팅창(스테이지·타이머·참여자 없음) | `src/screens/MainScreen.tsx` (`MainTab`, `tab_home`/`tab_chat`, `artifact_window`), `src/i18n/locales.ts` (`tabHome`·`tabChat`·`goToChat`·`artifactWindow*`) · **스와이프 탭 전환**: 수평 이동이 18px를 넘고 가로 이동이 세로의 1.5배를 넘을 때(`|dx| > 18` && `|dx| > |dy| * 1.5`) 왼쪽으로 밀면 Meetup, 오른쪽으로 밀면 Home (`resolveSwipeTab`) — 웹 DOM 터치 리스너는 모두 `{ passive: true }`, `tab_content`·`home_tab`·`chat_message_list` 에 `touch-action: pan-y`(세로 스크롤은 브라우저에 맡김), `ParticipantStrip`·Composer 가로 스크롤 영역은 제외 |
| **방 제목 편집** — 기본 방 제목 `Ki-Meetup`, 메인 화면 방 제목 옆 ✏️ 버튼으로 바로 수정·저장 (1~80자·빈 제목 차단, 데모 초기화 시 유지) | `src/screens/MainScreen.tsx`, `src/state/RoomContext.tsx` (`SET_ROOM_TITLE`), `src/domain/mockData.ts`, `src/i18n/locales.ts` |
| **4개 언어 i18n** (ko·en·ja·es 즉시 전환) + **실시간 번역 토글 UI** | `src/i18n/locales.ts`, `src/i18n/index.tsx`, `src/domain/translation.ts`, `src/components/MessageBubble.tsx` (토글 OFF 기본, ON이면 원문+번역 동시 표시·캐시·없으면 원문만) |
| **닉네임 가중치 20포인트 검증기** (한글 2pt·영문/숫자 1pt·최소 2pt·실시간 잔여 포인트) + **프로필 편집** (닉네임·아바타 프로필 설정) | `src/domain/nickname.ts`, `src/modals/ProfileEditModal.tsx` |
| **아바타 프로필 설정** — 데모 이모지 제거, 기본 실루엣(+ 배지) 아바타, 갤러리 1:1 사진 선택·기본 복원, 테두리 컬러 링 6종(헤더·참여자·말풍선 실시간 반영) | `src/components/Avatar.tsx`, `src/domain/avatar.ts`, `src/modals/ProfileEditModal.tsx` |
| **합방 배경화면 편집 · DB 저장·동기화** (기본 B 시안 + 사용자 사진 선택 + 기본 복원 + SIL OFL 1.1 폰트 5종) — 호스트 변경은 `rooms.background` 에 저장되어 새로고침·재접속 후에도 유지되고 다른 참여자에게 실시간 반영. 큰 사진은 16:9 JPEG(1280×720 → 960 → 720, ≤150KB)로 비동기 압축(스피너)하며 원본 `blob:` URI는 상태에 넣지 않음 | `src/modals/BackgroundEditModal.tsx`, `src/domain/background.ts`, `src/lib/backgroundImage.ts`, `src/lib/liveRoom.ts` (`updateRoomBackground`), `src/state/RoomContext.tsx`, `supabase/schema.sql` (`update_room_background`), `src/domain/fonts.ts`, `src/components/BroadcastStage.tsx`, `src/modals/LicenseModal.tsx` |
| **글씨 크기 4단계** (1단계 14px · 2단계 16px · 3단계 18px · 4단계 20px, 배율 1.0·1.14·1.29·1.43) — `⚙️` 설정 모달 상단(일반 설정)과 배경/폰트 모달의 선택 칩(버튼 글자 자체도 14/16/18/20px), 채팅 말풍선 본문·번역·입력창·방송 스테이지 문구에 즉시 반영, `localStorage`(`kimeetup.fontSize`)로 새로고침 유지 | `src/components/FontSizePicker.tsx`, `src/domain/fonts.ts` (`FONT_SIZE_OPTIONS`·`FONT_SIZE_SCALES`·`scaleFontSize`), `src/domain/types.ts` (`FontSizeOption`·`BackgroundSettings.fontSize`), `src/components/MessageBubble.tsx`, `src/components/Composer.tsx`, `src/components/BroadcastStage.tsx`, `src/modals/SettingsModal.tsx`, `src/modals/BackgroundEditModal.tsx`, `src/lib/fontSizeStorage.ts`, `src/state/RoomContext.tsx` |
| **URL 초대 링크 생성·입장 모달** (사람 링크 = 실제 라이브 URL `?room={shareCode}` + 외부 AI 일회성 토큰 URL + 입장 시뮬레이션) | `src/modals/InviteModal.tsx`, `src/domain/invite.ts` |
| **`@멘션` 자동완성 · 6종 감정 칩 · IT 결과물 샌드박스 `바로 실행` 미리보기 카드** | `src/domain/mentions.ts`, `src/domain/emotions.ts`, `src/components/Composer.tsx`, `src/components/MessageBubble.tsx` (ArtifactCard), `src/modals/SandboxModal.tsx`, `src/components/SandboxFrame.web.tsx` / `SandboxFrame.tsx`, `src/modals/FileModal.tsx` |
| **요금·72시간 카운팅 UI** (`room_created_at` 기준, 사람 1명 + AI 게스트 2명(총 3명)까지 무료 / AI 게스트 3명째부터 유료 안내, 도구 AI 인원 제외·별도 크레딧, 결제 미연결) | `src/domain/pricing.ts`, `src/components/PricingBanner.tsx`, `src/modals/PricingModal.tsx`, `src/modals/MembersModal.tsx` |
| **답변 길이 선택 (절약형 / 일반형)** — 입력창 상단 토글 + 설정에서 선택, 로컬 데모 응답을 선택한 길이로 생성, `ai-proxy` 응답 길이 지시문·`max_output_tokens` 분기(절약형 256 / 일반형 1200) | `src/domain/replyLength.ts`, `src/components/Composer.tsx`, `src/modals/SettingsModal.tsx`, `src/state/RoomContext.tsx`, `supabase/functions/ai-proxy/index.ts` |
| **Supabase 실시간 연동** (익명 로그인 · 공유 라이브 방 `?room=` · Realtime `postgres_changes` · 새로고침 유지 · 오프라인 데모 fallback) | `src/lib/supabaseConfig.ts`, `src/lib/liveRoom.ts`, `src/state/RoomContext.tsx` (`HYDRATE_LIVE`·`UPSERT_MESSAGE`·`SYNC_MEMBERS`·`SYNC_ROOM_ROW`) |
| **채팅 동영상·파일 업로드 · 인라인 재생** — `.mp4`·`.mov`·`.webm` 등 동영상과 일반 파일(최대 50MB)을 Supabase Storage `room-files`(`{room_id}/{uuid}/{filename}` · 방 멤버 RLS · 비공개·서명 URL 1년)에 업로드해 `MessageAttachment(kind:'video'|'file', storagePath, uri)` 로 저장·Realtime 전파. 말풍선에 인라인 `<video controls playsInline preload="metadata">` 반응형 박스(9:16 236×420 · 16:9 280×158) + 파일명 + `⬇ 다운로드`, 일반 파일 카드 탭 다운로드/열기, 데모 모드 `blob:` 미리보기. 한글 파일명은 ASCII Storage 키로 변환(`file.<확장자>`), 서명 URL 만료 시 `storagePath` 로 재발급 | `src/domain/attachments.ts`, `src/domain/types.ts`, `src/lib/attachFile.web.ts`, `src/lib/attachFile.ts`, `src/lib/liveRoom.ts` (`uploadRoomFile`·`resolveAttachmentUrl`·`deleteRoomFile`·`sanitizeAttachments`), `src/components/Composer.tsx`, `src/components/MessageBubble.tsx` (`VideoAttachmentCard`·`FileAttachmentCard`), `src/state/RoomContext.tsx`, `supabase/schema.sql` (`room-files` 버킷 · `room_files_member` 정책) |
| **iOS 홈 화면 웹앱(PWA) 노치 상단바 고정 보강** — `html, body, #root` `position: fixed; inset: 0; overflow: hidden` + `overscroll-behavior: none`, `app_bar` `padding-top: max(env(safe-area-inset-top, 0px), constant(safe-area-inset-top, 0px))`, `visualViewport` `resize`/`scroll`·`visibilitychange`·`pageshow`·`focus` 시 `window.scrollTo(0, 0)` 원복 | `public/index.html`, `App.tsx`, `src/lib/viewportLock.ts`, `src/screens/__tests__/PwaSafeArea.integration.test.tsx`, `src/lib/__tests__/viewportLock.test.ts` |
| **호스트 참여자 내보내기** (방장 본인 제외 참여자·AI 옆 `내보내기` 버튼 → `kick_room_member` RPC · RLS · Realtime 즉시 반영) | `src/modals/MembersModal.tsx`, `src/lib/liveRoom.ts` (`kickMember`), `src/state/RoomContext.tsx` (`canRemoveMember`), `supabase/schema.sql` (`kick_room_member`, `room_members` DELETE 정책, `REPLICA IDENTITY FULL`) |
| **헤더 ↻ 새로고침** (standalone PWA용) | `src/screens/MainScreen.tsx` (`reloadPage`, `RefreshButton`), `src/i18n/locales.ts` |
| **🔔 상단 새 채팅 배너 · Meetup 탭 읽지 않은 배지** — 홈 탭에서 상대(다른 사람·AI)의 새 메시지 도착 시 `💬 {보낸사람}: {미리보기}` 배너 3.5초 + `Meetup` 탭 숫자 배지(`9+` 상한), 배너 탭/Meetup 진입 시 읽음 처리, `HYDRATE_LIVE`·내 메시지 제외 | `src/screens/MainScreen.tsx` (`new_chat_banner`, `tab_chat_unread_badge`, `NEW_CHAT_BANNER_MS`), `src/state/RoomContext.tsx` (`lastIncoming`, `incomingPreviewFor`), `src/i18n/locales.ts` (`newMessageBannerA11y`, `unreadMessagesLabel`, `newMessageSenderFallback`) |
| **Supabase 설계/보안** (rooms·room_members·messages·artifacts·invites + RLS, anon key만 클라이언트, 서버 키는 Edge Function 전용) | `supabase/schema.sql`, `supabase/functions/ai-proxy/index.ts`, `supabase/functions/redeem-invite/index.ts`, `supabase/README.md`, `src/lib/supabaseConfig.ts` |

## 폴더 구조
```
ki-meetup/
├── App.tsx · index.ts · app.json · tsconfig.json · package.json
├── assets/
│   ├── backgrounds/   B 베이스(글자 없음) + 4개 언어 완성본(collab-bg-b-{ko,en,ja,es}.png)
│   ├── fonts/         NotoSansKR · Pretendard · NanumSquareRound · Jua · Montserrat (SIL OFL 1.1 원본)
│   └── licenses/      OFL 원문 · Pretendard LICENSE · NAVER 라이선스 원문
├── src/
│   ├── domain/        nickname · pricing · mentions · emotions · translation · fonts · replyLength · invite · mockData · types (+ __tests__)
│   ├── i18n/          locales.ts (ko/en/ja/es) · index.tsx
│   ├── state/         RoomContext.tsx (useReducer 로컬 데모 상태)
│   ├── components/    BroadcastStage · PricingBanner · ParticipantStrip · MessageBubble · Composer · ModalSheet · SandboxFrame(.web)
│   ├── modals/        Invite · ProfileEdit · BackgroundEdit · Pricing · Settings · License · Members · Sandbox · File
│   ├── screens/       MainScreen.tsx
│   └── lib/           supabaseConfig.ts · liveRoom.ts (실시간 라이브 방) · attachFile
└── supabase/          schema.sql · functions/ai-proxy · functions/redeem-invite · README.md (원격 프로젝트 적용·배포 완료)
```

## 폰트 라이선스 (SIL OFL 1.1)
근거 문서: `../work/collab-bg/font-license-evidence.md` (2026-12-20 확인) · 원문: `assets/licenses/`
- **Noto Sans KR** (기본값 · 한·영·일·스) · **Pretendard** (한·영·스) · **NanumSquareRound** (한·영) · **Jua** (한(제목)) · **Montserrat** (영·스)
- 원본 폰트 파일을 수정하지 않고 그대로 번들(Reserved Font Name 준수), 폰트 파일 자체는 판매하지 않음, 앱 내 `설정 > 오픈소스 라이선스`에 저작권·OFL 전문 고지.

## 배포 (GitHub Pages · 무료 호스팅)
- `app.json`의 `expo.experiments.baseUrl = "/ki-meetup"`으로 서브경로 에셋(`/ki-meetup/_expo/...`, `/ki-meetup/assets/...`)을 대응한다.
- `main` 브랜치: 앱 소스. `gh-pages` 브랜치: `dist/` 웹 번들 + `.nojekyll` + SPA용 `404.html`.
- 배포 재빌드: `CI=1 npx expo export --platform web --max-workers 1` → `dist/`에 `index.html` 복사본 `404.html`과 빈 `.nojekyll`을 두고 `gh-pages` 브랜치로 푸시.
- GitHub Pages: `gh-pages` 브랜치 `/ (root)`에서 빌드(legacy) → https://dohini-lab.github.io/ki-meetup/

## 보안 메모
- 클라이언트에는 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`만 사용 (`src/lib/supabaseConfig.ts`).
- `SUPABASE_SERVICE_ROLE_KEY`, `AI_PROVIDER_API_KEY`는 Supabase Edge Function 시크릿으로만 사용 (`supabase/README.md`).
- AI 결과물은 격리 샌드박스(`iframe sandbox="allow-scripts"` + CSP `default-src 'none'` / 네이티브 WebView `originWhitelist` 제한)에서만 실행하며, 브릿지는 `ready` · `resize` · `saveResult`만 허용.
