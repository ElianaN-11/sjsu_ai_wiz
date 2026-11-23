# CONCEPTS.md — Browser & Extension API Reference

This file is a reference guide covering every browser API, extension API, and computer
science concept used in this project. Each entry explains **what** the concept is and
**why** it matters — written for a year-2/3 university CS student who has solid
programming fundamentals but may not have built browser extensions before.

---

## 1. Manifest V3

**What it is:**
Every Chrome extension must include a file called `manifest.json` at its root. This file
is the extension's entry point — Chrome reads it before loading anything else. The
`"manifest_version"` field inside tells Chrome which generation of the extension API to
use. Manifest V3 (MV3) is the current (third) generation, required for all new extensions
since 2023.

**Why Google moved from V2 to V3:**
Manifest V2 (MV2) gave extensions real-time access to every network request made by the
browser via the `webRequest` API. While this was powerful for ad-blockers and security
tools, it also gave malicious extensions the ability to inspect and modify sensitive
traffic (login tokens, API responses, etc.). V3 replaced `webRequest` with
`declarativeNetRequest`, where extensions declare blocking rules in advance and Chrome
enforces them — the extension never sees the raw request. V3 also replaced persistent
background pages (which stayed in memory forever) with **service workers** that only wake
up when there is work to do.

**Key differences for this project:**
- `"manifest_version": 3` in `manifest.json`
- `chrome.storage` permission must be explicitly declared
- `chrome.scripting` replaces the older `chrome.tabs.executeScript`

📖 [Chrome Manifest V3 overview](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)

---

## 2. Content Scripts

**What they are:**
A content script is a JavaScript (or CSS) file that Chrome injects directly into the HTML
of every webpage that matches a pattern defined in `manifest.json`. Content scripts can
read and modify the page's DOM exactly as if they were part of the page's own code — they
can query elements, add new elements, change text, and attach event listeners.

**When they run:**
The `"run_at": "document_idle"` setting in `manifest.json` tells Chrome to inject the
script after the page's HTML has been fully parsed and the DOM tree is ready — similar to
waiting for the `DOMContentLoaded` event. This guarantees that `document.body` exists and
that all elements are accessible when our code runs.

**The isolated world model:**
Despite being able to read and modify the same DOM as the page, content scripts run in an
**isolated world** — a completely separate JavaScript execution context. This means:

