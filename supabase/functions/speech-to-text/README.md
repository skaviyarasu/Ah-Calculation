# speech-to-text (Supabase Edge Function, KAN-150)

Voice typing on the sales screens. The phone records up to 30 seconds of audio, this function sends it to **Sarvam AI** speech to text and returns the text.

- Only signed-in users with a sales or service permission (`sp_can('use_price_calculator')`, or `vehicle_service_can` view_job_cards / record_own_work; admins included; KAN-218) can call it.
- The Sarvam key stays on the server as the secret `SARVAM_API_KEY`. It is never in the app.
- The app sends `lang=auto` (KAN-151): Sarvam detects Tamil or English (`language_code=unknown`) and writes in mode `codemix`: Tamil words in Tamil script, English words in English. `en-IN` / `ta-IN` are still accepted. Model `saaras:v4`.
- Deploy this function before an app version that sends `auto` goes live.
- Until the function is deployed and the key is set, the app falls back to the phone's own voice typing.

## Set up (once)

1. **Key:** Sarvam dashboard → API keys (https://dashboard.sarvam.ai) → create a key. Do not paste it into chat, code or Jira.
2. **Secret:** Supabase Dashboard → your project → **Edge Functions** → **Secrets** → add `SARVAM_API_KEY` with the key.
   CLI alternative (run it yourself, so the key does not show in any log):
   ```bash
   npx supabase secrets set SARVAM_API_KEY=<the key> --project-ref <project-ref>
   ```
3. **Deploy:**
   ```bash
   npx supabase functions deploy speech-to-text --project-ref <project-ref> --use-api
   ```
   Or Dashboard → Edge Functions → **Deploy a new function** → Via Editor, name `speech-to-text`, paste `index.ts`.
   Keep **Verify JWT** on.

## Cost

Pay as you go, about ₹30 per hour of audio (about ₹0.13 for a 15-second note). Each recording stops at 30 seconds. Watch usage in the Sarvam dashboard; top up before credit runs out (the app then says "run out of credit").

## Errors returned

`{ error, code }` with code `not_signed_in`, `not_allowed`, `not_set_up` (no key / bad key), `no_credits`, `busy`, `bad_audio`, `too_long`, `failed`. Messages per code: `src/lib/speech/cloud.ts`.
