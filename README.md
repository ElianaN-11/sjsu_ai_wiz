# PrivacyShield

**IBM AI Learning Lab · San José State University**

PrivacyShield is an accessible AI-powered browser extension that helps users understand data-sharing agreements and recognize possible financial scams.

The extension is designed especially for adults aged 60 and older, helping users make safer and more informed decisions online.

## Problem

Privacy policies, terms of service, and financial messages are often difficult to understand. Users may also receive scam emails, text messages, or voicemail messages that pressure them into sharing sensitive information or sending money.

PrivacyShield translates complicated content into plain language and identifies possible warning signs.

## Features

### 1. Agreement and Terms Checker

Users can review privacy policies, terms of service, and financial agreements.

PrivacyShield can explain:

- What personal information is collected
- How the information may be used
- Whether the information may be shared
- How long information may be retained
- User rights and choices
- Fees, renewals, and cancellation terms
- Clauses that deserve extra attention

The extension supports users' decisions but does not accept or reject agreements for them. Its explanations are not legal advice.

### 2. Scam Communication Analyzer

Users can provide suspicious communications, including:

- Emails
- Text messages
- Chat messages
- Voicemail transcripts

PrivacyShield looks for warning signs such as:

- Bank or government impersonation
- Urgent payment requests
- Requests for passwords or one-time passcodes
- Suspicious links
- Requests for gift cards, cryptocurrency, wire transfers, or remote access
- Threats involving account closure, arrest, or legal action
- Unrealistic investment, loan, prize, or refund offers

The result may include:

- Risk level: Low, Medium, High, or Uncertain
- Possible scam type
- Warning signs detected
- Information requested by the sender
- Plain-language explanation
- Recommended next steps

## Target Users

PrivacyShield is primarily designed for adults aged 60 and older. The interface emphasizes:

- Large, readable text
- High contrast
- Clear buttons and labels
- Plain-language explanations
- Simple risk descriptions
- Accessibility for users with limited technical experience

## How It Works

1. The user opens the PrivacyShield browser extension.
2. The user selects a feature.
3. The user pastes an agreement or suspicious communication.
4. PrivacyShield analyzes the submitted content.
5. The extension displays a summary, warning signs, and recommended actions.
6. The user decides what to do next.

Users should contact their bank or financial institution through an official website or phone number when they are uncertain.

## Technology Plan

- **Interface:** Browser extension using HTML, CSS, JavaScript, or React
- **AI development assistant:** IBM Bob
- **AI analysis:** IBM watsonx.ai and IBM Granite
- **Cloud services:** IBM Cloud
- **Collaboration:** GitHub

IBM Bob is used to help the team plan, write, debug, test, and refine the project. IBM Bob is not the end-user analysis engine.

API keys and cloud credentials must not be placed inside the browser extension or committed to GitHub.

## MVP Scope

The first version focuses on:

- Pasted privacy policies and terms of service
- Pasted emails and text messages
- Pasted voicemail transcripts
- Plain-language summaries
- Scam warning-sign detection
- Risk-level classification
- Recommended safety actions

Future improvements may include:

- Selected text from webpages
- Screenshot analysis
- Image text extraction
- Uploaded audio
- Voicemail transcription
- Suspicious URL analysis
- User-defined privacy preferences
- Additional scam categories and languages

The browser extension will not automatically intercept live phone calls or access private voicemail. Users must deliberately provide a transcript or file for analysis.

## Current Project Structure

The current repository contains a static prototype and project documentation:

```text
sjsu_ai_wiz/
├── index.html
└── README.md
