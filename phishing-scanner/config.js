/**
 * config.js
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT THIS FILE DOES
 * ─────────────────────────────────────────────────────────────────────────────
 * This file holds the configuration values needed to call IBM watsonx.ai from
 * the browser extension.  Fill in your API key and Project ID below, then
 * reload the extension — the "Send to AI Agent" button will become functional.
 *
 * This file is loaded as a plain <script> tag (no bundler, no modules), so the
 * two constants below become global variables available to popup.js.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ⚠  SECURITY WARNING — READ BEFORE COMMITTING
 * ─────────────────────────────────────────────────────────────────────────────
 * An API key is a secret password that grants access to your IBM Cloud account
 * and can generate charges on your behalf.  If someone else obtains your API
 * key they can use your account without your knowledge.
 *
 * DO NOT commit this file to a public git repository (GitHub, GitLab, etc.).
 * Anyone who can view the repository can read the key and use it.
 *
 * To protect yourself:
 *   1. Add "config.js" to your .gitignore file before your first commit.
 *   2. If you accidentally push the key, rotate it immediately:
 *      cloud.ibm.com → Access (IAM) → API keys → find the key → Delete, then
 *      create a new one.
 *
 * For a production extension that you distribute to other users you would
 * never ship an API key inside the extension at all — you would proxy requests
 * through a back-end server you control so the key never leaves your server.
 * This approach (key in config.js) is fine for personal use and learning.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT IS AN API KEY?
 * ─────────────────────────────────────────────────────────────────────────────
 * An API key is a long random string of characters that acts like a username
 * and password combined.  When your code sends a request to IBM's servers, it
 * includes the API key so IBM can verify "yes, this request is authorised by
 * account X".  Without a valid key, IBM's servers will reject the request.
 *
 * IBM uses a two-step process called IAM (Identity and Access Management):
 *   1. Your code sends the API key to iam.cloud.ibm.com and gets back a short-
 *      lived "bearer token" (valid for ~1 hour).
 *   2. Your code uses that bearer token as the Authorization header when calling
 *      the actual watsonx.ai API.
 *
 * This separation means your long-lived secret key never travels to the AI
 * endpoint directly — only the short-lived token does.  See getIamToken() in
 * popup.js for the implementation.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * HOW TO GET YOUR API KEY
 * ─────────────────────────────────────────────────────────────────────────────
 *   1. Create a free IBM Cloud account at https://cloud.ibm.com/registration
 *   2. Log in and go to: cloud.ibm.com → Manage → Access (IAM) → API keys
 *   3. Click "Create an IBM Cloud API key", give it a name, click "Create".
 *   4. Copy the key immediately — IBM will only show it once.
 *   5. Paste it as the value of WATSONX_API_KEY below.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * HOW TO FIND YOUR watsonx.ai PROJECT ID
 * ─────────────────────────────────────────────────────────────────────────────
 *   1. Go to https://dataplatform.cloud.ibm.com (IBM watsonx.ai)
 *   2. Open the project you want to use (or create a new one).
 *   3. Click the "Manage" tab inside your project.
 *   4. The Project ID is shown near the top of that page — copy and paste it
 *      as the value of WATSONX_PROJECT_ID below.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 */

// WATSONX CONFIG — fill these in before using "Send to AI Agent"
const WATSONX_API_KEY    = 'ibTDKBjlwYv489fvq5CWpmEmuh8MDaOE494AIr6xxbl5';   // your IBM Cloud API key
const WATSONX_PROJECT_ID = '7210702d-5eea-48a0-b3e7-f0022e84e942';   // your watsonx.ai project ID
