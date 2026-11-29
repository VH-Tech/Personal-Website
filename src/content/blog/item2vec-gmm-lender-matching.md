---
title: 'Matching lenders to deals with Item2Vec and Gaussian mixtures'
description: 'How I built an unsupervised model that ranks commercial real estate lenders for an incoming deal, learned entirely from 10 years of transaction history.'
pubDate: 'May 1 2026'
---

*I built this matchmaking model at CapMatch. Model version V1, trained on 10 years of commercial real estate transactions (March 2016 to March 2026).*

## What We Are Building

A model that takes an incoming CRE deal and ranks lenders by how well the deal fits their historical funding mandate. No manual rules, no hardcoded criteria — the model learns lender behavior entirely from transaction history.

The value proposition is market expansion: surfacing qualified lenders outside a broker's existing relationship network who have demonstrated appetite for a given deal type. This is fundamentally different from predicting who a broker will call — it is about discovering who they *should* call.

---

## The Data

| Metric | Value |
| --- | --- |
| Raw transactions | 244,241 |
| After 10-year window | 200,050 |
| After geography filter | 199,905 |
| After deduplication | 198,955 |
| Unique lenders | 6,339 |
| Date range | 2016-03-05 → 2026-03-05 |

**Columns used:**

| Column | Type | Notes |
| --- | --- | --- |
| geography_state | Categorical | 52 distinct values |
| asset_specialty | Categorical | 17 distinct values |
| program_bucket | Categorical | 4 active values (acquisition, refinance, construction, supplemental) |
| loan_amount | Continuous | Log-transformed |
| loan_term_months | Continuous | 24.7% null — imputed from asset × purpose group median |
| spread_over_treasury | Continuous | Used directly |

**Key data finding:** The lender distribution is severely long-tailed. 64% of lenders have fewer than 10 deals. The top 5% of lenders contribute 55% of all transactions. This shaped every modeling decision downstream.

---

## Stage 1 — Learning What Categories Mean (Item2Vec)

### The Problem

A statistical model cannot understand that Indiana and Illinois are similar lending markets, or that multifamily and student housing attract overlapping lender bases. Raw categorical strings carry no semantic meaning.

### The Approach

We treated each lender's historical portfolio as a sentence and each deal's categorical attributes as words. A lender who funded multifamily deals across the midwest produces a sentence like:

```
[STATE_IN, PROPERTY_MULTIFAMILY, PURPOSE_ACQUISITION,
 STATE_IL, PROPERTY_MULTIFAMILY, PURPOSE_ACQUISITION,
 STATE_OH, PROPERTY_MULTIFAMILY, PURPOSE_REFINANCE, ...]
```

We trained an Item2Vec model — a skip-gram neural network — on 3,554 such lender sentences. The model learns that tokens appearing together in many lender portfolios should be close in a 12-dimensional vector space. Indiana and Illinois end up close because lenders who fund in one tend to fund in the other.

### Key Design Decisions

**Hierarchical softmax instead of negative sampling.** With only 73 tokens in the vocabulary, randomly sampled negatives are likely to be genuine co-occurrences, corrupting the training signal. Hierarchical softmax computes the true probability over all 73 tokens, avoiding false negatives entirely. The computational cost is negligible at this vocabulary size.

**Cap at 145 deals per lender during training.** The top 5% of lenders contributed 55% of all transactions. Without a cap, the embedding space would reflect the portfolio preferences of a handful of large platforms rather than aggregate market structure. We tested cap=20 (p75) and cap=145 (p95) — cap=145 produced meaningfully better geographic neighborhoods.

**Token shuffling within each lender sentence.** Deal order within a portfolio is arbitrary. Shuffling ensures the model treats portfolios as bags of co-occurring attributes rather than sequences, eliminating positional artifacts.

**No temporal holdout during embedding training.** This is intentional. Embeddings learn market structure — which states and asset types tend to co-occur in lender portfolios. Market structure (Indiana and Illinois being similar markets) is stable over time and does not require a temporal holdout. Temporal integrity is enforced at the GMM evaluation layer instead.

### Embedding Neighbor Validation

