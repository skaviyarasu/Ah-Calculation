# speech-stream (Supabase Edge Function, KAN-152)

Live voice typing: the words show while the salesperson speaks. A WebSocket relay between the phone and **Sarvam realtime speech to text** (`wss://api.sarvam.ai/speech-to-text-realtime/ws`, `saaras:v4`, `language_code=auto`, `mode=codemix`, 16 kHz PCM).

- The phone sends its Supabase session token as the **first message** (never in the URL). The function checks sign-in and a sales or service permission (`sp_can('use_price_calculator')`, or `vehicle_service_can` view_job_cards / record_own_work; KAN-218) before opening Sarvam.
- The Sarvam key stays on the server: secret `SARVAM_API_KEY` (shared with `speech-to-text`).
- Up to 60 seconds of audio per session. Partials are shown live; each finished sentence (after about 1 s of silence) goes into the field.
- If this function is missing or fails to start, the app uses record-and-send (`speech-to-text`) for the rest of the visit.
- Protocol and logic: `relay.ts` (tested in `tests/speech/relay.test.ts`).

## Deploy

Verify JWT must be **off**: a browser WebSocket cannot send the Authorization header, so the function checks the token itself.

```bash
npx supabase functions deploy speech-stream --project-ref <project-ref> --use-api --no-verify-jwt
```

## Cost

Same as `speech-to-text`: Sarvam pay as you go, about ₹0.49 per minute, billed per second.
