## 1.9.20

- Show saved observation counts for each quota, plus comparable samples within the current forecast group, regardless of forecast availability.
- Neutral monochrome light/dark dashboard, settings and in-page badge; warning and critical colors remain distinct.

## 1.9.19

- Show all retained provider observations across document changes without joining unrelated account groups; calculate historical increases within each group only, and keep forecasts scoped to the current account group.
- Add optional per-service single-account continuity and local history JSON export and validated non-destructive restore.

# Changelog / 변경 내역

## 1.9.18
- On an explicit in-page Muse refresh, close only an owned newly-opened Settings dialog and collapse the badge after verifying a fresh reading and dialog closure. Never close pre-existing settings or take over after a user interaction.
- Muse 채팅 화면의 배지에서 직접 갱신한 뒤, 이번 조회로 연 설정 창만 닫고 배지를 간결하게 복귀합니다. 기존 설정 또는 사용자 조작은 보존합니다.

## 1.9.17
- Read the verified, visible Settings Usage card using bounded rendered text and the existing strict weekly percentage parser when performing the one-click foreground check.
- 실제 설정의 보이는 사용량 카드에서만 주간 수치를 읽고, 화면 범위·중복 수치·비활성 상태 검사는 유지합니다.

## 1.9.16
- Muse dashboard one-click check: temporary visible tab, verified usage, automatic return and owned-tab cleanup; user interruption cancels return.
- Accept an actually expanded, reciprocal ARIA-linked visible Radix menu even while the trigger reports stale closed state.
- Muse 실제 사용량 1회 클릭 확인 및 기존 대시보드 자동 복귀. 숨김/비활성 UI는 조작하지 않습니다.

> 1.9.12–1.9.16: internal QA candidates, not publicly released.

## 1.9.15
- 백그라운드 탭에서 화면 크기 정보가 없어도 열린 Muse 설정의 주간 사용량을 확인합니다.
- Read weekly usage from open Muse settings when the temporary background tab has no layout boxes.

## 1.9.14
- 대시보드에서 한 번 누르면 기존 탭을 건드리지 않고 임시 비활성 탭에서 Muse 주간 사용량을 확인합니다.
- One dashboard click checks Muse weekly usage in a temporary inactive tab, leaving existing tabs untouched.

## 1.9.13
- Muse 수동 갱신 시 왼쪽 아래 설정 메뉴에서 설정 항목을 여는 동작을 수정했습니다.
- Fixed manual Muse refresh through the bottom-left Settings menu.

## 1.9.12
- 대시보드에서 직접 갱신할 때만 현재 창의 Muse 탭을 열거나 활성화합니다. 실제 주간 사용량 확인 결과와 로그인·재시도 안내를 상단에 표시합니다. 권한은 그대로입니다.
- Manual dashboard refresh opens or activates Muse in the same window and reports the actual weekly reading outcome, sign-in guidance or retry instructions at the top. Permissions are unchanged.

## 1.9.11
- 영어 확장 프로그램 이름에 ChatGPT, Gemini, Claude를 명시했습니다. Muse 지원, 한국어 이름, 접근 권한은 그대로입니다.

## 1.9.10
- 확장 프로그램 기본 메타데이터를 영어로 지정하고 영어·한국어 설명에 실제 내장 지원 서비스 4종을 표시했습니다.
- 대시보드 조회 응답이 오지 않아도 시간 초과를 표시하고 갱신 버튼을 복구합니다. 탭에 갱신을 요청한 것과 실제 사용량 갱신을 구분합니다.
- 설정의 탭 상태 확인과 페이지 배지의 초기 연결에도 응답 대기 제한을 추가했습니다. 접근 권한은 변경하지 않았습니다.

## 1.9.9 전체 AI 초기화 시각(`resetAt`) 통합 파싱
- Gemini(`오후 11:20`, `12월 8일 오후 5:20`, `Resets at 11:20 PM`), Claude(`목요일 오전 10:00`, `Resets Thu 10:00 AM`, `3시간 12분 후 재설정`), Muse(`12월 13일`, 주간 초기화 문구), ChatGPT 모두 공통 초기화 시각 파서를 적용해 실제 타임스탬프(`resetAt`)를 추출하도록 개선했습니다.
- 이제 Gemini·Claude·Muse에서도 대시보드 상단 카드에 `초기화 · ... (남은 시간)`이 표시되고, 세션 한도 소진 예측의 초기화 전/후 판별과 제한 예상 구간 타임라인이 ChatGPT와 동일하게 동작합니다.


