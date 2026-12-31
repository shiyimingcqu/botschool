Owner decision: balance unknown; prioritize speed; production-ready release; budget cap of $18, switch providers at the limit.

## Restoring the station's field recordings

We have six bots. Audio cleanup, caption timing and index repair need different files. The lead sets the order, a listener checks a random minute and a publisher handles each approved batch.

| Role | Frequent tasks | Difficulty | Model & effort | Rationale | Backup model | Adjustments |
| --- | --- | --- | --- | --- | --- | --- |
| Ash | Pick batches and clear exceptions | B3 | Quartz, high | Conflicting dates need a decision | Mist | Lower on repeats |
| Jo | Mark gaps and clip noise | B2 | Mist, default | Each reel has a reference tone | Quartz | Raise for tape drift |
| Lou | Align captions | B2 | Mist, default | The transcript is timed | Quartz | Raise for gaps |
| Ari | Rebuild the station index | B3 | Quartz, high | Several hosts used the same title | Mist | Lower for unique titles |
| Sol | Check cuts and permissions | C2 | Quartz, high | A missing credit can block release | Wait for reset | Lower for local copies |
| Dee | Post a signed batch | C1 | Mist, default | The station has a fixed checklist | Stop and ask | Stop on any mismatch |

| Member | Duties | Boundaries | Who reviews | Model | Installed skills | Can edit |
| --- | --- | --- | --- | --- | --- | --- |
| Ash | Set the order and draft the release list | Publishing | Owner | Quartz | build-team | Release list |
| Jo | Make a clean listening copy | Originals | Sol | Mist | systematic-debugging | Listening copy |
| Lou | Time captions to the clean copy | Audio edits | Sol | Mist | small-task | Captions |
| Ari | Rebuild the search page | Credits | Sol | Quartz | frontend-design / webapp-testing | Search page |
| Sol | Check a random minute and the credits | Editing recordings | Ash | Quartz | verification-before-completion, risk-review | Read only |
| Dee | Publish approved files and file the receipt | Changing the list | Sol | Mist | run-approved + release-check | Release folder |

| High-risk action | Drafter | Executor | Reviewer |
| --- | --- | --- | --- |
| Publish a batch | Ash | Dee | Sol |

The platform allows at most 3 bots at once. We will run 3 bots in parallel on separate reels. The station supplies transcripts, so no typist is needed. Start with the reel that has two dates. The owner must approve the start and each public batch.
