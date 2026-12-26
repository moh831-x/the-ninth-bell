# Data handling

The story is fictional. It never needs a name, location, phone number, identity, or emergency details. The opening identifies the AI experience, discloses Twilio voice processing and subsequent OpenAI interpretation, discourages personal details, and asks for an explicit yes/keypress before OpenAI is used. A caller may leave immediately. The application itself does not provide emergency assistance.

| Data | Handling in this application |
| --- | --- |
| Raw call audio | Not received, recorded, or saved by the application |
| Twilio setup metadata including From/To/CallSid | Validated as needed, then discarded; not forwarded to OpenAI |
| Caller transcript before consent | Checked locally for consent/exit, not sent to the LLM |
| Consented current utterance | Sent to OpenAI with clue names, pending choice and ending only; discarded after processing |
| Story state and last authored response | In process memory for the active socket; reset on exit, disconnect or timeout |
| Heard prefix on interruption | Matching portion of authored narration only; never sent as conversation history |
| Logs | Startup mode/provider/listen address only; no transcripts, phone identifiers, signatures, vendor bodies or secrets |
| Browser rehearsal | Session-local DOM only; no cookies, localStorage, analytics or microphone; page reload starts over |

Offline mode uses no remote APIs and does not read credential environment variables. Optional browser speech uses a voice marked `localService`; if none is available, its checkbox is disabled. It is off by default. Browser/OS behavior is outside this code's control; text-only rehearsal is the most private option.

Real phone mode necessarily sends audio to Twilio and its configured speech services (Deepgram transcription and Google synthesis), and consented text to OpenAI. `store:false` requests that OpenAI not store the completion for retrieval; it is **not** a promise of zero vendor retention or absence of abuse-monitoring logs. Twilio call metadata, provider retention, ingress logs and account settings are outside this application's control. Inspect the providers' current policies and your account settings before offering public access.

“Delete my data” and keypad 0 cancel work and clear application state. They do not erase Twilio/OpenAI/ingress records. Node garbage collection is not secure memory wiping. Disable request-body and sensitive-header logging in any future ingress; avoid third-party observability integrations without a separate data review. No server `.env` is ever served. Only three allowlisted static assets are exposed in offline mode; phone mode serves no rehearsal assets.

Keep `.env` private and excluded from Git. Never put real secrets, phone numbers, call SIDs or real caller transcripts into test fixtures, screenshots, demo footage or issue reports. The existing test fixtures use public documentation examples and clearly synthetic identifiers. This is a technical data-flow description, not a legal determination of recording/consent requirements.
