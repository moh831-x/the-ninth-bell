# Operator and hackathon handoff

All items below are **remaining work**, except the local implementation and tests recorded in [VERIFICATION.md](VERIFICATION.md). No public repository, live call, demo recording, deployment, account change or hackathon submission has occurred.

## Real end-to-end call

Use the README's phone-mode setup with existing authorized accounts/credentials and a valid HTTPS/WSS ingress. Verify ConversationRelay onboarding/entitlement, AI terms, provider/voice availability, model access, number capabilities, geographic access and budgets in the actual account. This project does not create or discover credentials. Do not share an Auth Token or API key with judges.

Run this acceptance exercise only after authorization to make calls:

| Check | Evidence to record privately |
| --- | --- |
| Incoming call receives disclosure | Exact time; consent occurs before first OpenAI request |
| `/voice`, `/relay`, `/voice/end` signatures validate | Redacted success/failure metadata; no bodies or headers |
| Voice names and clues are understood | Try natural phrasing beyond the mock vocabulary |
| Three clues lead to Home by Blue | Short redacted summary of the choices and final ending |
| Caller interrupts an early sentence | TTS audibly stops; stale output stays silent; repeat recovers clue |
| New prompt arrives during inference | Only latest turn's action occurs |
| Two callers concurrently choose different paths | No cross-call clues, dialogue or ending |
| LLM timeout/error | Brief retry, no state change, keypad navigation still works |
| DTMF and dangerous north choice | Keys work; explicit confirmation required |
| Stop, disconnect, caller silence and duration cap | Goodbye/termination, state cleared, capacity reclaimed |
| Latency | Measure utterance-end to first audible reply and interruption-to-silence |

Local mocks cannot establish carrier reachability, actual TTS interruption, ASR accuracy, proxy behavior, vendor latency, or billing. Record these as separate results, not as extensions of the offline pass. Disconnects end the story; automatic resume is not supported.

## Public repository

Review the actual event brief for eligibility, dates, category, required Twilio usage, build-period rules, disclosure requirements and permitted team size. Those rules have not been verified here. The title/description are drafts, not a claim of eligibility.

Before separately authorized publication, review every tracked file and the full history for secrets and personal data, keep `.env` excluded, include the MIT license, and publish this source with setup and current verification notes. Add the repository URL to the submission only after it exists. Do not publish test placeholders as working endpoints. No remote was inspected or configured during this work.

## Demo video outline (about 2–3 minutes)

1. **0:00–0:20** — “The Ninth Bell is a voice-first fictional NPC mystery. The caller changes the outcome by listening.” Show the storm-night setup.
2. **0:20–1:10** — In an authorized real call, consent and ask naturally for two clues. Interrupt Mara, then ask to repeat. Show an understated caption explaining cancelled inference and unheard text.
3. **1:10–1:45** — Find the third clue, explain the protection twist, choose blue light east, and hear the ending.
4. **1:45–2:15** — Briefly show another path: keep the dark and bring Ada home while Wren waits. Show the state diagram and explicit OpenAI configuration without opening `.env`.
5. **2:15–2:40** — Show current test results, privacy defaults, repo/demo access, and remaining limits honestly.

No video or audio has been recorded. If only local rehearsal footage is available, label it **offline mock rehearsal**, and explicitly say the phone path is unverified. Obtain appropriate consent before recording anyone; use only authorized participants, avoid real phone numbers/account IDs on screen, and include captions. Do not suggest a staged transcript is live evidence.

## Judge access

After authorized hosting and real-call validation, provide a working Voice number, access window/timezone, allowed caller regions, any account/trial caller restrictions, and a short greeting/consent guide. Ensure a reviewer can call without developer account credentials. If trial restrictions prevent that, resolve legitimate account access before promising open judge access. Do not ask judges to disable browser security or supply personal credentials.

Give judges the public source URL and captioned video URL, expected 3–5 minute play time, a spoiler-free “say yes, then ask to inspect something” instruction, keypad 0 to exit, and clear provider/data-use information. Provide a secondary labeled local-rehearsal path as a fallback, not a substitute for an advertised phone demo. Monitor availability/costs during the judging window. Any hosting, publication, messaging, recording or submission requires a separately authorized action.

## Submission text draft

**The Ninth Bell — a mystery that asks you to listen.** A fictional lighthouse keeper guides a caller through a storm-night investigation. Three clues reveal why an apprentice darkened a dangerous beam. The caller chooses who comes home and what the village sacrifices. Twilio ConversationRelay handles live phone speech; OpenAI maps free speech into a small deterministic story, keeping clues consistent through interruptions. Consent-first processing, keypad alternatives, bounded sessions and an offline regression suite support a reviewable prototype.

Fill in actual repo, video, tested number, live-call results and event-specific fields only after they exist and have been verified.
