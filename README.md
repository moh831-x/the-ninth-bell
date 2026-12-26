# The Ninth Bell

**A voice-first fictional lighthouse mystery, built locally in Lantern for a Twilio Voice AI hackathon entry.**

The caller joins Mara Vale on a storm-night watch. Her apprentice Ada is missing, the lighthouse is dark, and the relief boat Wren is approaching. Read the logbook, listen to an iron bell, and inspect a deliberately shuttered lens. Decide whether to guide both home, rescue Ada while delaying the boat, or risk the old north bearing.

**Publication update:** This candidate was uploaded to a public repository after its local audit. The release manifest records the original snapshot; this README was updated afterward. Live phone integration remains unverified.

This is a working local prototype with a phone integration, not a submitted or live-tested entry. No account changes, credentials, calls, deployment, public repository, or demo recording were made. See [verification](docs/VERIFICATION.md) for exact test results and limits.

This folder is a fresh **local release candidate** from the current Lantern source. See [RELEASE-NOTES.md](RELEASE-NOTES.md) for its audit, exact included files and independent offline verification. The old snapshot, raw logs and stale architecture/demo files are excluded. **The live phone integration remains unverified, including the provisional playback-event adapter.**

## Run locally — no installation

Requires an existing **Node.js 24+** runtime. There are **zero runtime or development dependencies** and no build step. Run these from the Lantern project folder:

```sh
node scripts/check.mjs
node --test --test-concurrency=1 test/*.test.mjs
node scripts/rehearse.mjs
node src/server.mjs
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The default is a loopback-only text rehearsal with an explicitly labeled keyword mock. It sends nothing to Twilio or OpenAI and requests no microphone access. Optional local speech playback uses only a device voice reported by the browser as local; availability varies. That playback is not a phone/Twilio test. Tests briefly bind random loopback ports; sandboxed runners may need local listening permission.

The web rehearsal has free text, suggested choices, an interruption button, repeat, visible clue progress, and all three endings. `Ctrl+C` stops the server. Nothing is saved between watches. The same engine powers the terminal transcript, browser, and phone integration.

## How to play

Say **yes** or press **1** at the disclosure. Explore in any order: “read the logbook,” “listen at the bell,” “inspect the lens.” Try “what do we know?” or “was Ada protecting the boat?” Ask for help or repeat at any time. The phone path is configured to allow speech interruption and cancel pending work; actual phone playback and timing remain unverified.

The final choices are blue light east, keep the lighthouse dark and guide Ada by bell, or relight the existing north beam. Blue light requires all three clues. The north beam requires a separate warning and confirmation. The bell route trades tonight's supplies for Ada's safe return. The storm advances with new clues, not elapsed seconds, so callers have time to think. A typical playthrough is intended to take 3–5 minutes; actual phone timing has not been measured.

| Key after consent | Action |
| --- | --- |
| 1 / 2 / 3 | Logbook / listen at bell / inspect lens |
| 4 / 5 / 6 | Blue light east / keep dark / request north beam |
| 7 / 8 | Confirm north / cancel |
| 9 / * / # | Repeat / help / recap |
| 0 | End the call and clear application state |

“Stop,” “hang up,” and “delete my data” also end locally without using the LLM. Explicit voice consent and DTMF controls work during an LLM outage. Use the keypad if free speech is not understood.

## Real phone mode — future setup

This section describes remaining operator work; none of it was performed. Use existing accounts and credentials only when separately authorized. No Twilio REST client or outbound-calling code is included.

1. Copy [.env.example](.env.example) to a local `.env` and fill it privately. Set `APP_MODE=twilio`, `LLM_PROVIDER=openai`, an existing `OPENAI_API_KEY`, an existing `TWILIO_AUTH_TOKEN`, and `PUBLIC_ORIGIN=https://your-existing-host.example` (no slash or path). Never commit `.env`.
2. Make this service reachable through an existing HTTPS/WSS ingress with a valid public certificate and WebSocket upgrades. It must preserve `/voice`, `/voice/end`, `/relay`, and `X-Twilio-Signature`. The app stays on loopback unless `APP_HOST` is explicitly changed. No tunnel, proxy, certificate, or software is installed here.
3. Start `node --env-file=.env src/server.mjs`. Phone mode disables the browser rehearsal and requires signed requests. `GET /healthz` is a content-free liveness endpoint. Ingress must route signed form `POST /voice` and `POST /voice/end`, plus `GET /relay` upgrades, to this process.
4. In an authorized Twilio account, complete ConversationRelay onboarding and any required AI feature terms. Point an existing Voice-capable number or TwiML App's incoming Voice webhook at `https://your-existing-host.example/voice`, method **POST**. Check entitlement, selected speech-provider/voice availability, number access, and spending limits.
5. Only with authorization, make an inbound test call, accept the disclosure, discover three clues, interrupt a clue mid-sentence, say repeat, and finish an ending. Also check DTMF, stop, a silent caller, the four-second LLM timeout, and two simultaneous callers. Do not disable signature validation to get a call working. See [handoff](docs/HANDOFF.md).

