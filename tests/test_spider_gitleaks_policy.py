"""Exercise the reviewed fixture policy with the real, pinned Gitleaks binary.

Set GITLEAKS_BINARY to the verified binary path. Tests never print matches or keys.
"""

import ast
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import tomllib
import unittest


ROOT = Path(__file__).resolve().parents[1]
POLICY = ROOT / ".github/spider/gitleaks.toml"
PEM_PATH = "systems/rock-star-os/os/registry/fixtures/PUBLIC-FIXTURE-KEY.pem"
STRIPE_PATH = "tests/sky-commerce.test.mjs"
BINARY = os.environ.get("GITLEAKS_BINARY")


def reviewed_stripe_values():
    # The commerce fixtures may assemble a synthetic value with array.join.
    # Parse only string literals; never execute test source to recover fixtures.
    source = (ROOT / STRIPE_PATH).read_text()
    literal = r"""(?:"[^"\r\n]*"|'[^'\r\n]*')"""
    joined = rf"(\[[^\]\r\n]*\])\.join\(({literal})\)"
    expressions = re.findall(rf"SKY_STRIPE_SECRET_KEY:\s*({joined}|{literal})", source)
    if len(expressions) != source.count("SKY_STRIPE_SECRET_KEY:"):
        raise ValueError("Unrecognized Stripe fixture declaration; explicit review required")
    values = []
    for expression, parts, separator in expressions:
        if parts:
            items, delimiter = ast.literal_eval(parts), ast.literal_eval(separator)
            if not isinstance(items, list) or not all(isinstance(item, str) for item in items):
                raise ValueError("Stripe fixture must contain only string literals")
            values.append(delimiter.join(items))
        else:
            values.append(ast.literal_eval(expression))
    return values


def reviewed_rule_entries(rule_id):
    policy = tomllib.loads(POLICY.read_text())
    rule = next(r for r in policy["rules"] if r["id"] == rule_id)
    entries = []
    def literal(expression, *, path=False):
        value = re.sub(r"\\(.)", r"\1", expression)
        escaped = re.escape(value)
        if path:
            valid_escapes = {escaped, escaped.replace(r"\-", "-")}
        else:
            valid_escapes = {escaped}
        if expression not in valid_escapes:
            raise ValueError("Only exact escaped literals are permitted")
        return value
    for allowed in rule["allowlists"]:
        [path_expression] = allowed["paths"]
        if path_expression.startswith(r"\A(?:") and path_expression.endswith(r")\z"):
            path_body = path_expression[5:-3]
        elif path_expression.startswith(r"\A") and path_expression.endswith(r"\z"):
            path_body = path_expression[2:-2]
        else:
            raise ValueError("Full path anchors required")
        paths = [literal(p, path=True) for p in path_body.split("|")]
        for expression in allowed["regexes"]:
            if expression.startswith(r"\A(?:") and expression.endswith(r")\z"):
                value_expressions = expression[5:-3].split("|")
            elif expression.startswith(r"\A") and expression.endswith(r"\z"):
                value_expressions = [expression[2:-2]]
            else:
                raise ValueError("Full value anchors required")
            for value_expression in value_expressions:
                value = literal(value_expression)
                entries.append((value, paths))
    return entries


def reviewed_public_entries():
    return reviewed_rule_entries("generic-api-key")


