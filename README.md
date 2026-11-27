# AI Usage Badge (v1.9.5)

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

1. Download or clone this repository (or extract `AI-Usage-Badge-v1.9.5-public-source.zip`).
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

## Verification Notes (v1.9.5)

- For v1.9.5, verified with Node.js syntax checks and the included regression tests (`node tests/badge.cjs`, `node tests/worker.cjs`). The broader v1.9.4 checks below remain historical (session recovery, timeout fallback, reset-time expiration, document isolation, and diagnostic field sanitization).
- Note: Long-running live authenticated Chrome sessions across all provider UI updates and Chrome Web Store review are verified separately by end users/maintainers.

---

## License

Licensed under the [MIT License](./LICENSE).


## 1.9.5 개발 및 확인

파일 수정 후 루트에서 `python build.py`로 배지 실행 파일을 생성합니다. 모의 검사는 `node tests/badge.cjs`와 `node tests/worker.cjs`로 실행합니다.
