# Unit Testing — `tests/` Guide

This guide explains what the test suite does, how to run it, and how to extend it.  
No prior testing experience required.

---

## 1. What is unit testing?

A **unit test** checks that a single, small piece of code — usually one function — does exactly what it is supposed to do, given a known input.

Imagine you are building a LEGO model of the Eiffel Tower.  Before you start snapping bricks together, you check each individual brick: does it have the right number of studs?  Is it the right colour?  Does it connect properly to its partner?  If every brick passes that check, you can be much more confident the finished tower will hold together.

Unit testing is the same idea applied to code:

- Each **function** is a brick.
- Each **test case** is one "does this brick do what I expect?" check.
- Running the full **test suite** is snapping all the bricks together and counting how many fit perfectly.

### Why does it matter?

- **Catches regressions** — when you change code in one place you can accidentally break something somewhere else.  Tests catch that immediately.
- **Documents behaviour** — a well-written test is a precise specification.  Someone reading `rules.test.js` can see exactly what each function is supposed to do.
- **Speeds up development** — running `node tests/run-tests.js` takes less than a second, far faster than manually clicking through a browser every time you make a change.

---

## 2. How to run the tests

Open a terminal and navigate **into the `phishing-scanner/` directory**:

```
cd path/to/phishing-scanner
```

Then run:

```
node tests/run-tests.js
```

### Expected output when all tests pass

```
Running rules.test.js …
  ✓ PASS: checkKeywords: should flag "verify your account" as high severity
  ✓ PASS: checkKeywords: should not flag clean invoice text
  ✓ PASS: checkKeywords: should flag "urgent action required" as medium severity
  ✓ PASS: checkKeywords: should be case-insensitive
  ✓ PASS: checkURLs: should flag display-text domain mismatch as high
  ✓ PASS: checkURLs: should not flag matching legitimate HTTPS link
  ✓ PASS: checkURLs: should flag plain http:// link as medium
  ✓ PASS: checkURLs: should flag IP address URL as high
  ✓ PASS: checkSenderDomain: should flag lookalike domain paypa1.com as high
  ✓ PASS: checkSenderDomain: should not flag legitimate paypal.com sender
  ✓ PASS: checkSenderDomain: should flag g00gle.com as a lookalike
  ✓ PASS: checkSenderDomain: should not flag unrecognised unknown domain

Results: 12 passed, 0 failed out of 12 total
```

A `✓ PASS` line means that test ran without any assertion failing.  
A `✗ FAIL` line means at least one assertion inside that test threw an error.

---

## 3. What to do when a test fails

A failing test looks like this:

```
  ✗ FAIL: checkKeywords: should flag "verify your account" as high severity
         Expected severity "high" but got "medium"
```

**Step-by-step debugging:**

1. **Read the FAIL line** — it tells you which test failed.
2. **Read the indented error message** — it tells you what was wrong (e.g. the severity was `"medium"` instead of `"high"`).
3. **Find the evidence** — open `tests/rules.test.js`, find the test by name, and look at the `assert()` call that produced that message.
4. **Trace back to `rules.js`** — open `scanner/rules.js` and look at the relevant keyword list or check.  Did the phrase get moved from `HIGH_KEYWORDS` to `MEDIUM_KEYWORDS` accidentally?  Did a typo creep into the phrase?
5. **Fix the rule or fix the test** — if the rule logic is genuinely wrong, fix `rules.js`.  If your new test used a phrase or input that doesn't actually appear in the code, fix `rules.test.js` to use the real value.
6. **Re-run** — run `node tests/run-tests.js` again.  Repeat until you see `0 failed`.

> **Tip:** If you are unsure whether the rule or the test is wrong, add a `console.log` statement just before the failing assertion to print the actual `findings` array, then re-run.  Seeing the real output makes it obvious.

---

## 4. What is being tested — and what isn't

### What CAN be tested with this suite

`scanner/rules.js` is a file of **pure JavaScript functions**:

- `checkKeywords(bodyText)` — pure text analysis, no DOM.
- `checkURLs(links)` — uses `new URL()`, which Node.js supports natively.
- `checkSenderDomain(senderText)` — pure regex matching, no DOM.

Because these functions do not touch `document`, `window`, or any Chrome extension API, Node.js can load and run them directly.  That is why the test suite works without a browser.

### What CANNOT be tested this way

| File | Why it needs manual testing |
|---|---|
| `scanner/scanner.js` | Calls `chrome.tabs`, `chrome.scripting.executeScript`, and other Chrome extension APIs that only exist inside a real browser extension context. |
| `content/content.js` | Uses `document.body.innerText`, `document.querySelectorAll('a')`, and other DOM APIs that only exist inside a loaded web page. |

To test those files, you need to load the extension in Chrome (`chrome://extensions` → Load unpacked), navigate to a page, and test manually.  The unit tests in this folder verify the pure detection logic; the rest requires a real browser.

---

## 5. Challenge — add your own test case

Ready to go further?  Here is a hands-on exercise:

1. **Add a new phishing keyword** — open `scanner/rules.js` and add a new phrase to `HIGH_KEYWORDS` or `MEDIUM_KEYWORDS`.  For example:  
   ```js
   'your account requires verification',
   ```

2. **Write a test for it** — open `tests/rules.test.js` and add a new `test()` block at the end of the `checkKeywords` section:  
   ```js
   test('checkKeywords: should flag "your account requires verification" as high', function () {
     const findings = checkKeywords('Your account requires verification — act now');
     assert(findings.length >= 1, 'Expected at least one finding but got none');
     assert(findings[0].severity === 'high', `Expected "high" but got "${findings[0].severity}"`);
   });
   ```

3. **Run the suite** — `node tests/run-tests.js`.  Your new test should appear in the output and pass.

4. **Break it on purpose** — temporarily mis-spell your phrase in `rules.js` and run the tests again.  Watch it fail.  Then fix the typo and watch it pass again.  This is how you build confidence that your tests are actually testing what you think they are.

---

## 6. Further reading

This project uses a hand-rolled test harness to keep things simple and dependency-free.  Professional projects typically use a dedicated testing framework that adds features like test grouping, better error formatting, mocking, and code-coverage reporting.

Two popular choices for Node.js:

- **Jest** — [https://jestjs.io](https://jestjs.io) — batteries-included, widely used in the JavaScript ecosystem.  Very similar API to what you see here (`test()`, `expect()` instead of `assert()`).
- **Mocha** — [https://mochajs.org](https://mochajs.org) — lightweight and flexible; pairs well with the `assert` module from Node's standard library.

Once you are comfortable with the concepts in this mini-suite, migrating to Jest or Mocha is straightforward — the structure of individual test files barely changes.