class PolicyStructureTests(unittest.TestCase):
    def test_only_exact_rule_scoped_allowlists_inherit_defaults(self):
        policy = tomllib.loads(POLICY.read_text())
        self.assertEqual(policy["extend"], {"useDefault": True})
        self.assertNotIn("allowlists", policy)
        self.assertNotIn("allowlist", policy)
        self.assertEqual({r["id"] for r in policy["rules"]},
                         {"private-key", "stripe-access-token", "generic-api-key"})
        expected_allowlist_counts = {
            "private-key": 1,
            "stripe-access-token": 4,
            "generic-api-key": 202,
        }
        for rule in policy["rules"]:
            self.assertEqual(set(rule), {"id", "allowlists"})
            self.assertEqual(len(rule["allowlists"]), expected_allowlist_counts[rule["id"]])
            for allowed in rule["allowlists"]:
                self.assertEqual(set(allowed), {"description", "condition", "regexTarget", "paths", "regexes"})
                self.assertEqual(allowed["condition"], "AND")
                self.assertEqual(allowed["regexTarget"], "secret")
                self.assertEqual(len(allowed["paths"]), 1)
                self.assertTrue(allowed["paths"][0].startswith(r"\A"))
                self.assertTrue(allowed["paths"][0].endswith(r"\z"))
                self.assertNotIn("commits", allowed)
                self.assertNotIn("stopwords", allowed)

    def test_public_value_provenance_matches_exact_literal_exceptions(self):
        provenance = json.loads((POLICY.parent / "public-value-provenance.json").read_text())
        entries = reviewed_public_entries()
        self.assertEqual(len(entries), provenance["distinctValues"])
        records = {v["candidateSha256"]: v for v in provenance["values"]}
        self.assertEqual(len(records), len(entries))
        for value, paths in entries:
            record = records[hashlib.sha256(value.encode()).hexdigest()]
            self.assertEqual(len(paths), record["exactPathCount"])
            self.assertIn(record["source"]["path"], paths)
            self.assertTrue(record["classification"])
            self.assertTrue(record["evidence"])

    def test_eve_cpu_receipt_exception_is_one_exact_path_and_literal(self):
        expected_path = "docs/evidence/development-execution/eve-semantic-quality.json"
        entries = [(value, paths) for value, paths in reviewed_public_entries()
                   if expected_path in paths]
        self.assertEqual(len(entries), 1)
        value, paths = entries[0]
        self.assertEqual(paths, [expected_path])
        self.assertEqual(hashlib.sha256(value.encode()).hexdigest(),
                         "aa3a02d87a6981a7059991d9cdad4e57445de49e78e53f1e72b0cb3835760229")
        policy = tomllib.loads(POLICY.read_text())
        rule = next(r for r in policy["rules"] if r["id"] == "generic-api-key")
        allowed = next(a for a in rule["allowlists"] if a["description"] == "public-artifact-digest aa3a02d87a69")
        literal_match = lambda pattern, text: re.fullmatch(pattern.replace(r"\z", r"\Z"), text) is not None
        pair = lambda path, text: literal_match(allowed["paths"][0], path) and literal_match(allowed["regexes"][0], text)
        self.assertTrue(pair(expected_path, value))
        for path, text in [(expected_path + ".copy", value), ("other.json", value),
                           (expected_path, value[:-1] + ("0" if value[-1] != "0" else "1")),
                           (expected_path, value + "\n"), (expected_path, "new-synthetic-value")]:
            self.assertFalse(pair(path, text))

    def test_noah_public_values_are_bound_to_their_reviewed_paths(self):
        expected = {
            "lib/noah-haptics.ts": ("b714cc8766cd7108e0e7daf220f5a64b3894d6ceb099c917e1bbf7f261c4e801", "browser-storage-name"),
            "lib/noah-clip-menu.ts": ("8f3eef4f7a6d37109da13a572ae155305bee6ad5a6e7037ca835fa04970f91c1", "browser-storage-name"),
            "docs/design-validation/noah/noah-connect.test.mjs": ("b112c9dc389ca44de72cc0d3a732746a423354b9fffedbc467449a8601ea3269", "synthetic-rejection-test"),
        }
        records = json.loads((POLICY.parent / "public-value-provenance.json").read_text())["values"]
        for path, (digest, classification) in expected.items():
            entries = [(v, p) for v, p in reviewed_public_entries() if path in p]
            self.assertEqual(len(entries), 1)
            value, paths = entries[0]
            self.assertEqual(paths, [path])
            self.assertEqual(hashlib.sha256(value.encode()).hexdigest(), digest)
            record = next(r for r in records if r["candidateSha256"] == digest)
            self.assertEqual(record["classification"], classification)
            self.assertEqual(record["source"]["path"], path)

    def test_ios_safari_autofill_synthetic_token_is_one_exact_path_and_literal(self):
        expected_path = "scripts/test-noah-ios-safari-browser.mjs"
        entries = [(value, paths) for value, paths in reviewed_public_entries()
                   if expected_path in paths]
        self.assertEqual(len(entries), 1)
        value, paths = entries[0]
        self.assertEqual(paths, [expected_path])
        self.assertEqual(hashlib.sha256(value.encode()).hexdigest(),
                         "d16fcf4b85a3" + hashlib.sha256(value.encode()).hexdigest()[12:])
        self.assertEqual(value, "af1.synthetic")
        records = json.loads((POLICY.parent / "public-value-provenance.json").read_text())["values"]
        record = next(r for r in records if r["candidateSha256"] == hashlib.sha256(value.encode()).hexdigest())
        self.assertEqual(record["classification"], "synthetic-handoff-fixture")
        self.assertEqual(record["source"]["path"], expected_path)

    def test_akira_agent_fixture_exceptions_are_exact_literals_at_reviewed_paths(self):
        expected_path = "tests/sky-commerce.test.mjs"
        shared_secret_paths = {expected_path, "tests/noah-akira-purchase.test.mjs"}
        expected_sources = {
            "9db5b4969e54214c728def800880c35ccf5c78ea5efc6b61f102c1bb8bef403b": 776,
            "8e9916c5340c43fa003fe2dd54cd4e3027affbfc0d631e4cd858f64ec09fa9ed": 923,
            "3465f6e6975baa864ca957f0914ecda9bf7eb601ac31ac20a5dc3d329279a843": 951,
            "14eb538326ff253e9bbd6420c846dca5b0ef48c2b08a17f880d3ac8f77edfc49": 959,
        }
        entries = [(value, paths) for value, paths in reviewed_public_entries()
                   if expected_path in paths]
        self.assertEqual(len(entries), len(expected_sources))
        records = json.loads((POLICY.parent / "public-value-provenance.json").read_text())["values"]
        records_by_digest = {record["candidateSha256"]: record for record in records}
        actual_digests = set()
        for value, paths in entries:
            digest = hashlib.sha256(value.encode()).hexdigest()
            actual_digests.add(digest)
            record = records_by_digest[digest]
            self.assertEqual(record["classification"], "synthetic-agent-secret-fixture")
            self.assertEqual(record["source"]["path"], expected_path)
            self.assertEqual(record["source"]["line"], expected_sources[digest])
            shared_secret_digests = {
                hashlib.sha256(value.encode()).hexdigest()
                for value, paths in entries if set(paths) == shared_secret_paths
            }
            self.assertEqual(len(shared_secret_digests), 1)
            shared_secret_digest = next(iter(shared_secret_digests))
            expected_paths = shared_secret_paths if digest == shared_secret_digest else {expected_path}
            self.assertEqual(set(paths), expected_paths)
            self.assertEqual(record["exactPathCount"], len(expected_paths))
        self.assertEqual(actual_digests, set(expected_sources))

    def test_noah_akira_fixture_exceptions_are_exact_literals_at_each_test_path(self):
        expected = {
            "tests/noah-akira-collect.test.mjs": {
                "d4d640531a4b3c390d0a476113167ade80cbb4cbe43b418ede3786494bd7dbb0",
                "91334b9e21a053f6de68616dc837651bfc091431b349918795b9bed9cb56d142",
            },
            "tests/noah-akira-payout.test.mjs": {
                "4c35b410fcb098856dd17f1f7d527fda14615d18edd9ac61045eab99c485cc1b",
            },
            "tests/noah-akira-purchase.test.mjs": {
                "89f573df3be6fdc9c3c897243b15ced2cf740ceff2b37deb133e2114f9cc92d0",
            },
        }
        entries = reviewed_rule_entries("stripe-access-token")
        for path, digests in expected.items():
            actual = {
                hashlib.sha256(value.encode()).hexdigest()
                for value, paths in entries if paths == [path]
            }
            self.assertEqual(actual, digests)

    def test_reviewed_public_fixture_bytes_have_not_changed(self):
        self.assertEqual(hashlib.sha256((ROOT / PEM_PATH).read_bytes()).hexdigest(),
                         "c4932a9b6b97423b249a53e58d706f820185467464699038ed7ca5b29815ba03")
        values = reviewed_stripe_values()
        # Only hashes are emitted if a review is required for fixture changes.
        self.assertEqual([hashlib.sha256(v.encode()).hexdigest() for v in values], [
            "4c0b56d3c9710c8288f04846b4aecd8cabaaa61b1a3e2f951ef8f8d5a5f63393",
            "25c5d906b425ebe012fef82d2e4300610456203315da82f192f573ee6c811e67",
        ])


