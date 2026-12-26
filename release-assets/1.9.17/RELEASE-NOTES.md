# AI Usage Badge v1.9.17

## What's new
- Refresh Muse usage from the dashboard with one click. The extension temporarily opens the official settings page in its own visible tab, verifies a fresh weekly reading, returns to the dashboard and closes only its own tab. It does not force return if the user intervenes.
- The visible Radix settings menu is verified through reciprocal ARIA ownership. The reader accepts only an active, visible Settings usage card with one unambiguous percentage.
- Failed checks keep cached data marked stale. No additional host permissions, direct provider API, credential handling or automatic sign-in.

## 한국어
- 대시보드에서 Muse 사용량을 한 번 눌러 확인하면 공식 설정 화면의 실제 주간 한도를 읽고 원래 대시보드로 자동 복귀합니다.
- 사용자가 조작하면 자동 복귀를 중단하며, 실패하면 이전 기록임을 표시합니다.
- 기존 권한 유지. 사용자 대화·계정 정보 외부 전송 없음.

## Verification
- Seven Node regression suites and JavaScript syntax checks passed.
- Live signed-in Chrome: one click, fresh displayed weekly reading and confirmation time, automatic dashboard return, and temporary-tab cleanup verified.
- Install and source package SHA-256 values are supplied in SHA256SUMS.txt.