After training, we confirmed the embedding space reflects real market structure by checking nearest neighbors:

```
STATE_NY   → NJ, CT, PA, OH, MD        ← Northeast lending corridor
STATE_CA   → NV, AZ, OR, WA            ← Western markets
STATE_FL   → GA, AL, LA, Hospitality   ← Southeast + hospitality
MULTIFAMILY → affordable, student, seniors, SFR
INDUSTRIAL  → office, retail, hospitality
SUPPLEMENTAL → student, affordable, seniors (GSE/agency products)
```

### Reconstruction Test Result

To validate that the embedding space is genuinely discriminative, we ran a reconstruction test across 2,264 lenders:

- Fit a GMM on 80% of each lender's deals in embedding space
- Check whether the held-out 20% scores higher likelihood than random market deals

| Metric | Result |
| --- | --- |
| Lenders tested | 2,264 |
| Pct positive | **98.14%** |
| Median separation | 42.3 log-likelihood units |

98% of lenders occupy a genuinely distinct region in the embedding space.

---

## Stage 2 — Learning Each Lender's Territory (GMM)

### The Approach

Once every deal has a 39-dimensional vector representation, we fit one Gaussian Mixture Model per lender on their historical deals. The GMM learns the shape and density of each lender's deal cloud in this space.

**Deal vector construction (39 dimensions):**

```
State embedding     12 dims  ← Item2Vec lookup for STATE_{state}
Asset embedding     12 dims  ← Item2Vec lookup for PROPERTY_{asset}
Purpose embedding   12 dims  ← Item2Vec lookup for PURPOSE_{bucket}
                              (zeros if purpose is unknown/suppressed)
Log loan amount      1 dim   ← scaled
Loan term            1 dim   ← imputed + scaled
Spread over UST      1 dim   ← scaled
─────────────────────────────
Total               39 dims
```

The three categorical dimensions are **concatenated**, not mean-pooled. This is important — mean pooling collapses all three signals into one 12-dimensional vector, losing the ability for the GMM to learn that state dimensions behave differently from asset dimensions. Concatenation preserves this structure.

### Why GMM

A GMM fits a mixture of Gaussians to the deal cloud. This captures lenders with multiple distinct deal profiles — a lender who does small multifamily acquisitions in midwest states and large industrial refinances in coastal states will have two distinct clusters, and a k=2 GMM captures both modes. BIC automatically selects the right number of components per lender, penalizing complexity so k=2 only wins if the data genuinely supports two clusters.

We use diagonal covariance throughout. A full covariance matrix in 39 dimensions requires estimating ~760 parameters per component — most lenders don't have enough deals to support this reliably. Diagonal covariance needs only 39 parameters per component.

### Lender Tiers

| Deals | Treatment | Rationale |
| --- | --- | --- |
| < 50 | Cold-start, no GMM | Insufficient data for reliable density estimation |
| 50–399 | GMM, k_max=1 | Single Gaussian — one deal profile |
| 400+ | GMM, k_max=2 | BIC selects between k=1 and k=2 |

### Production Fitting Results

| Metric | Value |
| --- | --- |
| Lenders with GMM | **887** (14%) |
| Cold-start lenders | 5,452 (86%) |
| k=1 lenders | 807 |
| k=2 lenders | 80 |
| Median deals (fitted) | 104 |
| Max deals | 2,952 |

The 86% cold-start rate directly reflects the long-tail distribution identified in the audit. The 887 fitted lenders represent the most active market participants and account for the majority of deal volume.

### Scoring Mechanism

For any incoming deal, scoring works in three steps:

**Step 1 — Vectorize.** Convert the deal to a 39-dimensional vector using the same embedding lookups and scaler.

**Step 2 — Raw log-likelihood.** Pass the vector through every lender's GMM. Higher log-likelihood means the deal falls more densely inside that lender's historical deal cloud.

**Step 3 — Percentile normalization.** Convert raw log-likelihood to a percentile rank relative to that lender's own historical deal scores:

```
fit_percentile = 85 means:
  This deal scores higher than 85% of deals
  this lender has historically funded
```

