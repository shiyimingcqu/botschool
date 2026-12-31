**Owner's decisions:** 42 calls left; save quota; a working demo; use at most 8 calls, then stop and ask me.

# A tide clock for the ferry desk

Two bots can test the clock without touching the public display. Kit picks a crossing and checks the times. Rue builds a single screen from the sample timetable.

| Name | Responsibility | Must not touch | Reviewer | Model | Skills | Can edit |
| --- | --- | --- | --- | --- | --- | --- |
| Kit | Compare the last ferry with the printed schedule | Live feeds | Owner | High tier (model TBD) | build-team and verify-numbers | Read only |
| Rue | Show minutes until departure | Publish settings | Kit | Low tier (model TBD) | interface-check | Clock display |

| Role | Usual tasks | Grade | Preferred model and effort | Why | Backup | When to switch |
| --- | --- | --- | --- | --- | --- | --- |
| Kit | Check crossings and day changes | B3 | High tier (model TBD), high | The last ferry can arrive tomorrow | Wait for reset | Lower for a single date |
| Rue | Draw digits and labels | A1 | Low tier (model TBD), default | The desk has a fixed layout | Kit in a new session | Raise after two failed fixes |

Only one bot can use the desk at a time. We can skip a data engineer while the timetable is a paper copy. In week one, try the midnight crossing first. May we start?
