## Owner's decisions
1. Remaining credits: 90 out of 120, checked today.
2. Preference: balanced.
3. Target: an internal pilot for the front desk.
4. Budget: 20 credits. When those are gone, switch to the spare provider.

Two bots take turns with the hotel key reader. A guest checkout needs no separate developer since the desk provides sample cards. Start with an expired card. Get approval before testing.

| Name | Responsibility | Boundaries | Reviewer | Model | Skills | Can edit |
| --- | --- | --- | --- | --- | --- | --- |
| Sal | Choose test cards and check logs | Guest records | Owner | Ash | build-team | Test cases |
| Tao | Test the reader | Live keys | Sal | Oak | risk-review | Read only |

| Role | Routine work | Grade | Model and effort | Why | Fallback | When to switch |
| --- | --- | --- | --- | --- | --- | --- |
| Sal | Pick cards | B3 | Ash, high | Expiry rules vary | Oak | Lower for duplicates |
| Tao | Scan | B1 | Oak, low | Fixed steps | Ash | Raise on missed scans |
