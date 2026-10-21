# ScamShield

**IBM AI Learning Lab · San José State University**

A simple, accessible app to protect elderly users from identity scams and fraudulent phone calls.

## Overview

ScamShield screens incoming calls and messages for known scam patterns using a blacklist of suspicious phone numbers and regex-based URI filters. The UI is intentionally minimal and high-contrast, designed to be usable by people with little to no technical experience.

## Features

- **Number Blacklist** — blocks known scam phone numbers before the phone rings
- **URI Pattern Filters** — regex-based detection of suspicious links sent via SMS or voicemail
- **Simple UI** — large text, high contrast, plain-language alerts
- **Review Log** — lets users or family members see what was blocked and why
- **Always-on Protection** — runs in the background with no manual scanning required

## Project Structure

```
sjsu_ai_wiz/
├── index.html   # Static landing page
└── README.md
```

## Landing Page

A static landing page is included at [`index.html`](index.html). Open it directly in a browser or host it via GitHub Pages:

1. Go to **Settings → Pages** in this repository
2. Set source to `main` branch, `/ (root)` folder
3. The page will be live at `https://<your-username>.github.io/sjsu_ai_wiz/`

## Getting Started

```bash
git clone git@github.com:ElianaN-11/sjsu_ai_wiz.git
cd sjsu_ai_wiz
open index.html
```

## License

Open source — free to use and modify.