## 1.9.8 다크모드 배지·툴팁·히트맵 시인성 개선
- 다크모드 페이지 배지 게이지의 배경(`#141917`), 외곽선(`rgba(255,255,255,0.28)`), 잔여 트랙(`rgba(255,255,255,0.14)`), 주간/세션 게이지 색상(`#34d399`, `#60a5fa`)의 명암비를 대폭 높이고 링 두께를 소폭 키워 어두운 배경에서도 사용률과 잔여 구간이 또렷하게 구분되도록 개선했습니다.
- 다크모드 툴팁(`.tip`)과 상세 패널(`.usage-panel`)에 경계선과 그림자를 보강해 어두운 웹페이지 배경과 자연스럽게 분리되도록 수정했습니다.
- 대시보드 다크모드 히트맵 2단계 셀(`level-2`) 글자 대비를 개선했습니다.


## 1.9.7 사용량 대시보드 확인 오류 수정 및 UI/UX 개선
- 대시보드에서 직접 현재 서비스 사용량을 조회할 수 있는 **지금 갱신** 버튼과 **사용량 화면 열기** 바로가기를 추가했습니다.
- 대시보드가 사이트 접근 권한(`optional_host_permissions`)을 확인하도록 수정하여, 권한이 없는 서비스는 배너에서 1클릭으로 허용할 수 있습니다.
- 직접 추가한 수동 서비스도 대시보드 탭에 표시되고 잔여 사용량을 바로 수정할 수 있습니다.
- `language.js`의 `observations` 키 충돌로 일별 히트맵 하단에 숫자 없이 `"저장된 관측 수"`만 표시되던 버그를 수정했습니다.
- 서비스 탭에 상태 점과 현재 사용률 배지를 추가하여 클릭 없이 전체 서비스 현황을 한눈에 파악할 수 있습니다.
- 사용률 구간별 시맨틱 색상(정상·주의·임박), 남은 사용량(%), 상대 시간(확인 경과·초기화 남은 시간), 요일 정렬 7열 히트맵 + 범례, 시간대 차트 빈 상태 안내, 최근 조회 진단 배너, 모던 토글 스위치 및 라이트/다크 테마 가독성을 개선했습니다.


## 1.9.6 사용량 분석 수정
- 세션은 최근 1시간, 주간은 최근 24시간의 실측값으로 분석합니다. 같은 주기에 5분 이상 걸친 관측과 한 번 이상의 증가가 필요합니다.
- 시간대 그래프는 증가를 확인한 시각을 기준으로 합니다. 긴 공백이 여러 시간대에 걸치면 증가량을 특정 시간에 배정하지 않습니다. Muse는 주간 관측값을 사용합니다.
- 계정을 확인할 수 없는 페이지의 이력은 문서별로 구분합니다. 기록 형식은 하위 호환되며 설정 및 기존 기록을 그대로 사용합니다.


All notable changes to **AI Usage Badge** are documented in this file.

---

## 1.9.5 배지 표시 복구
- 사이트 접근을 허용하고 서비스를 켠 경우, 이미 열린 탭에도 배지를 연결합니다. 같은 문서에서는 한 번만 초기화합니다.
- ChatGPT·Gemini에서 프로필이나 도구 모음 자리를 찾지 못하면 상단의 빈 공간을 확인합니다. 사용량을 읽기 전에 배지 위치부터 정합니다.
- 설치된 확장의 동일한 경로에서 업데이트하면 기존 설정과 기록을 계속 사용합니다. 원복은 백업한 1.9.4 파일로 되돌린 뒤 확장 프로그램을 다시 로드합니다.
- 검증 A/B 통과. Chromium 실행 환경의 소켓 제한으로 실제 브라우저(C), 로그인 계정(D), 장시간 사용(E)은 미검증입니다.

## [1.9.4] - 2026-11-27

### English — Retrieval Stability & Diagnostics Update

- **ChatGPT Official Usage Page Reader**
  - Removed direct calls to the private `/backend-api/wham/usage` endpoint that previously caused HTTP `401` errors.
  - Now reads only the values rendered on the official usage settings page (`/settings/usage?tab=overview`) without collecting tokens, cookies, reconstructing auth headers, or bypassing security controls.
  - Clarified in the badge description that ChatGPT's official usage screen reflects shared limits across Work, Codex, Workspace Agents, and Excel rather than standard chat message limits.
- **Tab & Session Recovery**
  - Reads directly from an already-open usage page when available; otherwise opens an inactive lookup tab when needed, limiting duplicate lookups per service and window.
  - Preserves user-activated lookup tabs instead of auto-closing them; tabs navigated to a different domain remain open safely.
  - Stores valid readings per tab/document in `chrome.storage.session` so values survive service worker restarts on the same document.
  - On partial success or failure, retains each limit's previous reading and actual measurement timestamp as a previous record; discards values older than 24 hours or past their reset time. Never logs cached values as new measurements.
- **Account & Document Isolation**
  - Prevents resetting values when profile buttons temporarily disappear or UI labels change.
  - Isolates recovery caches on explicit email/account path changes, logout detection, or document replacement without reusing caches across new documents/tabs when no reliable account identifier is present.