@unittest.skipUnless(BINARY, "GITLEAKS_BINARY must point to the verified scanner")
class RealScannerPolicyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.binary = str(Path(BINARY).resolve())

    def scan(self, path, content, *, policy=True, return_locations=False):
        with tempfile.TemporaryDirectory(prefix="spider-policy-") as directory:
            base = Path(directory)
            source = base / "source"
            files = path if isinstance(path, dict) else {path: content}
            for relative, body in files.items():
                target = source / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(body)
            report = base / "report.json"
            empty_ignore = base / "empty.ignore"
            empty_ignore.write_text("")
            config = POLICY
            if not policy:
                config = base / "defaults.toml"
                config.write_text("[extend]\nuseDefault = true\n")
            process = subprocess.run([
                self.binary, "dir", ".", "--config", str(config),
                "--report-format", "json", "--report-path", str(report),
                "--redact=100", "--exit-code", "23", "--no-banner",
                "--log-level", "fatal", "--ignore-gitleaks-allow",
                "--gitleaks-ignore-path", str(empty_ignore), "--timeout", "30",
            ], cwd=source, capture_output=True, text=True, timeout=40)
            self.assertIn(process.returncode, (0, 23), "Scanner failed before a complete result")
            self.assertTrue(report.is_file(), "Scanner report missing")
            findings = json.loads(report.read_text())
            self.assertEqual(process.returncode, 23 if findings else 0)
            self.assertTrue(all(f.get("Secret") == "REDACTED" for f in findings))
            if return_locations:
                return {(f["File"].removeprefix("./"), f["StartLine"]) for f in findings}
            return {f["RuleID"] for f in findings}

    def test_every_reviewed_value_is_detected_by_defaults_and_only_exact_pairs_pass(self):
        files = {}
        for value, paths in reviewed_public_entries():
            for path in paths:
                files[path] = files.get(path, "") + "api_key = " + json.dumps(value) + "\n"
        self.assertIn("generic-api-key", self.scan(files, "", policy=False))
        self.assertEqual(self.scan(files, ""), set())

    def test_every_reviewed_value_mutation_and_path_copy_is_still_detected(self):
        # Batch scans retain per-file assertions, so a finding cannot mask another bypass.
        copies = {}
        mutations = {}
        expected_mutations = set()
        for index, (value, paths) in enumerate(reviewed_public_entries()):
            # Replace the public value with a new high-entropy synthetic credential.
            # A one-character edit can fall below the upstream entropy detector.
            changed = "spider-canary-" + hashlib.sha256(("replacement:" + value).encode()).hexdigest()
            copies[f"unreviewed/{index}.txt"] = "api_key = " + json.dumps(value)
            for path in paths:
                body = mutations.get(path, "")
                expected_mutations.add((path, body.count("\n") + 1))
                mutations[path] = body + "api_key = " + json.dumps(changed) + "\n"
        self.assertEqual(self.scan(copies, "", return_locations=True), {(p, 1) for p in copies})
        self.assertEqual(self.scan(mutations, "", return_locations=True), expected_mutations)


    def test_relocated_zema_storage_name_is_exact_and_new_paths_reject_credentials(self):
        expected_paths = {
            "lib/sky-zema-handoff.ts",
            "lib/zema-private-storage.ts",
            "tests/zema-chat-session.test.mjs",
        }
        entries = [(value, paths) for value, paths in reviewed_public_entries()
                   if "lib/sky-zema-handoff.ts" in paths]
        self.assertEqual(len(entries), 1, "One reviewed public storage name is required")
        value, paths = entries[0]
        self.assertEqual(set(paths), expected_paths)
        source = "const SKY_ZEMA_HANDOFF_KEY = " + json.dumps(value) + ";\n"
        files = {path: source for path in expected_paths}
        locations = {(path, 1) for path in files}
        self.assertEqual(self.scan(files, "", policy=False, return_locations=True), locations)
        self.assertEqual(self.scan(files, "", return_locations=True), set())

        # Every added path must still reject replacement credentials. A hit in
        # the original path must not hide a bypass in either relocated path.
        replacements = {
            path: "api_key = " + json.dumps(
                "spider-canary-" + hashlib.sha256(("relocation:" + path).encode()).hexdigest())
            for path in expected_paths
        }
        self.assertEqual(self.scan(replacements, "", return_locations=True), locations)
        copies = {path + ".unreviewed": source for path in expected_paths}
        self.assertEqual(self.scan(copies, "", return_locations=True),
                         {(path, 1) for path in copies})

    def test_eve_cpu_receipt_pair_keeps_copies_and_new_values_detectable(self):
        expected_path = "docs/evidence/development-execution/eve-semantic-quality.json"
        value, paths = next((v, p) for v, p in reviewed_public_entries() if expected_path in p)
        self.assertEqual(paths, [expected_path])
        source = json.dumps({"CI_FIX_TOKEN_PARITY.json": value}) + "\n"
        self.assertEqual(self.scan(expected_path, source, policy=False, return_locations=True), {(expected_path, 1)})
        self.assertEqual(self.scan(expected_path, source, return_locations=True), set())
        copied = expected_path + ".copy"
        self.assertEqual(self.scan(copied, source, return_locations=True), {(copied, 1)})
        changed = "spider-canary-" + hashlib.sha256(b"new Eve receipt replacement").hexdigest()
        self.assertEqual(self.scan(expected_path, json.dumps({"CI_FIX_TOKEN_PARITY.json": changed}), return_locations=True), {(expected_path, 1)})
        canary = "gh" + "p_" + hashlib.sha256(b"new Eve allowed-path provider canary").hexdigest()[:36]
        self.assertIn("github-pat", self.scan(expected_path, json.dumps({"providerCredential": canary})))

    def test_noah_preference_and_rejection_fixture_allow_only_reviewed_values(self):
        for path, prefix in [
            ("lib/noah-haptics.ts", "export const NOAH_HAPTICS_KEY = "),
            ("docs/design-validation/noah/noah-connect.test.mjs", "token="),
        ]:
            with self.subTest(path=path):
                value, paths = next((v, p) for v, p in reviewed_public_entries() if path in p)
                self.assertEqual(paths, [path])
                source = prefix + json.dumps(value) + ";\n"
                self.assertEqual(self.scan(path, source, policy=False), {"generic-api-key"})
                self.assertEqual(self.scan(path, source), set())
                self.assertIn("generic-api-key", self.scan(path + ".copy", source))
                replacement = "spider-canary-" + hashlib.sha256(("noah:" + path).encode()).hexdigest()
                self.assertIn("generic-api-key", self.scan(path, prefix + json.dumps(replacement)))
                provider = "gh" + "p_" + hashlib.sha256(("provider:" + path).encode()).hexdigest()[:36]
                self.assertIn("github-pat", self.scan(path, "credential=" + json.dumps(provider)))

    def test_chrome_extension_public_key_exception_is_exact(self):
        path = "toolkits/youtube-mp3/extension/manifest.json"
        value, paths = next((v, p) for v, p in reviewed_public_entries() if path in p)
        self.assertEqual(paths, [path])
        digest = hashlib.sha256(value.encode()).hexdigest()
        self.assertEqual(digest, "39cb3da501d1" + "bcccebbf948e98788fc7f6f6995743ab274d53c4a5d1d52bae09")
        source = json.dumps({"key": value})
        self.assertIn("generic-api-key", self.scan(path, source, policy=False))
        self.assertEqual(self.scan(path, source), set())
        self.assertIn("generic-api-key", self.scan(path + ".copy", source))
        changed = value[:-4] + ("AAAA" if value[-4:] != "AAAA" else "BBBB")
        self.assertIn("generic-api-key", self.scan(path, json.dumps({"key": changed})))
        provider = "gh" + "p_" + hashlib.sha256(b"chrome manifest unrelated").hexdigest()[:36]
        self.assertIn("github-pat", self.scan(path, json.dumps({"key": provider})))

    def test_public_pem_is_detected_by_defaults_and_only_exact_path_is_allowed(self):
        source = (ROOT / PEM_PATH).read_text()
        self.assertIn("private-key", self.scan(PEM_PATH, source, policy=False))
        self.assertEqual(self.scan(PEM_PATH, source), set())
        self.assertIn("private-key", self.scan("new-fixtures/key.pem", source))

    def test_altered_pem_in_same_path_remains_reported(self):
        lines = (ROOT / PEM_PATH).read_text().splitlines()
        lines[1] = ("A" if lines[1][0] != "A" else "B") + lines[1][1:]
        self.assertIn("private-key", self.scan(PEM_PATH, "\n".join(lines) + "\n"))

    def test_stripe_constants_are_allowed_only_at_exact_reviewed_path(self):
        values = reviewed_stripe_values()
        for value in values:
            source = "const providerCredential = " + json.dumps(value) + ";\n"
            self.assertIn("stripe-access-token", self.scan(STRIPE_PATH, source, policy=False))
            self.assertEqual(self.scan(STRIPE_PATH, source), set())
            self.assertIn("stripe-access-token", self.scan("new-test.mjs", source))
            changed = value[:-1] + ("Z" if value[-1] != "Z" else "Y")
            self.assertIn("stripe-access-token", self.scan(
                STRIPE_PATH, "const providerCredential = " + json.dumps(changed) + ";\n"))

    def test_noah_akira_stripe_fixtures_allow_only_exact_values_at_exact_paths(self):
        expected_paths = {
            "tests/noah-akira-collect.test.mjs": {
                "d4d640531a4b3c390d0a476113167ade80cbb4cbe43b418ede3786494bd7dbb0",
                "91334b9e21a053f6de68616dc837651bfc091431b349918795b9bed9cb56d142",
            },
            "tests/noah-akira-payout.test.mjs": {
                "4c35b410fcb098856dd17f1f7d527fda14615d18edd9ac61045eab99c485cc1b",
            },
            "tests/noah-akira-purchase.test.mjs": {
                "89f573df3be6fdc9c3c897243b15ced2cf740ceff2b37deb133e2114f9cc92d0",
            },
        }
        entries = reviewed_rule_entries("stripe-access-token")
        for path, expected_digests in expected_paths.items():
            path_entries = [(value, paths) for value, paths in entries if paths == [path]]
            self.assertEqual(
                {hashlib.sha256(value.encode()).hexdigest() for value, _ in path_entries},
                expected_digests,
            )
            for value, paths in path_entries:
                with self.subTest(path=path, digest=hashlib.sha256(value.encode()).hexdigest()):
                    source = "const providerCredential = " + json.dumps(value) + ";\n"
                    self.assertIn("stripe-access-token", self.scan(path, source, policy=False))
                    self.assertEqual(self.scan(path, source), set())
                    self.assertIn("stripe-access-token", self.scan(path + ".copy", source))
                    changed = value[:-1] + ("Z" if value[-1] != "Z" else "Y")
                    self.assertIn("stripe-access-token", self.scan(path, "const providerCredential = " + json.dumps(changed) + ";\n"))
                    unrelated = "sk_test_" + hashlib.sha256(("same-path:" + path).encode()).hexdigest()
                    self.assertIn("stripe-access-token", self.scan(path, "const providerCredential = " + json.dumps(unrelated) + ";\n"))

    def test_noah_akira_agent_secret_reuses_only_its_reviewed_exact_paths(self):
        digest = "9db5b4969e54214c728def800880c35ccf5c78ea5efc6b61f102c1bb8bef403b"
        value, paths = next((value, paths) for value, paths in reviewed_public_entries()
                            if hashlib.sha256(value.encode()).hexdigest() == digest)
        expected_paths = {"tests/sky-commerce.test.mjs", "tests/noah-akira-purchase.test.mjs"}
        self.assertEqual(set(paths), expected_paths)
        for path in sorted(expected_paths):
            with self.subTest(path=path):
                source = "const providerCredential = " + json.dumps(value) + ";\n"
                self.assertIn("generic-api-key", self.scan(path, source, policy=False))
                self.assertEqual(self.scan(path, source), set())
                self.assertIn("generic-api-key", self.scan(path + ".copy", source))
                changed = "spider-canary-" + hashlib.sha256(("same-path:" + path).encode()).hexdigest()
                self.assertIn("generic-api-key", self.scan(path, "const providerCredential = " + json.dumps(changed) + ";\n"))
                unrelated = "spider-canary-" + hashlib.sha256(("unrelated:" + path).encode()).hexdigest()
                self.assertIn("generic-api-key", self.scan(path, "const providerCredential = " + json.dumps(unrelated) + ";\n"))

    def test_new_provider_token_in_reviewed_path_and_inline_bypass_still_fail(self):
        # Deterministic synthetic canary is assembled to avoid a literal test secret.
        canary = "gh" + "p_" + hashlib.sha256(b"spider policy canary").hexdigest()[:36]
        source = "const providerCredential = " + json.dumps(canary) + "; // gitleaks:allow\n"
        self.assertIn("github-pat", self.scan(STRIPE_PATH, source))


if __name__ == "__main__":
    unittest.main()
