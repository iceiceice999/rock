# Spider code inspector

For repository work, a separate metadata-only risk planner prioritizes defensive checks for important paths and fixed keywords:

```sh
npm run spider:plan -- --changed
```

`risk-policy.mjs` classifies `.env`/keys/credentials as critical and auth, execution, network, database, finance, and workflow changes as deep-review signals. It reports paths and rule IDs, never source snippets or secret values. This is prioritization, not a vulnerability verdict, exploit engine, automatic repair, or replacement for Gitleaks, CodeQL, the program inspector, or outbound blocking.

Paste or load your own source into the generated `SPIDER.html`; edits trigger a local recheck after 500 ms. The file runs offline, needs no SDK/API key/server, and never executes or uploads the supplied source. Input stays in page memory; the optional JSON download contains report metadata only. Original files are not modified.

Build from the repository root:

```sh
node scripts/build-spider-inspector.mjs --output ../SPIDER.html
```

`inspector.html` is the UI template. The build embeds `detector.mjs` and `program-inspector.mjs` in a Web Worker; generated HTML is a delivery artifact outside Git. Limits are 64 KiB UTF-8, 2,000 lines and 100 reported findings. Secrets precede personal data and code candidates; counts describe returned findings, and truncation marks coverage incomplete. `inspectProgram(source, { language })` accepts `javascript`, `python` or `text` and returns versioned, value-free findings, counts, state and coverage limitations. Text mode checks only secret/personal-data candidates. Browser JavaScript/TypeScript and Python checks use bounded lexical patterns, not a full parser, type checker or dependency/data-flow analysis.

The four code-rule families flag places to review, not proven vulnerabilities:

- Dynamic evaluation can interpret supplied strings as code. Review the source of the input and whether evaluation is necessary. [MDN: eval](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/eval).
- HTML assignment can interpret attacker-controlled markup. Review the trust boundary and sanitization before treating a finding as exploitable. [MDN: innerHTML](https://developer.mozilla.org/en-US/docs/Web/API/Element/innerHTML).
- Shell invocation requires careful handling of untrusted arguments; merely invoking a process does not prove injection. [Python subprocess security considerations](https://docs.python.org/3/library/subprocess.html#security-considerations).
- Disabling server-certificate verification changes the TLS trust check. Review the actual API and configuration. [Node.js TLS options](https://nodejs.org/api/tls.html).

Aliases, interpolation, dynamic construction, incomplete syntax and external dependencies can be missed. Comments/strings are masked for code rules, while secret/PII checks still inspect them. A clean report does not establish safety, intercept a running program or activate OS-wide protection. The separate native `security.inspectCode` endpoint and existing Platform guard retain their own authentication and execution boundaries; see [scope, usage and validation](../../docs/spider-guard.md).

## Hugging Face Agent screening

Noah consults [Hugging Face malware scan metadata](https://huggingface.co/docs/hub/en/security-malware) for a fixed commit before importing code, storing or reusing a Mac source checkout, or preparing a public Gradio Space connection. Spider reads the Hub tree without sending credentials or running repository code. A finding, missing antivirus result, incomplete coverage, or scan API failure stops the operation. ZIP imports and local acquisitions compare the Hub file list with the source manifest and return a scan receipt for that commit. Reconnecting checks the current Hub result again. Repositories beyond 12 tree pages of up to 50 entries, or with files at the Hub scanner’s 2 GB limit, stop with a size or file-count error.

The receipt describes the Hub's scan coverage for repository files. A hosted Gradio Space can serve a different build or load external dependencies at runtime. The check does not attest to those live bytes or dependencies.
