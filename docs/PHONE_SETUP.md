# Real prototype: missed call on your Android → WhatsApp chatbot

Your Android phone does the phone and WhatsApp parts; the deployed app decides what to say.

```
Missed call ──► MacroDroid ──► /api/hooks/missed-call ──► first message ──► MacroDroid sends it on WhatsApp
Customer replies on WhatsApp ──► AutoResponder ──► /api/hooks/autoresponder ──► FAQ or AI answer ──► AutoResponder replies
```

> **Read first**
> - This sends **real** WhatsApp messages from **your own WhatsApp**. WhatsApp's terms don't allow automated messages from a normal account, so the number could be restricted. **Use a spare SIM / test number**, not your main one.
> - Real phone numbers break the hackathon rule "no real phone numbers". Check with your mentor before demoing it; the simulated version stays available.
> - Customer numbers are stored in the app's database (Upstash on Vercel), never in the GitHub repo.

## 1. Deploy the app (once)

Follow `docs/DEPLOY.md`, then add these environment variables in Vercel and redeploy:

| Variable | Value |
|---|---|
| `HOOK_SECRET` | a long random password only your phone knows (e.g. from a password generator) |
| `DEFAULT_OPERATOR_ID` | `concept-operator` (or add `?op=` to every hook URL) |
| `PHONE_COUNTRY_CODE` | `91` |
| `GEMINI_API_KEY` | needed for questions the FAQ doesn't cover |

Upstash Redis is required: without it the app forgets missed calls.

Check it: open `https://<your-app>.vercel.app/api/hooks/missed-call` in a browser. `{"error":"wrong secret"}` means it's ready.

## 2. Missed call → first WhatsApp message (MacroDroid)

Install **MacroDroid** from the Play Store and give it the phone and notification permissions it asks for.

Add a macro:

1. **Trigger:** *Call Missed* → choose **Non-contacts** (so friends and family are never messaged).
2. **Action:** *HTTP Request*
   - Method `POST`
   - URL `https://<your-app>.vercel.app/api/hooks/missed-call?reply=link`
   - Header `x-hook-secret` = your `HOOK_SECRET`
   - Body (JSON): `{"phone": "{call_number}"}`
   - Save the response body into a new string variable, e.g. `wa_link`
3. **Constraint / If:** `wa_link` is not empty. The app returns an empty answer when the same number missed you in the last 30 minutes, so they get one message, not five.
4. **Action:** *Open Website / URL* → `{v=wa_link}` (or however your MacroDroid version inserts the variable). WhatsApp opens on that chat with the message typed in.
5. **Action:** *UI Interaction* → *Click* on the WhatsApp **Send** button (pick it with MacroDroid's "identify" helper while a chat is open). This is what makes it fully automatic.

Step 5 depends on your WhatsApp version and screen. Test it a few times. If it's unreliable, leave it out and tap Send yourself; it's still one tap.

## 3. Customer replies → FAQ / AI answers (AutoResponder for WhatsApp)

Install **AutoResponder for WhatsApp** (by the autoresponder.ai developer) and allow notification access. WhatsApp notifications must be on.

Add a rule:

1. Received message: **All** (top-right button).
2. Reply: enable **Connect your web server** and set
   - URL `https://<your-app>.vercel.app/api/hooks/autoresponder`
   - Header `X-Hook-Secret` = your `HOOK_SECRET`
3. Leave groups off.

Check it: AutoResponder's test message should come back as "OkGhumo AI Desk is connected…".

The app only answers people whose call you missed in the last 7 days. Everyone else (contacts, friends, groups) gets no reply from it, even though AutoResponder sends it every message.

## 4. Running it

- **Today screen → Missed calls:** real calls show an orange "Real call" tag, whether they replied, and their last message.
- **"I'll reply myself (stop the desk)":** the desk stops replying to that person, so you can chat with them directly. Their messages still show on Today. Press it again to hand back.
- **Questions the desk didn't know:** answer them in **Needs you**, then press **"Send from your WhatsApp"** under that missed call. WhatsApp opens with your answer typed in.
- **If the AI fails** (no key, quota): the customer gets "Thanks for your message! We'll get back to you shortly." and a follow-up appears in Needs you.

## Troubleshooting

| Symptom | Check |
|---|---|
| Nothing happens on a missed call | MacroDroid has call-log permission; the trigger is "Non-contacts"; the caller's number isn't hidden |
| `401 wrong secret` | header name and value exactly match `HOOK_SECRET` |
| WhatsApp opens but doesn't send | step 5 (UI Interaction) needs to be re-picked for your WhatsApp version |
| No replies to the customer | AutoResponder notification access; WhatsApp notifications on; the person's call was missed in the last 7 days; desk not stopped for them |
| Replies say "we'll get back to you" | the AI key is missing or out of free quota; see Needs you |
