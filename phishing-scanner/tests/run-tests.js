/**
 * tests/run-tests.js
 *
 * WHAT IS A TEST HARNESS?
 *   A test harness is a small framework that runs your test files and collects
 *   the results — tracking how many tests passed and how many failed.  Think of
 *   it like an exam proctor: it sets up the environment, calls each test in turn,
 *   and prints the final score.  You write the actual tests in a separate file
 *   (rules.test.js); this file just loads and runs them.
 *
 * WHAT IS AN ASSERTION?
 *   An assertion is a statement that *must* be true for the test to pass.
 *   For example, "assert(2 + 2 === 4, 'basic arithmetic')" will pass silently.
 *   "assert(2 + 2 === 5, 'bad math')" will throw an Error with the message
 *   'bad math', causing the surrounding test() call to record a FAIL.
 *   Assertions are the building blocks of every test.
 *
 * WHY require() INSTEAD OF <script> TAGS?
 *   In a browser, you load JavaScript files with <script src="..."> tags inside
 *   an HTML page.  Node.js has no browser and no HTML — instead it uses the
 *   CommonJS module system, where require('./somefile.js') reads and executes
 *   that file immediately, in the current process.  Any variables or functions
 *   attached to the global object (like the assert/test helpers below) are
 *   available to the loaded file as soon as require() is called.
 *
 * WHAT DOES process.exit(1) DO?
 *   process.exit(n) terminates the Node.js process with exit code n.
 *   Exit code 0 means "success"; any non-zero code means "failure".
 *   CI/CD pipelines (GitHub Actions, Jenkins, etc.) inspect the exit code of
 *   every command they run.  If a command exits with a non-zero code, the
 *   pipeline marks the build as failed and stops deployment.  This is how
 *   automated testing enforces quality gates: a single failing test prevents
 *   broken code from reaching production.
 */

// ---------------------------------------------------------------------------
// Result counters
// ---------------------------------------------------------------------------
let passed = 0;
let failed = 0;

// ---------------------------------------------------------------------------
// assert(condition, message)
// ---------------------------------------------------------------------------
/**
 * If condition is falsy, throws an Error with the given message.
 * This is the building block of every test.
 *
 * @param {boolean} condition  — the value that must be truthy for the test to pass
 * @param {string}  message    — description of what went wrong (shown on failure)
 */
function assert(condition, message) {
  if (!condition) {
    throw new Error(message || 'Assertion failed');
  }
}

// ---------------------------------------------------------------------------
// test(description, fn)
// ---------------------------------------------------------------------------
/**
 * Runs fn(). If it completes without throwing, the test passes.
 * If it throws, the test fails and the error message is printed.
 *
 * @param {string}   description  — human-readable name shown in the output
 * @param {Function} fn           — the test body; call assert() inside here
 */
function test(description, fn) {
  try {
    fn();
    console.log(`  ✓ PASS: ${description}`);
    passed++;
  } catch (err) {
    console.log(`  ✗ FAIL: ${description}`);
    console.log(`         ${err.message}`);
    failed++;
  }
}

// ---------------------------------------------------------------------------
// Make assert and test available to test files as globals
// ---------------------------------------------------------------------------
// We attach them to the Node.js global object so that rules.test.js can call
// assert() and test() without having to require() this file explicitly.
// (In a browser this would be window.assert etc.; in Node.js it is global.assert.)
global.assert = assert;
global.test   = test;

// ---------------------------------------------------------------------------
// Load and run test files
// ---------------------------------------------------------------------------
// require() executes the file immediately — any test() calls at the top level
// of rules.test.js run right now, using the assert/test globals defined above.
console.log('Running rules.test.js …');
require('./rules.test.js');

// ---------------------------------------------------------------------------
// Print summary
// ---------------------------------------------------------------------------
console.log('');
console.log(`Results: ${passed} passed, ${failed} failed out of ${passed + failed} total`);

// Exit with a non-zero code if any tests failed, so CI pipelines detect the
// failure automatically (see explanation in the header comment above).
if (failed > 0) {
  process.exit(1);
}
