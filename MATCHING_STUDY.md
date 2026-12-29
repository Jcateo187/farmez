# FarmEZ matching — study notes

Two different matchers exist. They are not the same rule.

1. **Agency ↔ client job.** A weighted score from 0 to 100%. The client sees this percent.
2. **Worker ↔ job request (split screen).** Pass or fail. No percent. This is the agency job-request window: Client offer on the left, Matching workers on the right.

---

## 1. How an agency is matched to a client

The percent the client sees is calculated in `js/client-verified-portal.js` by `scoreAgencyMatch`.

Each of the six parts is a number from 0 to 1. Multiply by its weight, add them, then round to a whole percent.

| Part | Weight | Function |
|---|---|---|
| Skills | 30% | `jaccardSkills` |
| Location | 20% | `locationFitScore` |
| Worker capacity | 15% | `capacityFitScore` |
| Daily rate | 10% | `rateFitScore` |
| Worker experience | 10% | `experienceFitScore` |
| Agency ratings | 15% | `ratingFitScore` |

Weights are `MATCH_WEIGHTS` in the same file. They sum to 1.00, so the result is 0–100%.

### Skills — 30%

Jaccard overlap of the job’s skills and the agency’s job types.

```
shared names / all unique names
```

Names are lowercased and trimmed. If either side has no skills, this part is 0.

This comparison uses the raw names. It does not use the skill-equivalent list that the worker matcher uses.

### Location — 20%

Text match of the job location against the agency’s service area. This client score does not use map distance.

| Situation | Score for this part |
|---|---|
| Job location or service area is missing | 0.5 |
| The job’s city is inside the service area | 1 |
| Both mention Negros | 0.75 |
| Any other shared place word longer than 3 characters | 0.55 |
| None of the above | 0.2 |

The city is the text before the first comma in the job location.

### Worker capacity — 15%

```
qualified available workers / workers needed
```

Capped at 1. If `workersNeeded` is missing, it is treated as 1.

A worker is qualified when:

- status is Available or Active (a blank status is allowed)
- they cover at least one skill on the job

Skill cover uses `FarmEZLaborTypes.skillsOverlap` in `js/farmez-labor-types.js`: equivalent skill names count, and a close text match counts when both names are at least 4 characters. If the job lists no skills, every available worker qualifies.

If the agency has no crew records at all, the score uses the agency’s `availableWorkers` count instead.

### Daily rate — 10%

Compares the job’s daily rate with the average daily rate of the qualified crew. If that crew has no rates, the agency’s listed rate is used.

| Situation | Score for this part |
|---|---|
| Either rate is missing | 0.5 |
| Both rates are between ₱450 and ₱500 | `1 − |difference| / 50` |
| Otherwise | `1 − |difference| / job rate` |

The result cannot go below 0.

### Worker experience — 10%

The proposed crew is the most experienced qualified workers, taken only up to the number the client asked for.

- If the job sets a minimum number of years: share of that crew who meet the minimum.
- If no minimum is set: average years of that crew divided by 10, capped at 1.
- No qualified workers: 0.

### Agency ratings — 15%

```
average client stars / 5
```

Five stars is the full 15%. No ratings yet is 0. This part does not invent a default rating.

### How the list is ordered

`rankAgencies` sorts in this order:

1. Agencies that can fill the full crew come first. An agency with no crew records is treated as able to fill.
2. Higher percent comes first.
3. Name, A to Z, when the percent is the same.

The matched-agencies screen shows the **top 3**. The rest sit behind “See more.” Choosing one agency locks the others for that job.

### Thresholds

Defined next to the weights:

| Percent | Label in code |
|---|---|
| 75% and above | Strong match |
| 50% to 74% | Acceptable match |
| Under 50% | Below 50% |

`matchGate` builds those labels. Nothing in the portal calls it. An agency under 50% is still listed and can still be selected. There is no cutoff that hides a low score.

### Unified Client & Firebase Scoring

`client/js/modules/02-matching.js` and `shared/js/services/firebase-matching-engine.js` now share the **same six-factor formulas** and default weights (`30 / 20 / 15 / 10 / 10 / 15`):

- **Location (20%)** uses Haversine map distance (`0 km = 100%`, `100 km = 0%`) whenever both coordinates exist, and falls back to the same city / Negros text-matching rubric when coordinates are missing.
- **Rate (10%)** uses the agency's `[min, max]` range (`1.0` inside range; `1 - diff / jobRate` outside) and falls back to single-rate deviation when only one rate is listed.
- **Experience (10%)** checks the fraction of the proposed crew meeting `experienceYears` when a minimum is set, otherwise `averageYears / 10` capped at `1`.
- **Agency ratings (15%)** uses real client ratings (`avgStars / 5`, `0` when unrated).
- **Client customization:** Clients may optionally tune priority weights via the **Match Weights** control (`shared/js/core/farmez-matching-config.js`), which auto-normalizes all six factors to `100%` or resets to platform defaults.

---

## 2. Split screen: worker matched to the job request

Markup: `Agency_Verified_Dashboard.html`, the request detail modal, class `request-split`.

- Left pane: **Client offer** (`#requestDetailBody`)
- Right pane: **Matching workers** (`#requestMatchCrew`)

The right pane is filled by `matchingWorkersHtml` in `js/agency-verified-portal.js`. There is no score and no 50% / 75% gate.

A worker appears when `workerMatchesRequest` is true:

1. Status bucket is **Available**.
2. They are not deployed on a different job. A worker already assigned to this same job stays in the list even if their status has changed.
3. `workerMeetsSkillRequest` is true: they cover at least one skill on the request.

Skill cover is the same `skillsOverlap` helper:

- Equivalent names count.
- A substring match counts when both names are at least 4 characters.
- If the request lists no skills, every available worker qualifies.

The list is sorted by years of experience, highest first.

The client’s `workersNeeded` is the selection cap (1 if it was left blank). The agency can check that many workers and no more. Deploy from this pane stays blocked until the client has agreed to the contract. After workers are already on the job, this pane switches to the job-progress view instead of the match list.

---

## Where to read it in the code

| What | File | What to look for |
|---|---|---|
| Client percent and weights | `js/client-verified-portal.js` | `MATCH_WEIGHTS`, `MATCH_MIN`, `MATCH_STRONG`, `scoreAgencyMatch`, `rankAgencies` |
| Skill equivalents | `js/farmez-labor-types.js` | `skillsOverlap` |
| Stored agency ranking | `js/firebase-matching-engine.js` | `DEFAULT_WEIGHTS`, `computeScore`, `matchRequestToAgencies` |
| Agency’s top client jobs | `js/agency-verified-portal.js` | `loadFirebaseAgencyMatches` |
| Split screen worker list | `js/agency-verified-portal.js` | `workerMatchesRequest`, `matchingWorkersHtml` |
| Split screen layout | `Agency_Verified_Dashboard.html` | `request-split` |
