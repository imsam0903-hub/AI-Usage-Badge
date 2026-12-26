# Privacy Policy / 개인정보처리방침

*Last updated / 최종 수정일: 2026-11-27 (v1.9.4)*

---

## English

**AI Usage Badge** is a local-first Chrome extension designed to help you monitor your remaining AI usage limits directly in your browser without sending any data to external servers.

### 1. Zero External Data Transmission
- The extension does **not** operate any developer backend, analytics service, telemetry endpoint, or remote logging server.
- Its Content Security Policy enforces `connect-src 'none'` and `script-src 'self'` with no remote executable code.

### 2. What Data Is Read and How
- **Official Usage Pages Only**: When you enable a supported service (`chatgpt.com`, `gemini.google.com`, `claude.ai`, `muse.ai`) and grant optional host permission, the extension reads only the usage percentages and reset times rendered in the DOM of that service's official usage/settings page.
- **No Sensitive Credentials**: The extension never collects, reads, or reconstructs authentication tokens, cookies, request headers, passwords, email addresses, or chat/conversation text.
- **Incognito Disabled**: `"incognito": "not_allowed"` is enforced in `manifest.json`.

### 3. Local Browser Storage
All data is stored strictly inside your local Chrome profile with `TRUSTED_CONTEXTS` access level:
- `chrome.storage.local`: Service toggles, custom manually added service names/HTTPS URLs, UI language/theme preferences, notification preferences, and optional 30-day local usage history (`usage-insight-history`, which you can disable or clear anytime in the Dashboard).
- `chrome.storage.session`: Temporary per-tab recovery values and up to 80 recent diagnostic events (`timestamp`, `service`, `stage`, fixed error code, and `duration`). Diagnostics contain **no** account identifiers, tokens, cookies, chat text, or raw server responses, and are cleared when the browser session ends.

### 4. Permissions Explained
- `storage` & `alarms`: Save local preferences/history and schedule optional periodic checks or alert reminders.
- `scripting`: Dynamically register content scripts only for enabled services whose host permission you explicitly granted.
- `notifications` *(optional)*: Display browser alerts when you enable usage threshold or reset notifications.
- Optional Host Permissions (`https://chatgpt.com/*`, `https://gemini.google.com/*`, `https://claude.ai/*`, `https://muse.ai/*`): Requested only for services you turn on.

### 5. User Control & Deletion
- You can disable any service, revoke site permissions in Chrome (`chrome://extensions`), disable 30-day history, clear all stored usage history in the Dashboard, or uninstall the extension at any time to remove all local data.

---

## 한국어

**AI 사용량 배지(AI Usage Badge)**는 외부 서버로 데이터를 전송하지 않고 브라우저 내부에서만 동작하는 로컬 우선(Local-first) Chrome 확장 프로그램입니다.

### 1. 외부 서버 전송 없음
- 본 확장 프로그램은 개발자 서버, 분석(Analytics), 원격 로깅 또는 외부 API 전송 기능을 **일절 포함하지 않습니다**.
- `manifest.json`의 Content Security Policy(`connect-src 'none'`, `script-src 'self'`)를 통해 외부 네트워크 연결 및 원격 코드 실행을 차단합니다.

### 2. 읽는 정보와 방식
- **공식 사용량 화면 DOM만 참조**: 사용자가 특정 서비스(`chatgpt.com`, `gemini.google.com`, `claude.ai`, `muse.ai`) 스위치를 켜고 사이트 권한을 허용한 경우에만, 해당 서비스의 공식 사용량/설정 화면에 렌더링된 잔여율·사용률 및 초기화 시각 텍스트만 읽습니다.
- **민감 정보 미수집**: 인증 토큰, 쿠키, 요청 헤더, 비밀번호, 계정 식별값(이메일 등)이나 대화 내용은 수집·저장하지 않습니다.
- **시크릿 모드 비활성화**: `manifest.json`에 `"incognito": "not_allowed"`가 적용되어 있습니다.

### 3. 브라우저 로컬 저장소 사용
모든 데이터는 사용자 Chrome 프로필 내부에만 저장되며, `TRUSTED_CONTEXTS` 접근 수준으로 보호됩니다.
- `chrome.storage.local`: 서비스 활성화 설정, 사용자가 직접 추가한 서비스 이름 및 HTTPS 주소, 언어·테마·알림 설정, 선택적 30일 사용량 기록(`usage-insight-history`, 대시보드에서 언제든 끄거나 삭제 가능).
- `chrome.storage.session`: 탭·문서별 임시 복구 캐시 및 최근 80개의 오류 진단 이벤트(시각, 서비스명, 단계, 고정 오류 코드, 소요 시간). 진단 기록에는 계정 식별값, 토큰, 쿠키, 대화 내용, 요청 헤더, 원문 응답이 포함되지 않으며 브라우저 종료 시 삭제됩니다.

### 4. 권한 안내
- `storage`, `alarms`: 로컬 설정·기록 저장 및 선택적 주기 확인·알림 예약.
- `scripting`: 사용자가 활성화하고 권한을 허용한 사이트에만 콘텐츠 스크립트를 동적으로 등록.
- `notifications` *(선택)*: 사용자가 임계치·초기화 알림을 켠 경우에만 브라우저 알림 표시.
- 선택적 호스트 권한 (`https://chatgpt.com/*`, `https://gemini.google.com/*`, `https://claude.ai/*`, `https://muse.ai/*`): 사용자가 켠 서비스에 대해서만 요청.

### 5. 사용자 제어 및 삭제
- 사용자는 언제든 대시보드에서 사용 기록 저장을 끄거나 기록을 삭제할 수 있으며, `chrome://extensions`에서 사이트 권한을 철회하거나 확장 프로그램을 제거하여 모든 로컬 데이터를 삭제할 수 있습니다.



### History continuity and backups
The opt-in 30-day local history survives page and extension reloads when the extension ID stays the same. The dashboard includes retained observation groups while computing increments only within a group. A per-service optional single-account setting groups unidentified readings for a user-confirmed single account; disable it when switching accounts. A user-triggered JSON backup contains only usage percentages, observation and reset timestamps, salted group identifiers, and a random local salt; it must be kept private. Restore merges valid observations locally, does not transmit data, and does not overwrite existing observations. Uninstalling or loading under a different extension ID requires a manual backup and restore.