This normalization is essential — raw log-likelihoods are not comparable across lenders. A tight specialist GMM assigns very different absolute values than a broad national platform GMM. Percentile rank makes scores comparable across all lenders.

A **confidence score** accompanies every fit_percentile, derived from deals per GMM component via a sigmoid function. A lender with exactly 50 deals gets confidence=50 (treat with caution). A lender with 2,000 deals gets confidence≈100.

### Quarterly Validation (35/65 Temporal Split)

We validated GMMs across 13 quarters from 2023Q1 to 2026Q1. For each quarter, GMMs were trained on all pre-quarter data plus 65% of that quarter's deals per lender, then tested on the held-out 35%.

![Quarterly drift chart: median separation and share of positive lenders across 13 quarters, 2023Q1 to 2026Q1](../../assets/item2vec-gmm/quarterly-drift.png)

| Metric | Result |
| --- | --- |
| Total lender-quarter observations | 3,061 |
| **Overall pct positive** | **92.75%** |
| Overall median separation | 34.0 log-likelihood units |
| Target threshold | 70% |

The pct_positive line (red) is stable between 87% and 99% across all 13 quarters, including different interest rate regimes and market conditions. No meaningful drift detected across three years.

**Bucket analysis:**

| Train deals | Lender-quarters | Median sep | Pct positive |
| --- | --- | --- | --- |
| 50–99 | 1,013 | 44.95 | 94.6% |
| 100–399 | 1,718 | 27.46 | 92.4% |
| 400+ | 330 | 41.44 | 88.8% |

Smaller specialist lenders show higher separation — their tight, focused mandates are easy to distinguish from random market deals. Larger lenders have broader mandates and show slightly lower separation, which is expected.

---

## Stage 3 — Backtest

We trained a separate set of GMMs on data before March 2025 and evaluated on 35,893 deals from March 2025 to March 2026.

### Coverage

| Metric | Value |
| --- | --- |
| Test deals total | 35,893 |
| Actual funder in registry | 21,927 (61.1%) |
| Cold-start miss (structural) | 13,966 (38.9%) |
| Unique lenders evaluable | 530 |

39% of test deals are structurally unrankable because the actual funder had fewer than 50 historical deals. This is a hard ceiling on achievable recall imposed by the data distribution, not a model failure.

### Ranking Performance

For the 21,927 evaluable deals, scored against 735 lenders in the backtest registry:

| Metric | Model | Random baseline | Lift |
| --- | --- | --- | --- |
| Recall@1 | 3.6% | 0.1% | **26.5x** |
| Recall@5 | 10.4% | 0.7% | **15.3x** |
| Recall@10 | 18.2% | 1.4% | **13.4x** |
| Recall@20 | 30.2% | 2.7% | **11.1x** |
| Recall@50 | 53.9% | 6.8% | **7.9x** |
| MRR | 0.0906 | 0.0014 | **66.6x** |

The random baseline is K / 735 lenders. The model beats random by 8–67x. This is real signal from an entirely unsupervised model with no labeled training data.

