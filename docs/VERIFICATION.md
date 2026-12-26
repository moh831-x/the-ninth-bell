# Fresh candidate verification

This records an independent run from this candidate's own root, using existing Node **v24.19.0**. It does not reuse the original source run as evidence.

| Check | Exact result |
| --- | --- |
| Started / completed (UTC) | 2026-12-26T04:38:21.958Z / 2026-12-26T04:38:23.937Z |
| JavaScript syntax | **19 files checked; exit 0** |
| Runtime dependencies | **0** |
| Offline suite | **80 tests; 80 pass; 0 fail; 0 cancelled; 0 skipped; 0 todo; exit 0** |
| Test-runner duration | **1030.090417 ms**; not phone latency |
| Credentials passed in test environment | **None** |
| Real OpenAI / Twilio requests or calls | **Not performed** |
| Deployment, publication, account changes or submission | **Not performed** |
| Raw TAP/log files retained | **None** |

Exact test command:

```sh
node --test --test-reporter=tap --test-concurrency=1 test/compatibility.test.mjs test/llm.test.mjs test/server.test.mjs test/session.test.mjs test/story.test.mjs test/twilio.test.mjs test/websocket.test.mjs
```

Syntax command: `node scripts/check.mjs`. Machine-readable results: [verification.json](verification.json). The suite uses synthetic events, mocked provider responses and temporary loopback sockets. It covers story consistency, interruptions, concurrent sessions, timeout/failure handling, signature checks and the provisional playback adapter.

Passing these checks does not establish real model access or behavior, carrier reachability, actual ASR/TTS, audible interruption latency, ingress signatures or production capacity. The speaker-event `info/agentSpeaking/on-off` adapter remains an explicitly unverified assumption; the mock fixtures are not captured Twilio events. See [COMPATIBILITY.md](COMPATIBILITY.md).

No browser or audio walkthrough was repeated for this candidate. Source, tests and runtime configuration are copied unchanged. Candidate-only documentation changes distinguish this run, omit raw logs and avoid references to stale presentation assets. See [release notes](../RELEASE-NOTES.md) and the [exact inventory](../RELEASE-CONTENTS.txt).

For a future log-free verification, use the commands above. The included `scripts/verify.mjs` generates raw TAP output if run later; that output must be excluded and the manifest regenerated before packaging again.
