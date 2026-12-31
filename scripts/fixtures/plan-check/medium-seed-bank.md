# Seed bank: spotting empty packets

Owner confirmed: remaining quota 65% / balanced / for daily internal use / spend up to 15% and wait for the reset when it runs out.

Four bots will prepare a count sheet for the greenhouse. The label reader and the weighing station can work separately. We need an independent recount before a packet goes on the discard list.

Bot | Skills | Reviewed by | Off limits | What they do | Allowed files
--- | --- | --- | --- | --- | ---
Moss | lead-bot-team | Owner | Disposal | Choose the sample and sign off on counts | Sample list
Bee | systematic-debugging | Fern | Scales | Match packet labels to rows | Packet list
Pip | small-task | Fern | Labels | Convert scale readings to grams | Weights sheet
Fern | verify-numbers, risk-review | Moss | Editing the sheet | Recount a blind sample | Read only

Bot | Level | Common work | Primary model + reasoning | Reason | Fallback | Upgrade / downgrade
--- | --- | --- | --- | --- | --- | ---
Moss | B3 | Sample design | Cedar, high | Old stock needs separate sampling | Pine | Lower for routine lists
Bee | B2 | Read labels | Pine, default | A sample row shows the format | Cedar | Raise for faded labels
Pip | A1 | Unit conversion | Pine, low | The scale gives a unit code | Stop and ask | Raise if codes change
Fern | C2 | Recounts | Cedar, high | A bad count can waste rare seeds | Wait for reset | Lower on practice data

| Task | Who does it | Who checks it | Done when |
| --- | --- | --- | --- |
| Make a sample sheet | Bee and Pip | Fern | Every weight has a matching label |
| Compare the blind counts | Fern | Moss | Differences have a second reading |

Concurrency limit: 2 bots. Bee and Pip will work in parallel. The greenhouse staff handle disposal, so we have no disposal bot. First try a packet with a torn label. We need approval to start and separate approval to discard anything.