![Backtest charts: distribution of the actual funder's rank, and cumulative Recall@K for the model versus random](../../assets/item2vec-gmm/backtest-rank-recall.png)

### A Note on Recall as a Metric

Recall absolute numbers appear modest but must be interpreted carefully. CRE deal flow is relationship-driven — the historical record shows which lender a broker happened to call, not which lenders would have funded the deal if approached. A model that ranks an equally qualified lender at position 2 instead of the historically called lender at position 1 gets penalized even if its recommendation is superior.

The lift over random (8–67x) is the more meaningful number. Any lift above 1x means the model is doing real work beyond chance.

### Breakdown by Lender Size

| Train deals | Recall@10 | Recall@20 | Median rank | MRR |
| --- | --- | --- | --- | --- |
| 50–99 | 19.7% | 30.9% | 43 | 0.081 |
| 100–399 | 10.2% | 17.6% | 63 | 0.041 |
| **400+** | **36.4%** | **60.7%** | **15** | **0.226** |

Large lenders perform dramatically better. More training data means a better-fitted GMM. The model is most reliable for the most active market participants, which is also where it matters most commercially.

### Breakdown by Asset Type

| Asset type | Deals | Recall@10 | Recall@20 | MRR |
| --- | --- | --- | --- | --- |
| residential_investment | 17 | 52.9% | 58.8% | 0.491 |
| agricultural_rural | 526 | 30.6% | 46.8% | 0.106 |
| mixed_use | 226 | 28.3% | 34.5% | 0.175 |
| multifamily | 10,203 | 18.8% | 31.9% | 0.111 |
| industrial | 2,350 | 18.0% | 29.2% | 0.073 |
| retail | 5,283 | 15.1% | 26.0% | 0.065 |
| self_storage | 152 | 15.1% | 18.4% | 0.044 |

### Breakdown by Geography

**Best performing states (Recall@10):**

| State | Deals | Recall@10 | Median rank |
| --- | --- | --- | --- |
| Alaska | 70 | 72.9% | 3 |
| Utah | 315 | 51.7% | 10 |
| South Carolina | 576 | 47.6% | 13 |
| Nebraska | 120 | 35.8% | 19.5 |
| Idaho | 147 | 34.0% | 28 |

**Worst performing states (Recall@10):**

| State | Deals | Recall@10 | Median rank |
| --- | --- | --- | --- |
| California | 3,096 | 11.3% | 60 |
| Texas | 2,522 | 9.6% | 53 |
| Ohio | 603 | 9.3% | 62 |

Large markets like California and Texas have many lenders with overlapping mandates. When dozens of lenders look similar in embedding space, picking the actual historical funder from near-identical alternatives is hard. This is not a model failure — it reflects genuine market competition dynamics. Smaller, more distinctive markets have fewer active lenders, making the ranking task easier.

### Score Gap Analysis

![Histogram of the score gap between the actual funder and the rank-1 lender](../../assets/item2vec-gmm/score-gap.png)

```
% deals where actual funder IS rank 1:  3.6%
Median score gap (when not rank 1):    -79.24 log-likelihood units
```

When the actual funder is not ranked first, the model assigns them a substantially lower score than the top-ranked lender. This large gap confirms the model has real discriminative power — it's not making close calls that happen to go wrong, it is genuinely uncertain about these deals, which often reflects true market ambiguity (multiple qualified lenders, relationship-driven selection).

---

## Honest Summary

### What the Model Does Well

- Learns coherent market structure from 10 years of transaction history
- Characterizes active lenders' mandates accurately — validated at 92.75% across 13 quarters
- Beats random ranking by 8–67x on held-out future deals
- Performs exceptionally well for large, active lenders (Recall@20 = 61% for 400+ deal lenders)
- Stable across three years of market conditions including rate cycles and credit regime changes

### Current Limitations

- No GMM for 86% of lenders — cold-start is the primary gap
- Struggles in large competitive markets where many lenders have overlapping mandates (CA, TX)
- Recall is an imperfect metric here — model may surface better-fit lenders than the historical funder
- No rejected deal data — model learns funded deal distribution, not the accept/reject decision boundary

### What Comes Next

| Priority | Work |
| --- | --- |
| 1 | Cold-start fallback — market-level prior GMM for lenders below threshold |
| 2 | Live feedback loop — lender response rates as ground truth calibration signal |
| 3 | Interpretability layer — decompose fit_percentile into per-dimension contributions |
| 4 | Mandate coherence audit — domain expert review of high-scoring recommendations |

---

## Key Numbers at a Glance

| Metric | Value |
| --- | --- |
| Training deals | 198,955 |
| Unique lenders | 6,339 |
| Embedding dimensions | 12 |
| Deal vector dimensions | 39 |
| Lenders with GMM | 887 |
| Cold-start lenders | 5,452 |
| Embedding reconstruction pct_positive | 98.14% |
| GMM quarterly validation pct_positive | 92.75% |
| Backtest Recall@10 | 18.2% |
| Backtest Recall@20 | 30.2% |
| Backtest MRR | 0.0906 |
| Lift over random (MRR) | 66.6x |