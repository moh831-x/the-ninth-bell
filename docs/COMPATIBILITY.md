# Compatibility notes for this release candidate

This candidate retains the current compatibility changes and their documented limitations. It has not made a real call or OpenAI request, and has not been deployed or published. The original source and older snapshot are preserved outside this candidate. See [candidate verification](VERIFICATION.md) and [release notes](../RELEASE-NOTES.md).

## Changes grounded in official references

| Area | Change and evidence |
| --- | --- |
| Model | Default is now configurable `gpt-6-luna`, with `LLM_REASONING_EFFORT=none`. The [deprecation schedule](https://developers.openai.com/api/docs/deprecations) lists it as the replacement for GPT-4.1 mini, scheduled to shut down January 14, 2027. The [model reference](https://developers.openai.com/api/docs/models/gpt-6-luna) lists Chat Completions, Structured Outputs and `none` reasoning support. The same strict action schema, 64-token cap and four-second deadline remain. Empty reasoning configuration omits the parameter for other model families. |
| Silence lifecycle | Phone-mode timing waits for playback confirmation; the exit grace waits for reminder playback confirmation. Caller input cancels both. Missing confirmation uses a separate 60-second resource watchdog, not a fabricated speech-end time. This follows the timing principle in [Twilio best practices](https://www.twilio.com/docs/voice/conversationrelay/best-practices#handling-caller-silence). Text-only rehearsal follows text delivery and is not audio evidence. |
| Inference interruption | TwiML now requests `partialPrompts=true` and `includeInPrompt=turn-state`. Partial speech cancels pending inference and unsent text once per utterance; only final words reach intent classification. No hypothetical ASR fragments become story actions. See [documented turn-state prompts](https://www.twilio.com/docs/voice/conversationrelay/websocket-messages#prompt-message-with-turn-state). Event delivery/order still requires live verification. |
| Relay errors | Recoverable cases include 64107, 64111, 64112, uncoded update rejections and message-level invalid interruptible/preemptible flags. Recovery stops stale work, preserves requested story state, and emits no automatic retry. Three consecutive recoverable errors end the watch; valid caller input resets the budget. Fatal/unknown coded errors still end; conditional 64106 is handled conservatively. See [Twilio's message validation and error table](https://www.twilio.com/docs/voice/conversationrelay/websocket-messages#conversation-relay-error-codes). |
| Signing | Auth Token/HMAC-SHA1 validation is retained for both signed form POST routes and WSS upgrades. The documented shared-key selection header is now explicitly rejected, including an otherwise valid default signature. No bypass, alternate key, scheme substitution or URL fallback was added. See [Twilio signing-key selection](https://www.twilio.com/docs/usage/webhooks/webhooks-security#find-out-which-secret-signed-a-request). |

## Explicit unverified assumptions

**The live playback adapter is provisional.** The [TwiML reference](https://www.twilio.com/docs/voice/twiml/connect/conversationrelay) documents the `speaker-events` subscription and names `agentSpeaking` / `clientSpeaking`, but the reviewed public reference does **not fully specify their wire envelope and state values**. The source's narrow adapter expects `{type:"info", name:"agentSpeaking", value:"on"}` followed by `value:"off"`. This is an implementation assumption exercised by synthetic tests, not a claimed documented payload example or captured Twilio event. No third-party provider's event contract is treated as Twilio evidence.

An `off` notification must follow a matching `on`, all text must be queued, and the session generation must still match. Unknown values and unpaired/stale notifications do not arm silence timing. An otherwise idle reply awaiting confirmation ends with `playback-unconfirmed` after `PLAYBACK_TIMEOUT_MS` (default 60000). Caller activity cancels that wait; the total session cap remains active. **Confirm or correct the adapter from authoritative payload details before advertising a live phone experience.** Events lack application generation IDs, so delayed event ordering across turns also remains a live-test concern. Generation checks constrain stale work but do not prove provider event attribution.

The documented partial-prompt settings support early inference cancellation in code. Actual start/interim/end payloads, their timing with Nova-3, and interruption latency are unverified. The custom WebSocket transport has no external conformance certification. Shared-key/SHA256 signing is still unsupported, and the custom validator remains a deliberate no-install deviation from Twilio's SDK recommendation. Exact public URL/signature behavior behind a real TLS ingress remains unverified; do not disable checks to make it connect.

Model availability for a particular account, real schema compliance, classification quality, throughput, pricing and the adequacy of the token/time budgets are not established by mocks. A non-default model or reasoning level needs its own parameter/budget review; extra reasoning can consume the completion limit.

## Offline validation

The candidate is tested independently from its own root. Exact candidate results are in [VERIFICATION.md](VERIFICATION.md) and [verification.json](verification.json). Raw TAP logs are deliberately excluded. Source-run historical totals are not presented as candidate evidence.

## Minimal future live plan — all pending

1. With separate authorization, verify an existing model entitlement, default signing configuration, ConversationRelay onboarding and HTTPS/WSS ingress. Preserve exact URLs and all signatures.
2. Confirm actual speaker-event envelopes and start/stop ordering first; check that silence starts after audible playback and the reminder grace follows its completion. Verify the missing-event watchdog and avoid promoting the provisional format to fact.
3. In an authorized inbound call, consent, discover clues and reach an ending. Check a real strict JSON action response; interrupt during TTS and separately during pending interpretation, then repeat and exit by keypad. Confirm the signed ending callback.
4. Exercise independent concurrent callers, controlled provider timeout/failure, caller silence and disconnect cleanup. Record only appropriately consented/redacted evidence and measured timing. Never put keys, signatures, phone identifiers or raw caller bodies into reports.

Stale architecture/demo materials are excluded from this candidate. No source file or older snapshot was changed to prepare it. This is an offline-tested local candidate, not evidence of a successful live integration.
