# WhatsApp desk on the phone only (no server, no website)

Generated 2026-12-05 by `npm run phone-rules` for **CONCEPT activity operator (name TBD by team)**. Change your answers in the app's Listings (or the JSON file) and run it again; don't edit this file.

**What this does:** after a missed call your phone sends a WhatsApp welcome, and AutoResponder answers common questions from the rules below. **What it can't do** (that needs the full app): recognise returning customers or bookings, ticket numbers, the owner screen, adding new answers with approval, and AI.

> Use a spare SIM with its own WhatsApp, not your main number. Automatic WhatsApp replies from a normal account break WhatsApp's rules, so the number could be blocked.
> Real phone numbers break the hackathon's "no real phone numbers" rule: ask your mentor before demoing.

## Part 1. The welcome message after a missed call (MacroDroid)

1. Install **MacroDroid** from the Play Store. Allow it to see calls and notifications when it asks.
2. Tap **Add Macro**.
3. **Trigger:** Call / SMS → **Call Missed** → choose **Non-contacts** (so friends and family get nothing).
4. **Action:** **Open Website / URL**, and paste this as the address (it already contains the welcome text):

```text
https://wa.me/{call_number}?text=Namaste!%20Sorry%20we%20missed%20your%20call.%20This%20is%20CONCEPT%20activity%20operator%20(name%20TBD%20by%20team)%20on%20WhatsApp.%20How%20can%20we%20help%20you%3F%0ATrips%3A%20Pune%20to%20Kashmir.%0AJust%20type%20your%20question%2C%20e.g.%20price%2C%20what's%20included%2C%20duration%2C%20cancellation.%0AReply%200%20any%20time%20to%20talk%20to%20a%20person
```

   If MacroDroid shows `{call_number}` differently on your phone, pick it from the **[...]** magic-text button instead of typing it.
5. **Action:** **Wait** → 2 seconds.
6. **Action:** **UI Interaction** → **Click** → use **Identify** while a WhatsApp chat with typed text is open, and tap WhatsApp's **Send** button. (Skip steps 5–6 if they don't work on your phone; then you tap Send yourself.)
7. Name the macro "Missed call welcome" and save it.

The welcome the customer gets:

```text
Namaste! Sorry we missed your call. This is CONCEPT activity operator (name TBD by team) on WhatsApp. How can we help you?
Trips: Pune to Kashmir.
Just type your question, e.g. price, what's included, duration, cancellation.
Reply 0 any time to talk to a person
```

**If WhatsApp says the number isn't on WhatsApp:** the caller's number came without the country code (e.g. `98…` instead of `9198…`). In MacroDroid, before step 4, add **Variables → Text manipulation** to remove the `+` and, for 10-digit numbers, put `91` in front.

## Part 2. Answers to customers' messages (AutoResponder for WhatsApp)

1. Install **AutoResponder for WhatsApp** from the Play Store. Allow **notification access**, and keep WhatsApp notifications **on**.
2. Create the rules below **in this order** (the first rule that matches wins). For each rule:
   - **Received message:** choose **Contains** (for rule 1, **Exact**), and enter the phrases. If your version accepts several phrases separated by `//`, paste the line as it is; otherwise make one rule per phrase with the same reply.
   - **Reply message:** paste the reply exactly.
   - Turn **groups off**. If your version lets a rule ignore your saved contacts, turn that on.
3. Send AutoResponder's own **test message** to check a rule replies.

### Rule 1: "0" → a person
Received message (**Exact**):
```text
0
```
Reply:
```text
Thanks! I've passed this to our team.
We will call you shortly.
Office hours: 8am - 11pm.
```

### Rule 2: asks for a person, a refund or complains → a person
Received message (**Contains**):
```text
talk to a person//customer care//customer service//call me//call back//insaan//baat karni hai//baat karao//refund chahiye//money back//paisa wapas//complaint//complain//fraud
```
Reply:
```text
Thanks! I've passed this to our team.
We will call you shortly.
Office hours: 8am - 11pm.
```

### Rule 3: What trips and activities do you offer?
Received message (**Contains**):
```text
what trips and activities do you offer//which trips do you have//what activities//trips list//kaun kaun se trip//tour packages//what packages
```
Reply:
```text
We offer: Pune to Kashmir.
```

### Rule 4: What is the price?
Received message (**Contains**):
```text
what is the price//price//cost//rate//charges//fees//price kya hai//trip cost//package price//kitna paisa
```
Reply:
```text
₹7,999 per person
```