- **Refresh Cadence & Retry Backoff**
  - ~5-minute automatic refresh for visible tabs, with `1m -> 2m -> 5m` retry backoff on failure when visible.
  - Muse maintains automatic lookup when its settings page is open and manual settings opening on user request.
  - Post-response refresh respects automatic lookup cooldowns; manual `Refresh now` bypasses normal cache and auto-refresh limits (queuing one follow-up lookup if a request is already in flight without force-canceling or duplicating).
- **Parser & Diagnostics**
  - Preserved existing Gemini/Claude parsers with shared error recovery; improved Muse explicit usage/remaining text parsing without estimating missing numbers.
  - Added **Usage Error Diagnostics** (`사용량 오류 진단`) in the popup footer with TXT export, storing up to 80 session events (timestamp, service, stage, fixed error code, duration) with zero account identifiers, tokens, cookies, chat text, headers, or raw responses.
- **Permissions**
  - No permission changes: `storage`, `alarms`, `scripting`, optional `notifications`, and optional access to the 4 built-in AI sites only.

### 한국어 — 조회 안정성 개선 및 진단 기능 추가

- **ChatGPT 공식 사용량 화면 조회 전환**
  - 기존 HTTP `401` 오류를 일으키던 비공개 `/backend-api/wham/usage` 직접 호출을 제거했습니다.
  - 공식 설정 사용량 화면(`/settings/usage?tab=overview`)에 렌더링된 수치만 읽으며, 토큰·쿠키 수집, 인증 헤더 재구성, 보안 우회를 수행하지 않습니다.
  - ChatGPT 공식 설정 화면의 한도가 일반 Chat 메시지 한도가 아닌 Work·Codex·워크스페이스 에이전트·Excel 공유 사용 한도임을 배지 설명에 명시했습니다.
- **탭 조회 및 세션 복구 개선**
  - 현재 사용량 페이지가 열려 있으면 해당 문서에서 직접 읽고, 다른 페이지에서는 필요 시 비활성 조회 탭을 열며 동일 서비스·창의 중복 조회를 제한합니다.
  - 사용자가 활성화한 조회 탭이나 다른 도메인으로 이동한 탭은 자동 종료하지 않습니다.
  - 정상 수치를 `chrome.storage.session`에 탭·문서별로 보관하여 서비스 워커 재시작 후에도 동일 문서에서 복구합니다.
  - 실패 또는 부분 성공 시 각 한도별 기존 수치와 실제 측정 시각을 이전 기록으로 유지하며, 초기화 시각이 지났거나 24시간 이상 지난 값은 현재 배지 수치로 사용하지 않습니다.
- **계정 및 문서 격리**
  - 프로필 버튼이 일시적으로 사라지거나 UI 문구가 바뀌어도 값을 초기화하지 않습니다.
  - 명시적인 이메일/계정 경로 변경, 로그아웃 감지, 문서 교체 시 복구 캐시를 분리하며, 확실한 계정 구분값이 없으면 새 문서·다른 탭에 캐시를 재사용하지 않습니다.
- **자동 갱신 주기 및 재시도 정책**
  - 가시 탭 일반 자동 갱신 약 5분, 실패 시 `1분 → 2분 → 5분` 간격 재시도(뷰가 보이는 경우)를 적용했습니다.
  - Muse는 설정 화면이 열려 있을 때 자동 조회하며, 사용자 요청 시 기존 수동 설정 열기 방식을 유지합니다.
  - 답변 종료 후 갱신은 자동 조회 간격 제한을 따르며, 사용자 수동 갱신(`지금 갱신`)은 정상 캐시·자동 제한을 건너뜁니다(진행 중 클릭 시 완료 후 1회 추가 조회).
- **파서 및 오류 진단**
  - Gemini/Claude 기존 파서를 유지하고 공통 오류 복구를 적용했으며, Muse의 명시적 사용률·잔여율 문구 처리를 개선했습니다(숫자 미표시 시 추정하지 않음).
  - 팝업 하단에 **사용량 오류 진단** 패널 및 TXT 내보내기를 추가했습니다. 브라우저 세션에 최근 80개 이벤트(시각·서비스·단계·고정 오류 코드·소요 시간)만 저장하며 민감 정보는 포함하지 않습니다.
- **권한**
  - 권한 변경 없음: `storage`, `alarms`, `scripting`, 선택 `notifications`, 기존 4개 사이트 선택 접근만 사용합니다.

---

## [1.9.3] - Baseline

- Initial baseline from `AI-Usage-Badge.zip` (Manifest V3) featuring floating usage badges, 9 UI languages, local usage dashboard (30-day history, forecast, heatmap, hourly chart), optional threshold/reset/reminder notifications, and custom manual service entries.

