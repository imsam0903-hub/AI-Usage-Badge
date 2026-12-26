# AI Usage Badge (v1.9.6)

## 1.9.6 사용량 분석 수정
- 세션은 최근 1시간, 주간은 최근 24시간의 실측값으로 분석합니다. 같은 주기에 5분 이상 걸친 관측과 한 번 이상의 증가가 필요합니다.
- 시간대 그래프는 증가를 확인한 시각을 기준으로 합니다. 긴 공백이 여러 시간대에 걸치면 증가량을 특정 시간에 배정하지 않습니다. Muse는 주간 관측값을 사용합니다.
- 계정을 확인할 수 없는 페이지의 이력은 문서별로 구분합니다. 기록 형식은 하위 호환되며 설정 및 기존 기록을 그대로 사용합니다.


> **Check your AI usage limits and last check times at a glance — 100% local in your browser.**

[한국어 설명서 (Korean README)](./README_KO.md) · [Changelog](./CHANGELOG.md) · [Privacy Policy](./PRIVACY.md) · [MIT License](./LICENSE) · [Homepage (GitHub Pages)](./docs/index.html)

---

## Overview

**AI Usage Badge** is a Manifest V3 Chrome extension that displays floating usage badges on supported AI web apps and provides a unified local dashboard to track usage trends, reset countdowns, and forecasts.

### Supported Services
- **ChatGPT** (`https://chatgpt.com/`) — Reads official `/settings/usage?tab=overview` limits (shared Work, Codex, Workspace Agents, and Excel limits).
- **Gemini** (`https://gemini.google.com/`) — Supports multi-account paths (`/u/N/usage`).
- **Claude** (`https://claude.ai/`) — Optional toggle (off by default); reads `/settings/usage`.
- **Muse** (`https://muse.ai/`) — Supports explicit usage/remaining text on settings pages.
- **Custom Services** — Add any HTTPS AI service manually in Settings to track self-entered usage.

### Key Features
- **Floating On-Page Badge**: Shows remaining/used percentages, reset times, and measurement status right on the AI web page, with drag-and-drop placement.
- **Local Usage Dashboard (`dashboard.html`)**:
  - Limit depletion forecast based on recent usage velocity
  - 30-day daily peak usage heatmap & hourly usage increase breakdown
  - Light / Dark / System theme support
  - Optional notifications (90% threshold, scheduled reset, <30 min session estimate, hourly reminder)
- **9 UI Languages**: Korean (`ko`), English (`en`), Japanese (`ja`), Simplified Chinese (`zh_CN`), German (`de`), French (`fr`), Spanish (`es`), Portuguese (`pt_BR`, `pt_PT`), and Romanian (`ro`).
- **Usage Error Diagnostics**: Built-in diagnostic viewer and TXT exporter in the popup (`settings.html`) storing only the last 80 session events (timestamp, service, stage, fixed error code, duration).

---

## Privacy & Security Architecture

- **Zero External Servers**: No analytics, no telemetry, no remote code (`connect-src 'none'`, `script-src 'self'`).
- **Strict Local Storage**: Preferences and optional 30-day history stay in `chrome.storage.local`; recovery caches and diagnostics stay in `chrome.storage.session`, both locked to `TRUSTED_CONTEXTS`.
- **No Credential Harvesting**: Never reads or stores tokens, cookies, auth headers, passwords, or conversation text.
- **Minimal Optional Permissions**: Only `storage`, `alarms`, `scripting`, optional `notifications`, and user-approved host permissions per service. Incognito mode is disabled (`"incognito": "not_allowed"`).

---

## Installation (Chrome Developer Mode)

1. Download or clone this repository (or extract `AI-Usage-Badge-v1.9.4-public-source.zip`).
2. Open `chrome://extensions` in Chrome (Chrome 102+ required).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the root folder containing `manifest.json`.
5. Click the extension icon to open Settings, enable your preferred AI services, and grant site permissions when prompted.

> **Updating an existing unpacked installation**: Replace the files in your existing extension folder without changing the folder path, click **Reload** on `chrome://extensions`, and refresh open AI tabs (`Ctrl+R` / `Cmd+R`) once.

---

## Repository Structure

```text
.
├── manifest.json          # Chrome Extension Manifest V3 configuration
├── background.js          # Service worker, alarms, lookup tab coordination
├── security.js            # TRUSTED_CONTEXTS storage & dynamic content-script registration
├── services.js            # Built-in service definitions & official usage URLs
├── reader.js              # Official usage page DOM parsers
├── badge.js               # Floating badge UI & refresh logic
├── badge-placement.js     # Draggable badge positioning
├── connection.js          # Content script <-> background messaging
├── recovery.js            # Session recovery helpers
├── tracking.js            # Local 30-day usage history & observation tracking
├── insights.js            # Forecast, heatmap, and hourly insight calculations
├── language.js            # 9-language localization dictionary
├── settings.html/css/js   # Extension popup & diagnostics exporter
├── dashboard.html/css/js  # Full-page usage dashboard
├── _locales/              # Chrome Web Store extension metadata translations
├── docs/                  # GitHub Pages static site (index.html, privacy.html)
├── README.md              # English documentation
├── README_KO.md           # Korean documentation
├── CHANGELOG.md           # Version history (EN / KO)
├── PRIVACY.md             # Privacy Policy (EN / KO)
└── LICENSE                # MIT License
```

---

## Verification Notes (v1.9.4)

- Verified with Node.js syntax checks, manifest/locale/HTML reference checks, 9-language translation checks, and mock Chrome API / DOM tests (session recovery, timeout fallback, reset-time expiration, document isolation, and diagnostic field sanitization).
- Note: Long-running live authenticated Chrome sessions across all provider UI updates and Chrome Web Store review are verified separately by end users/maintainers.

---

## License

Licensed under the [MIT License](./LICENSE).


## 1.9.5 개발 및 확인

파일 수정 후 루트에서 `python build.py`로 배지 실행 파일을 생성합니다. 모의 검사는 `node tests/badge.cjs`와 `node tests/worker.cjs`로 실행합니다.


### Local history (1.9.19)
Enable local usage history in the dashboard. History patterns include all retained groups for each service; forecasts remain limited to the current group. For services where the signed-in account cannot be identified, select the service and enable Single-account continuity only if you use a single account. Use Export history before removing the extension or moving to a new extension ID, then Restore history in the new installation. The 30-day retention window remains unchanged.