### Rule 5: How long is the trip?
Received message (**Contains**):
```text
how long is the trip//duration//how many days//kitne din//how long//trip length
```
Reply:
```text
15 days
```

### Rule 6: What is the route?
Received message (**Contains**):
```text
what is the route//route//where does the trip go//kahan se kahan//start and end
```
Reply:
```text
Pune to Kashmir
```

### Rule 7: What is included?
Received message (**Contains**):
```text
what is included//inclusions//what's included//kya kya included//includes//package includes//food and stay included
```
Reply:
```text
Included: Transport, Safety gear, Certified guide, Meals, Stay.
```

### Rule 8: What is not included?
Received message (**Contains**):
```text
what is not included//exclusions//not included//excluded//extra charges//kya included nahi
```
Reply:
```text
Not included: Photos, Videos, Wetsuit, Entry tickets, Permits, Insurance.
```

### Rule 9: What documents are needed?
Received message (**Contains**):
```text
what documents are needed//documents//which documents//id proof//documents required//kaunse documents//papers needed
```
Reply:
```text
Please carry: Government ID, Medical certificate.
```

### Rule 10: What is the cancellation policy?
Received message (**Contains**):
```text
what is the cancellation policy//cancellation policy//cancel policy//cancel kar sakte//cancellation rules
```
Reply:
```text
Cancellation policy: Cancellation allowed up to 24 hours before the trip.
```

### Rule 11: What is the refund policy?
Received message (**Contains**):
```text
what is the refund policy//refund policy//refund rules
```
Reply:
```text
Refund policy: No refund.
```

### Rule 12: How do I pay?
Received message (**Contains**):
```text
how do i pay//payment//advance payment//how to pay//payment kaise//booking amount//deposit//advance kitna
```
Reply:
```text
Payment: 30% advance payment, non-refundable.
```

### Rule 13: Where is the meeting point?
Received message (**Contains**):
```text
where is the meeting point//meeting point//pickup point//where do we meet//kahan milna//starting point//pickup location
```
Reply:
```text
Meeting point: At Pune station.
```

### Rule 14: What should I bring?
Received message (**Contains**):
```text
what should i bring//what to bring//what to carry//packing list//kya lana//kya leke aana//things to carry
```
Reply:
```text
What to bring: Details will be shared on the WhatsApp group.
```

### Rule 15: What about the weather?
Received message (**Contains**):
```text
what about the weather//weather//weather policy//mausam//rain policy
```
Reply:
```text
Weather: Winter
```

### Rule 16: What are your office hours?
Received message (**Contains**):
```text
what are your office hours//office hours//timings//open time//when are you open//kab tak open//working hours
```
Reply:
```text
Our office hours: 8am - 11pm.
```

### Rule 17: Which languages do you speak?
Received message (**Contains**):
```text
which languages do you speak//languages//speak hindi//hindi mein baat//language
```
Reply:
```text
We speak Hindi, English, Hinglish.
```

### Rule 18: Where are you located?
Received message (**Contains**):
```text
where are you located//location//where are you//address//office location//kahan ho
```
Reply:
```text
We are based in Pune.
```

### Rule 19: Do you have any offers?
Received message (**Contains**):
```text
do you have any offers//offers//discount//any discount//deals//offer chal raha//coupon
```
Reply:
```text
Current offers:
• 100 off for couples, zero cost for children under 5 (trips from 2026-12-18 to 2026-12-25)
• 50% off for disabled people
• Buy 2 get 1 free
The team confirms which offer applies to your booking.
```

### Rule 20 (last): everything else
Received message: **All messages** (the star / "all" option).
Reply:
```text
Thanks for your message! I don't have a ready answer for that, so the owner will reply here soon. Reply 0 to talk to a person.
```

Then answer those yourself in WhatsApp, as soon as you can.

## Part 3. Test with a second phone (number not saved on this phone)

| Do on the second phone | You should get |
|---|---|
| Call this phone, don't answer | The welcome message on WhatsApp within seconds |
| Send "price kya hai" | The price answer above |
| Send "0" | The "passed this to our team" reply |
| Send something not covered | The "owner will reply" message |

## Good to know

- AutoResponder only checks if the words appear. "Price for my son" still gets the price answer, and health or age questions get the "owner will reply" message. The full app is stricter: personal and safety questions always go to a person or to the rules.
- A short phrase like "cost" or "payment" can match a message that's about something else. If that happens, delete that phrase from the rule.
- The app keeps no record here. Your WhatsApp chats are the record: reply to anything the rules didn't answer.
