// Transient key encryption: fixtures only, real Node crypto, no network or Supabase.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

/** Transpile a local TS module (and its local imports) so fixtures need no ts-node hook. */
function loadTs(filename, mocks) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      return loadTs(path.resolve(__dirname, "..", "..", "apps/web", `${id.slice(2)}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const crypto = loadTs(
  path.resolve(__dirname, "..", "..", "apps/web/lib/integrations/crypto.ts"),
  {},
);

const PLAINTEXT = "sk-abcdef123456";
const SECRET = "unit-secret";

test("encryptSecret/decryptSecret round-trips a credential", () => {
  const ciphertext = crypto.encryptSecret(PLAINTEXT, SECRET);
  assert.equal(crypto.decryptSecret(ciphertext, SECRET), PLAINTEXT);
});

test("ciphertext is versioned and does not contain the plaintext", () => {
  const ciphertext = crypto.encryptSecret(PLAINTEXT, SECRET);
  assert.ok(ciphertext.startsWith("v1:"), "expected the v1 envelope prefix");
  assert.ok(!ciphertext.includes(PLAINTEXT), "ciphertext leaked the plaintext");
  assert.equal(ciphertext.split(":").length, 4, "expected v1:iv:tag:data");
});

test("decryptSecret rejects a tampered ciphertext", () => {
  const parts = crypto.encryptSecret(PLAINTEXT, SECRET).split(":");
  const last = parts[3];
  parts[3] = last.slice(0, -1) + (last.endsWith("A") ? "B" : "A");
  assert.throws(() => crypto.decryptSecret(parts.join(":"), SECRET));
});

test("keyHint returns the last four characters", () => {
  assert.equal(crypto.keyHint(PLAINTEXT), "3456");
});

test("keyHint keeps a surrogate pair intact", () => {
  // "x😀abc" has 6 UTF-16 units; slice(-4) starts on the emoji's low surrogate.
  const hint = crypto.keyHint("x😀abc");
  assert.equal(hint, "😀abc");
  assert.equal(Array.from(hint).length, 4, "the hint must be four whole code points");
  assert.ok(hint.includes("\uD83D") && hint.includes("\uDE00"), "both surrogates are preserved");
});