- Our script **cannot** read JavaScript variables or functions declared by the page (e.g.
  a page's `window.accountBalance` is invisible to us).
- The page's own scripts **cannot** read or tamper with our extension code.
- Chrome Extension APIs (`chrome.storage`, `chrome.action`, etc.) are available to content
  scripts but **not** to the page's own JavaScript.

This is a deliberate security boundary. It prevents malicious pages from hijacking
extension code, and prevents extensions from accidentally polluting a page's JS namespace.

📖 [MDN — Content scripts](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Content_scripts)

---

## 3. `chrome.storage.session`

**What it is:**
`chrome.storage.session` is a key-value store provided by the Chrome Extension API.
Data stored here is kept in memory for the lifetime of the current browser session and is
automatically cleared when the browser is closed. It is shared across all parts of the
extension — content scripts, popups, and service workers can all read from and write to
it.

**How it differs from `localStorage` and `chrome.storage.local`:**

| Feature | `window.localStorage` | `chrome.storage.local` | `chrome.storage.session` |
|---|---|---|---|
| Accessible from popup | No | Yes | Yes |
| Persists across browser restarts | Yes | Yes | **No** |
| Capacity | ~5–10 MB | ~5 MB | Smaller (suitable for ephemeral data) |
| Scope | One origin (the page's domain) | Extension-wide | Extension-wide |

**Why this extension uses `chrome.storage.session`:**
The `ScanResult` produced by the content script is only relevant for the current visit to
a page. There is no reason to persist it to disk across browser restarts. Session storage
is the right fit for this ephemeral, session-scoped communication between the content
script (which writes the result) and the popup (which reads it).

**When to use each:**
- `chrome.storage.local` — user preferences, extension settings, any data that should
  survive browser restarts.
- `chrome.storage.session` — temporary data for the current session; scan results,
  in-progress state.
- `chrome.storage.sync` — user preferences you want to follow the user across devices
  (synced via their Google account, 100 KB limit).

📖 [Chrome storage API](https://developer.chrome.com/docs/extensions/reference/api/storage)

---

## 4. The TreeWalker API

**What it does:**
`document.createTreeWalker(root, whatToShow, filter)` creates a `TreeWalker` object — a
cursor that can iterate (walk) over every node in a DOM subtree, one node at a time,
calling `walker.nextNode()` to advance. The `whatToShow` parameter lets you filter which
node types you visit. This extension uses `NodeFilter.SHOW_TEXT` to visit only **text
nodes** (the raw string content inside elements), skipping all element nodes, comment
nodes, etc.

**Why it is the right tool for walking text nodes:**
The naive alternative — `document.body.innerHTML.replace(...)` — has two serious problems:
1. **Event listeners are destroyed.** Replacing `innerHTML` causes the browser to re-parse
   the entire HTML subtree, which creates new DOM elements and destroys all event listeners
   that were attached to the old ones. This silently breaks the page's own interactivity.
2. **XSS risk.** If the replacement string contains HTML characters (`<`, `>`, `&`), they
   could be interpreted as markup, potentially injecting malicious scripts.

The TreeWalker approach avoids both problems because we never re-parse HTML. We walk
existing text nodes one at a time and, when we find a match, we replace only that single
text node with three new nodes (before-text + `<span>` + after-text) using
`parentNode.replaceChild()`. The browser treats this as a surgical DOM mutation, not a
full re-parse.

**Important gotcha — snapshot first:**
We collect all text nodes into an array *before* making any DOM changes. If we mutated the
DOM while walking it, the walker's internal pointer could become confused (re-visiting
nodes, skipping nodes, or looping forever). Snapshotting first is the safe, correct
pattern.

📖 [MDN — TreeWalker](https://developer.mozilla.org/en-US/docs/Web/API/TreeWalker)

---

## 5. Regular Expressions

**What they are:**
A regular expression (regex) is a compact, formal language for describing text patterns.
In JavaScript, a regex is written between forward slashes: `/pattern/flags`. The browser's
regex engine tests a string against the pattern and returns whether it matches (or which
parts match).

**Basic syntax used in this project:**

| Pattern element | Meaning | Example |
|---|---|---|
| `.` | Any single character | `/a.c/` matches `abc`, `a1c` |
| `\d` | Any digit (0–9) | `/\d+/` matches `123` |
| `\w` | Word character (letter, digit, `_`) | `/\w+/` matches `hello_123` |
| `+` | One or more of the preceding | `/\d+/` matches `1` and `123` |
| `?` | Zero or one of the preceding | `/https?/` matches `http` and `https` |
| `\.` | A literal dot (unescaped `.` means "any char") | `/\./` matches `.` |
| `[abc]` | Character class — one of a, b, or c | `/[aeiou]/` matches any vowel |
| `(...)` | Capture group — remember this part | `/(\d+)/` captures the digits |
| `/g` flag | Global — find all matches, not just the first | |
| `/i` flag | Case-insensitive — match regardless of case | |

**Where this project uses regex:**
- `IP_URL_REGEX` in `rules.js` — matches `http://1.2.3.4/...` style URLs
- `DISPLAY_DOMAIN_REGEX` — loosely matches domain-like strings in link text
- `EMAIL_REGEX` — extracts email addresses and captures their domain parts

Regex can be intimidating at first, but reading them piece by piece (left to right, one
token at a time) quickly becomes second nature.

📖 [MDN — Regular expressions guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions)

---

## 6. JSON as a Data Format

**What JSON is:**
JSON (JavaScript Object Notation) is a text format for representing structured data. It
describes values using a simple syntax: objects are `{ "key": value }` pairs, arrays are
`[item, item]`, and values can be strings, numbers, booleans, `null`, nested objects, or
arrays. JSON is language-neutral — any language can read or write it — but its syntax is
borrowed from JavaScript object literals.

**Why it is used as the ScanResult format:**
The `ScanResult` object built by `scanner.js` is a plain JavaScript object. To persist it
to `chrome.storage.session`, Chrome serialises it automatically. When the popup reads it
back, it is already a JavaScript object again — no manual parsing needed. However, when
the "Send to AI Agent" button is implemented, we need to send the result over a network
as text. `JSON.stringify(result)` converts the object into a JSON string; the server at
the other end parses it with its own equivalent of `JSON.parse()`. JSON is the universal
language of web APIs because every language has built-in support for it.

**Key functions:**

```js
// Convert a JavaScript object to a JSON string
const str = JSON.stringify({ riskLevel: 'high', score: 6 });
// str === '{"riskLevel":"high","score":6}'

// Convert a JSON string back to a JavaScript object
const obj = JSON.parse('{"riskLevel":"high","score":6}');
// obj.riskLevel === 'high'
```

**One important limit:** JSON cannot represent functions, `undefined`, or circular
references. The `ScanResult` is designed to contain only serialisable values (strings,
numbers, arrays of plain objects) so it survives the stringify/parse round trip intact.

📖 [MDN — JSON](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON)

---

## 7. XSS (Cross-Site Scripting)

**What it is:**
Cross-Site Scripting (XSS) is a class of security vulnerability where an attacker
manages to get a web application (or browser extension) to execute malicious JavaScript
that was sourced from untrusted input. The most common variant: a website takes text
provided by a user (e.g. a comment, a username, a URL parameter) and inserts it into the
page using `innerHTML`. If the text contains `<script>alert(1)</script>`, the browser
parses it as HTML and executes the script — with full access to the user's cookies,
session tokens, and DOM.

**Why `textContent` is safer than `innerHTML`:**

```js
// UNSAFE — if finding.evidence contains "<script>", it will execute
element.innerHTML = finding.evidence;

// SAFE — the string is treated as plain text, never parsed as HTML
element.textContent = finding.evidence;
```

`textContent` tells the browser "this is a raw string, not markup." Any angle brackets or
special characters are displayed literally on screen rather than being interpreted as HTML
tags or event handlers.

**Where this matters in this project:**
`popup.js` builds finding cards entirely with `document.createElement()` and `.textContent`
assignments. The `finding.description` and `finding.evidence` values come from content
scanned off potentially malicious web pages — they could contain anything. Using
`textContent` ensures that even if a phishing page put `<img onerror="stealData()">` in
its own body text, the extension would display it as harmless text in the popup, not
execute it.

Similarly, `wrapTextNode()` in `content.js` uses `document.createTextNode()` and
`span.textContent = match` rather than constructing HTML strings.

📖 [MDN — Cross-site scripting](https://developer.mozilla.org/en-US/docs/Glossary/Cross-site_scripting)  
📖 [OWASP XSS prevention cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)

---

## 8. Separation of Concerns

**The design principle:**
"Separation of Concerns" (SoC) is a software engineering principle that says different
responsibilities in a program should live in different modules. Each module should do one
thing and do it well, without knowing about the internal details of other modules.

**How it is applied in this project:**
The detection logic (keyword lists, URL checks, sender-domain checks) all live in
`scanner/rules.js`. This file has **zero DOM code** and **zero Chrome API calls**. It only
takes plain strings and arrays as input and returns plain arrays of findings as output.

This separation has a concrete, practical benefit: **automated testing without a browser**.
Because `rules.js` never calls `document`, `window`, or any Chrome API, it can be loaded
directly by Node.js and tested with plain JavaScript assertions — no browser required, no
extension context required, no page to load. This is exactly what `tests/run-tests.js`
does.

If the detection logic were mixed into `content.js` alongside the DOM manipulation code,
you could only test it by loading a real extension in a real browser — a slow, manual
process with no easy way to run it in a CI pipeline.

**The broader lesson:**
When you design any system, ask yourself: "What parts of this need to know about the
browser? The network? The database?" Each boundary you draw between those concerns is a
place where you can write tests, swap implementations, or reuse logic in a different
context.

📖 [Wikipedia — Separation of concerns](https://en.wikipedia.org/wiki/Separation_of_concerns)

---

## 9. Asynchronous Programming

**Synchronous vs asynchronous:**
In **synchronous** code, the interpreter executes one statement, finishes it completely,
then moves to the next. You always know the exact order things happen in. This works fine
for CPU-bound work (calculations, string searches) but fails for I/O-bound work (reading
files, making network requests, querying storage), because I/O operations take an
unpredictable amount of time. If JavaScript blocked the thread while waiting for I/O, the
browser UI would freeze — scroll would stop, animations would pause, and the page would
appear to crash.

**JavaScript's solution — the event loop:**
JavaScript is single-threaded but uses an **event loop** to handle asynchronous work.
When you kick off an async operation (e.g. `chrome.storage.session.get()`), the browser
registers your callback function and immediately returns control to the calling code. The
browser carries on — rendering, responding to user input — in the background. When the
storage read completes, the browser places your callback onto the event queue. At the next
available moment, the event loop picks it up and executes it.

**Three ways to write async code in JavaScript:**

1. **Callbacks** (original style, used extensively in Chrome Extension APIs):
   ```js
   chrome.storage.session.get('scanResult', (data) => {
     // data is available here, AFTER storage has been read
     console.log(data.scanResult);
   });
   // This line runs IMMEDIATELY — before the callback above fires
   console.log('this runs first');
   ```

2. **Promises** (modern, composable):
   ```js
   chrome.storage.session.get('scanResult')
     .then((data) => console.log(data.scanResult))
     .catch((err) => console.error(err));
   ```

3. **`async`/`await`** (syntactic sugar over Promises — reads like synchronous code):
   ```js
   async function loadResult() {
     const data = await chrome.storage.session.get('scanResult');
     console.log(data.scanResult);
   }
   ```

`popup.js` uses the callback style because the Chrome Extension APIs in MV3 still accept
callbacks. The logic is identical in all three styles — it is purely a syntax choice.

📖 [MDN — Asynchronous JavaScript introduction](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Async_JS/Introducing)  
📖 [MDN — Promises](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise)

---

## 10. The DOM (Document Object Model)

**What it is:**
When a browser loads an HTML page, it parses the markup and builds a tree data structure
in memory called the **Document Object Model** (DOM). Every HTML element becomes a
**Node** in that tree: the `<html>` element is the root, `<head>` and `<body>` are its
children, `<p>` elements are children of `<body>`, and so on. Text content inside elements
(e.g. the "Hello" in `<p>Hello</p>`) is stored as a **Text node** — a leaf node with no
children.

**The tree structure:**
```
document
└── html
    ├── head
    │   └── title  →  "Phishing Scanner"
    └── body
        ├── div#banner  →  (text: "HIGH RISK")
        └── p#summary   →  (text: "3 finding(s) — score: 9")
```

**How JavaScript reads and modifies it:**
JavaScript accesses the DOM through the global `document` object. Common operations:

```js
// Find a single element by CSS selector
const banner = document.getElementById('banner');
const first  = document.querySelector('p.summary');

// Find all matching elements (returns a NodeList, not an Array)
const allLinks = document.querySelectorAll('a[href]');

// Read or change an element's text (safely — no HTML parsing)
banner.textContent = 'HIGH RISK';

// Create a new element and add it to the tree
const span = document.createElement('span');
span.textContent = 'suspicious phrase';
document.body.appendChild(span);

// Remove an element from the tree
span.parentNode.removeChild(span);
```

**Why it matters for this project:**
`scanner.js` uses DOM APIs (`document.body.innerText`, `document.querySelectorAll`) to
extract the raw content the user sees. `content.js` uses DOM mutation APIs
(`document.createTreeWalker`, `parentNode.replaceChild`) to inject highlight spans around
suspicious text. `popup.js` uses DOM APIs to build the findings list in the popup panel.
Understanding the DOM is fundamental to any browser-based programming.

📖 [MDN — Introduction to the DOM](https://developer.mozilla.org/en-US/docs/Web/API/Document_Object_Model/Introduction)  
📖 [MDN — Node](https://developer.mozilla.org/en-US/docs/Web/API/Node)