The LLM provider is **OpenAI**, configured with `LLM_MODEL=gpt-6-luna` and `LLM_REASONING_EFFORT=none`. Both remain configurable; an empty reasoning setting omits that parameter for a different model family. The default is the documented successor to the retiring GPT-4.1 mini snapshot. Its fixed endpoint is `https://api.openai.com/v1/chat/completions`; no compatible-provider substitution is hidden in the app. Model access, interpretation quality and latency still need an authorized live check. The request uses strict JSON output with an allowlisted `action`, `store:false`, a 64-token completion limit, and a four-second default deadline. Non-default model/reasoning combinations require their own compatibility and budget review. See [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna), [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create), and [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

## Architecture and deliberate tradeoffs

```mermaid
flowchart LR
    A[Caller] <-->|audio| T[Twilio ConversationRelay]
    T <-->|signed WSS: prompts and text| S[Per-socket relay session]
    S -->|consented utterance + minimal state| L[OpenAI intent classifier]
    L -->|validated action enum| S
    S --> E[Deterministic mystery engine]
    E -->|short authored narration| S
    B[Local rehearsal] <-->|loopback WS + keyword mock| S
```

The LLM provides natural-language intent understanding; it does not write arbitrary NPC monologues or decide outcomes. The engine owns prerequisites, discoveries, dangerous-choice confirmation, and endings. This makes the mystery reproducible and constrains prompt injection. Interpretation can still be wrong: confirmations, evidence gates, repeat, and keypad alternatives limit the consequences. The offline mock is deliberately simple and does not demonstrate LLM quality.

The classifier returns a tiny JSON result before authored narration is emitted in whitespace-preserving chunks with a final marker. It does **not** stream LLM prose. This trades some first-token latency for consistent clues and bounded speech. Caller actions commit atomically after interpretation; interrupting the narration does not undo an action. Repeat replays its explanation without advancing the story. No assistant history is sent to OpenAI, so unheard narration is never presented as something the caller heard. See [protocol notes](docs/PROTOCOL.md).

The dependency-free WebSocket transport is intentionally small and tested for the supported text-frame subset. It supports fragmentation, ping/pong, UTF-8 validation, masked client frames, message bounds, and disconnect cleanup. It has not passed an external WebSocket conformance suite. Twilio recommends its SDK request validator; this no-install prototype uses the documented algorithm through Node crypto, checked against Twilio's published example. An authorized production-hardening pass should evaluate established transport and SDK packages before public operation.

Sessions are independent, memory-only, limited to eight simultaneous sockets by default, 48 interpreted story turns, 600 events/minute (including partial speech/events), five seconds to setup, and ten minutes total. In phone mode, the 90-second silence timer starts only after reported playback completion; the 20-second exit grace starts after reminder playback completes. Missing confirmation ends conservatively after `PLAYBACK_TIMEOUT_MS` (default 60 seconds), rather than guessing that speech finished. **The narrow speaker-event payload adapter remains an unverified assumption; see the compatibility report before attempting a real call.** Offline mode starts these timers after text delivery, which is not an audio test. These are application resource limits, not measured service capacity. Reconnect/resume, persistence, provider failover, distributed rate limits, and multi-instance affinity are not implemented. An interrupted connection ends the watch; do not promise resume.

## Project map

| Path | Purpose |
| --- | --- |
| `src/story.mjs` | Original fiction, rules, deterministic transitions |
| `src/session.mjs` | ConversationRelay lifecycle, cancellation and state isolation |
| `src/llm.mjs` | Explicit OpenAI adapter and offline mock |
| `src/twilio.mjs` | Signed request validation and TwiML |
| `src/websocket.mjs` | Bounded, dependency-free text WebSocket server |
| `src/server.mjs` | HTTP routes, authenticated upgrades and loopback rehearsal |
| `public/` | Accessible, responsive rehearsal with optional local speech |
| `test/` | Story, mocked provider, interruption, concurrency and transport tests |
| `docs/` | Protocol, privacy, verification and submission handoff |

Original code, story, and inline SVG artwork are licensed under [MIT](LICENSE). Twilio, OpenAI, and speech-provider services remain subject to their own terms. No third-party music, recordings, fonts, images, or downloaded software are bundled.
