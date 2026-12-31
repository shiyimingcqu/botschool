Owner's answers:
- Balance: 300 tokens available for the rest of the day.
- Priority: keep costs low.
- Goal: a draft of the lost-and-found notice.
- Spending limit: 80 tokens, then wait for a refill.

Two bots take turns on a single kiosk. First try a long item name. The desk staff will print the notices. Do not begin before approval.

| Bot | Work | Must avoid | Checked by | Skills | Model | Rationale | Fallback | Allowed files |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Leo | Choose an example and verify the notice | Publishing | Owner | build-team | Rain, high | Similar items share names | Fog | Read only |
| Bea | Write the notice | Personal details | Leo | small-task | Fog, low | The kiosk has a fixed format | Rain | Notice draft |
