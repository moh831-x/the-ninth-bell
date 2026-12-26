# Protocol review

Checked against official documentation on **2026-12-25**. This is a documentation review plus mocked local verification, not Twilio certification or a live call.

| Contract used | Implementation |
| --- | --- |
| TwiML: `Connect` contains `ConversationRelay` with a `wss://` URL | `src/twilio.mjs` |
| `setup` establishes one socket-owned session | `src/session.mjs` |
| Final `prompt.voicePrompt`, gated by `last === true` | Partial speech signals cancel pending work; hypotheses are never concatenated or executed |
| `dtmf.digit` | Local consent, navigation, confirmation and exit |
| `interrupt.utteranceUntilInterrupt` | Abort inference, invalidate pending output, retain only a matching heard prefix |
| Outbound `text` with `token` and one final `last:true` | Preserve whitespace; boolean `interruptible:true`, `preemptible:false` |
| `end.handoffData` | JSON string containing only an application reason |
| `error` | Bounded recovery for documented nonfatal cases; fatal/unknown coded failures end safely; descriptions are not reflected |

Source: [ConversationRelay WebSocket messages](https://www.twilio.com/docs/voice/conversationrelay/websocket-messages). Chunks are text, never raw audio or Media Streams `media`/`clear` events. No fabricated stop-audio command is sent. Twilio handles interrupted playback; generation counters prevent late asynchronous results from speaking afterward. A successful action remains completed even if its narration was cut short; repeat explains it again.

TwiML sets `interruptible="any"`, `reportInputDuringAgentSpeech="any"`, `dtmfDetection="true"`, `partialPrompts="true"`, `includeInPrompt="turn-state"`, `events="speaker-events"`, `preemptible="false"`, and `applicationReconnect="false"`. Speech-start/interim signals abort pending work without interpreting partial words. Input reporting and playback interruption are distinct settings. Per-message flags remain boolean. Speech providers remain Deepgram `nova-3-general` and Google `en-US-Chirp3-HD-Aoede`, with `en-US` language. Sources: [TwiML reference](https://www.twilio.com/docs/voice/twiml/connect/conversationrelay) and [turn-state reference](https://www.twilio.com/docs/voice/conversationrelay/turn-detection#receive-turn-state).

The disclosure is sent on setup. Silence timing follows playback confirmation, not token sending; the reminder grace also follows playback. The provisional `info/agentSpeaking/on-off` adapter is **not fully specified by the reviewed public reference and has not been live validated**. Unrecognized/unpaired events cannot start silence timing; the playback watchdog and total duration limit remain active. Offline timers follow text delivery only. A signed Connect action supplies goodbye/hangup. Source: [Twilio best practices](https://www.twilio.com/docs/voice/conversationrelay/best-practices). Details and limitations: [compatibility report](COMPATIBILITY.md).

Both form POST routes and the WebSocket upgrade require `X-Twilio-Signature` (Node exposes the header name in lowercase). Validation uses the configured external URL, never untrusted Host or forwarded headers. The upgrade validates the exact derived `wss://.../relay`; POST validation uses the exact HTTPS callback URL plus all form fields. The published known-answer fixture passes. Sources: [ConversationRelay onboarding](https://www.twilio.com/docs/voice/conversationrelay/onboarding) and [Twilio request security](https://www.twilio.com/docs/usage/security).

The validator supports default Auth Token/HMAC-SHA1 signing only. Both HTTP callbacks and the WebSocket upgrade explicitly reject `X-Twilio-Webhooks-Signature-Settings`; shared-key/SHA256 selection is not silently treated as default signing. No alternate key or URL is attempted. A proxy changing scheme/path/slash can break validation. Real ingress signatures remain unverified. Do not log sensitive headers or disable validation. Source: [signing-key selection](https://www.twilio.com/docs/usage/webhooks/webhooks-security#find-out-which-secret-signed-a-request).

Interruption events do not carry an application generation ID. The app relies on WebSocket ordering and uses only a matching prefix for delivery tracking; an unmatched prefix becomes unknown. This is deliberately conservative. No provider request includes previous assistant output or an assumed playback history. A caller can rediscover or repeat any interrupted clue.
