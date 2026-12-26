# The Ninth Bell — local release candidate

**Offline-tested candidate only. Live integration is unverified; this is not an approval to publish or operate a public phone demo.** No external services, credentials, real calls, installation, account changes, deployment, publication or submission were used to prepare it. Offline tests used temporary loopback sockets.

## Audit and exclusions

The audit examined the 36 current-source text files, local Git metadata and Finder metadata, and checked the old snapshot for preservation. No real credentials, user-specific contact information or machine-specific paths were found in current text files. Credential-shaped literals, phone strings and opaque signatures in tests are explicit placeholders or public Twilio/RFC fixtures. The MIT license remains unchanged; credential fields in `.env.example` are blank. There are no bundled third-party packages, fonts, recordings or downloaded media. Finder metadata was not fully decoded and is excluded.

Excluded from this candidate:

- `.git/`, `.DS_Store`, actual `.env` and non-example environment variants.
- Secrets, logs, raw `docs/test-output.txt`, recordings, dependencies and caches.
- The old `release-the-ninth-bell/` snapshot; it stays stale and unchanged in Lantern.
- Stale `docs/ARCHITECTURE.svg`, `docs/DEMO-SHOT-LIST.md` and `docs/DEMO-NARRATION.md`, which describe older model/test details.

The original source and old snapshot are preserved. Runtime code, tests, scripts, configuration example and license are copied byte-for-byte. Only candidate documentation was adapted: `README.md` qualifies planned phone behavior and identifies this candidate; `docs/COMPATIBILITY.md` removes stale packaging/test references; `docs/VERIFICATION.md` and `docs/verification.json` record this candidate's actual run. These adaptations and source hashes are listed in [RELEASE-MANIFEST.json](RELEASE-MANIFEST.json).

## Exact local results

Node **v24.19.0**, 2026-12-26T04:38:21.958Z to 2026-12-26T04:38:23.937Z: **19 JavaScript syntax checks passed; 80 tests passed; 0 failed, cancelled, skipped or todo; exit 0.** Test-runner duration: **1030.090417 ms**, not an audio latency measurement. The tests ran from the candidate root with credential variables absent. Raw output was captured in memory for totals and was not saved as a log. [Verification details](docs/VERIFICATION.md).

## Remaining live limitations

- The narrow `info/agentSpeaking/on-off` playback adapter is provisional. Public references do not fully specify that envelope/state encoding. Unknown or missing playback completion cannot be treated as verified silence; an idle unconfirmed reply ends through the playback watchdog.
- Actual Twilio start/interim/end delivery, event ordering, audible playback and interruption timing remain untested.
- OpenAI model entitlement, real structured outputs, interpretation quality and adequacy of token/time budgets remain untested.
- TLS/WSS ingress and exact external signatures remain untested. Only default Auth Token/HMAC-SHA1 signing is supported; declared shared-key/SHA256 selection is rejected. The custom validator/transport has no external production conformance certification.
- No working judge number, deployment, public repository, demo video or submission is provided.

The [compatibility notes](docs/COMPATIBILITY.md) retain the future validation plan and source-reference links; no external documentation or service was accessed while preparing this candidate.

## Contents and integrity

[RELEASE-CONTENTS.txt](RELEASE-CONTENTS.txt) lists every file. The SHA-256 manifest covers every payload file, including the inventory and these notes; it lists itself separately because it cannot hash itself. Verify the manifest after any future changes. This candidate contains no raw logs or nested snapshot.
