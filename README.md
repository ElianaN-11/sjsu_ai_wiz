# ScamShield

**IBM AI Learning Lab · San José State University**

A collection of accessible tools that help people stay safe from scams and make informed decisions about their personal data.

## Overview

ScamShield screens incoming calls and messages for known scam patterns using a blacklist of suspicious phone numbers and regex-based URI filters. The UI is intentionally minimal and high-contrast, designed to be usable by people with little to no technical experience.

## Features

- **Number Blacklist** — blocks known scam phone numbers before the phone rings
- **URI Pattern Filters** — regex-based detection of suspicious links sent via SMS or voicemail
- **Simple UI** — large text, high contrast, plain-language alerts
- **Review Log** — lets users or family members see what was blocked and why
- **Always-on Protection** — runs in the background with no manual scanning required

## PrivacyShield: Agreement & Terms Checker

PrivacyShield is a planned companion project: a browser extension that helps users understand what a website's privacy policy, terms of service, or other agreement says about their data.

1. **Set privacy preferences** — On first use, users choose what kinds of information they are comfortable sharing and what they are not comfortable sharing.
2. **Review an agreement** — When a user opens an agreement or terms page, the extension can analyze the page against those preferences.
3. **See potential concerns** — The extension highlights clauses that may involve information the user does not want to share and explains why each clause was flagged.
4. **Update preferences anytime** — Users can revisit and change their sharing preferences as their comfort level changes.

The checker is intended to support users' decisions, not make them: it does not accept or reject agreements on their behalf, and its highlights should not be treated as legal advice.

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
