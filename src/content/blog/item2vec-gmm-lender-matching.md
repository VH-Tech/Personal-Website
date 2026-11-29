---
title: 'How to build a matchmaking algorithm for real estate financing'
description: 'How I built a model at CapMatch that ranks commercial real estate lenders for a new deal, learned from nothing but ten years of who funded what.'
pubDate: 'May 1 2026'
---

Financing a commercial real estate deal comes down to finding the right lender. There are thousands of them (the data I worked with had 6,339), and each one funds its own slice of the market: certain states, certain property types, certain loan sizes. No broker can keep track of them all, so in practice they call the lenders they already have relationships with. That leaves both sides worse off. A borrower's deal only reaches a small circle of lenders, while lenders who have funded dozens of deals just like it never hear about it. Matching deals to lenders across the whole market, instead of one broker's contact list, is what a matchmaking algorithm is for.

At CapMatch I set out to build a model that finds those lenders. Give it an incoming deal, and it ranks every lender by how well the deal fits what they have historically funded. The point isn't to predict who the broker will call. It's to show them who they *should* call.

There were two constraints from the start. The first was that I had no labels. Nobody had sat down and written out each lender's mandate. What I had was ten years of transactions, March 2016 to March 2026, recording which lender funded which deal. Everything the model knows, it had to learn from that.

The second was that the model had to stay interpretable at every step. A broker deciding who to call, or a lender being pitched a deal, won't act on a score they can't question. If the model says a lender is a good fit, someone has to be able to ask why and get an answer in the language of the deal: the state, the property type, the loan size. That ruled out deep learning. A deep network might have squeezed out a bit more accuracy, but its reasoning is spread across millions of weights that nobody can read. So I built from parts I could open up and check. The only neural piece is a small, shallow embedding model whose output I could inspect directly, and everything that actually ranks lenders is a simple statistical model whose parameters say something concrete about each lender.

## There is no perfect match

Before building anything, it helps to be honest about what's possible. A lender's mandate isn't a strict set of rules. It's closer to a loose habit. Lenders stretch outside their usual territory for a strong sponsor or an existing relationship, pass on deals squarely inside it when their capital is tied up, and shift their appetite as rates and markets move. Most deals could be funded by several lenders, and which one actually funds it often comes down to who the broker called first.

So there's no single right answer to find, and no algorithm will ever match every deal to its lender perfectly. The realistic goal is a good shortlist: put the lenders most likely to say yes near the top and let the broker take it from there. That shaped the design. Instead of drawing hard boundaries around each lender, I modeled their territory as a cloud that's dense in the middle and thins out toward the edges, which suits mandates that are fuzzy to begin with. It also changes how to read the results later on.

## What ten years of deals look like

All of the data came from public filings. Ginnie Mae, Freddie Mac and Fannie Mae publish loan-level disclosures, but each in its own format, with its own fields and its own quirks. I built custom pipelines to collect those filings and stitch them into a single, consistent history of which lender funded which deal. After cleaning, that history came to 198,955 deals across 6,339 lenders.

The filings contain hundreds of fields, so before modeling anything I ran a broad signal audit. I catalogued every variable across every table and checked which ones actually told lenders apart. A few patterns kept showing up:

- **Size and pricing carry the most information.** Among the numeric fields, loan size and pricing were consistently the most informative. That makes sense: lenders have loan-size bands they work in and pricing habits they stick to.
- **Category fields separate lenders even when they don't correlate.** Geography, property type and loan purpose rarely showed strong raw correlations with anything, yet they split lenders into clearly different groups. That's exactly what a mandate looks like: where a lender lends, and what they lend on.
- **Relative beats raw.** Measures taken against a baseline, like a deal's size compared with its peers or a rate compared with a benchmark, were often more informative than the raw numbers.
- **A lot of the data is plumbing.** IDs, names and free text are essential for joining records across filings, but they aren't signals. Weighting them directly would also have made the model harder to explain, so they stayed out.

That audit decided the inputs. For each deal I kept the state, the asset type (multifamily, industrial, retail and so on), the loan purpose (acquisition, refinance, construction or supplemental), the loan amount, the term, and the interest rate. Loan amounts span several orders of magnitude, so I used them on a log scale.

The interest rate needed one change before it was useful, and it's the clearest case of relative beating raw. The data only had the raw rate, and raw rates mostly track the overall rate environment rather than the lender. A 4% loan in 2020 and a 7% loan in 2023 can be priced exactly the same way relative to the market at the time. Over ten years that spanned near-zero rates and the fastest hikes in decades, comparing raw rates would have grouped deals by *when* they happened instead of *how* they were priced. So I subtracted the 10-year Treasury yield at the time of each loan to get the spread over Treasury. The spread strips out the market-wide moves and leaves the part that reflects the lender's pricing and the risk they're taking on, which is comparable across all ten years.

The first thing I noticed shaped everything after it. The lender distribution has an extremely long tail. 64% of lenders had fewer than ten deals, while the top 5% accounted for 55% of all transactions. A handful of big platforms do most of the lending, and thousands of small lenders show up only a few times.

## Step one: teaching the model what a state means

A computer sees "Indiana" and "Illinois" as two unrelated strings. Any lender would tell you they are similar markets, and that multifamily and student housing attract many of the same lenders. I needed the model to learn that kind of similarity on its own.

The trick I used is borrowed from language models. Treat each lender's portfolio as a sentence, and each deal's attributes as words. A lender who funds multifamily across the Midwest produces a sentence like this:

```
[STATE_IN, PROPERTY_MULTIFAMILY, PURPOSE_ACQUISITION,
 STATE_IL, PROPERTY_MULTIFAMILY, PURPOSE_ACQUISITION,
 STATE_OH, PROPERTY_MULTIFAMILY, PURPOSE_REFINANCE, ...]
```

I trained an Item2Vec model, a small skip-gram network, on 3,554 of these lender sentences. It places every word in a 12-dimensional space so that words which keep turning up in the same portfolios sit close together. Indiana lands near Illinois because lenders who fund in one tend to fund in the other.

A few choices mattered more than I expected:

- **The vocabulary was tiny.** There were only 73 words in total. The usual training shortcut, negative sampling, picks random words and treats them as "not related", but with 73 words those random picks are often genuinely related. So I used hierarchical softmax, which computes the real probability over all 73 words. At this size it costs almost nothing.
- **The big lenders were drowning everyone out.** Since the top 5% of lenders did over half the deals, an uncapped model would mostly learn the tastes of a few large platforms. I capped each lender at 145 deals during training. I tried a cap of 20 as well, and 145 gave clearly better geographic neighborhoods.
- **Order means nothing in a portfolio.** The order a lender's deals appear in is arbitrary, so I shuffled each sentence to stop the model reading anything into position.

Then the moment of truth: did the space actually reflect the market? I checked each word's nearest neighbors.

```
STATE_NY     → NJ, CT, PA, OH, MD          the Northeast corridor
STATE_CA     → NV, AZ, OR, WA              western markets
STATE_FL     → GA, AL, LA, Hospitality     the Southeast, plus hospitality
MULTIFAMILY  → affordable, student, seniors, SFR
SUPPLEMENTAL → student, affordable, seniors   (agency products)
```

Nobody told the model any of this. It worked out the Northeast lending corridor, and that supplemental loans go with agency-style housing, purely from who funded what.

It's easier to see on a map. Here every state is shaded by how close it sits to New York in the embedding space:

![Map of the US with each state shaded by its similarity to New York in the embedding space: New Jersey is closest at 0.76, followed by Pennsylvania and Ohio at 0.42, while Iowa, Arkansas and the Plains states are the least similar. A side panel lists the closest non-state tags, led by mixed use, co-op housing and office](../../assets/item2vec-gmm/ny-similarity-map.png)

*Similarity of every state to New York in the embedding space (1.0 is New York itself). The panel on the right lists the property types and loan purposes closest to New York.*

New Jersey is right next to it at 0.76, Pennsylvania and Ohio follow, and the farm states of the Plains sit at the opposite end. That New Jersey result is strong empirical evidence that the approach works. It's well known in the industry that the New York and New Jersey lending markets are closely linked, with many of the same lenders active on both sides of the Hudson. The model was never told that. It recovered the relationship purely from which lenders funded deals where, which is exactly what I needed it to do. The side panel is just as telling: the property types closest to New York are mixed use, co-op housing and office, which is about as New York a list as you could ask for.

I also wanted proof that lenders really occupy distinct regions of this space. For 2,264 lenders, I fit a model on 80% of their deals and checked whether their other 20% looked more like them than random deals from the market. For 98% of lenders, it did.

## Step two: drawing each lender's territory

With the embeddings in place, any deal becomes a list of 39 numbers: 12 for its state, 12 for its asset type, 12 for its purpose, plus the loan amount, term and spread. I kept the three 12-number blocks side by side instead of averaging them into one. Averaging would blur location, asset type and purpose together, and the whole point is that they behave differently.

Picture every deal a lender has funded as a dot in that space. Together the dots form a cloud: that lender's territory. For each lender I fit a Gaussian mixture model, which describes the shape and density of that cloud. Some lenders have two distinct habits, say small Midwest multifamily acquisitions and large coastal industrial refinances. A mixture with two components can capture both, and a standard test (BIC) decides whether the data really supports two or whether one is enough.

How much I trusted a lender depended on how much history they had:

- **Under 50 deals:** no model. There isn't enough data to draw a reliable territory.
- **50 to 399 deals:** a single cluster.
- **400 or more:** up to two clusters.

That left 887 lenders with a model, 80 of them with two clusters. The other 5,452 (86%) fell below the bar. That's the long tail again, and it became the model's biggest limitation.

Scoring a new deal is then simple. Turn it into its 39 numbers and ask every lender's model how well it fits their territory. One catch: raw fit scores can't be compared across lenders. A tight specialist and a broad national platform produce numbers on completely different scales. So I convert each score into a percentile against the lender's own past deals. A fit of 85 means "this deal fits better than 85% of the deals this lender has actually funded." Every score also comes with a confidence value based on how much data sits behind that lender's model.

## Does it hold up over time?

Markets change. Rates moved a lot between 2023 and 2026, so I wanted to know whether these territories stay put. For each of 13 quarters from 2023 to early 2026, I trained on everything before the quarter plus 65% of that quarter's deals, then tested on the remaining 35%.

![Quarterly validation from 2023Q1 to 2026Q1: the share of lenders whose held-out deals fit their own territory stays between 87% and 99% each quarter, well above the 70% target](../../assets/item2vec-gmm/quarterly-drift.png)

The red line is the share of lenders whose held-out deals fit their own territory better than random market deals. My target was 70%. Across 3,061 lender-quarters it came to 92.75%, and it never left the 87–99% band, through very different rate environments.

## The real test: predicting next year's deals

The test I cared about most was a backtest. I trained a fresh set of models only on data from before March 2025, then asked them to rank lenders for the 35,893 deals that happened between March 2025 and March 2026.

The first finding was humbling. For 39% of those deals, the lender who actually funded it had fewer than 50 historical deals, so it had no model and could never be ranked. That's a hard ceiling set by the data, before the model even gets a vote.

For the other 21,927 deals, the model ranked 735 lenders, and I checked where the real funder landed:

| How high the real funder ranked | Model | Random guess | Lift |
| --- | --- | --- | --- |
| #1 | 3.6% | 0.1% | 26.5× |
| Top 10 | 18.2% | 1.4% | 13.4× |
| Top 20 | 30.2% | 2.7% | 11.1× |
| Top 50 | 53.9% | 6.8% | 7.9× |

![Backtest results: where the actual funder ranked, and how the share of deals with the funder in the top K grows with K, far above random](../../assets/item2vec-gmm/backtest-rank-recall.png)

On their own, those numbers can look modest. Getting the exact lender in the top ten 18% of the time doesn't sound like much. This is where the imperfect fit of mandates shows up. The history records which lender the broker happened to call, not every lender who would have funded the deal. If the model ranks an equally good lender first and the historical funder second, it gets marked down for a recommendation that may well be better. The fairer measure is lift over chance, and the model beats random by 8 to 67 times, without ever being shown a labeled example.

The detail shows where it works best:

- **Big, active lenders are where it shines.** For lenders with 400+ training deals, the real funder made the top 20 61% of the time, with a median rank of 15. These are also the lenders that matter most commercially.
- **Smaller, distinctive markets are easier.** In Alaska the real funder made the top ten 73% of the time, with a median rank of 3. In California and Texas it was 11% and 10%. Those markets have dozens of lenders with near-identical appetites, and picking the one a broker actually called from a crowd of lookalikes is genuinely hard. That's market competition, not a bug.

## What I'd do next

The model does what I set out to do. From raw transaction history it learns a coherent picture of the market, it stays stable across three years of changing conditions, and it surfaces real candidates far better than chance. A domain expert also reviewed the approach and confirmed that it made sense, which mattered to me as much as any metric: a model that scores well but doesn't match how lending actually works wouldn't be worth much.

It still has clear gaps. The biggest is the long tail. 86% of lenders have no model of their own, so they can't be ranked at all. The next step is a fallback that gives these lenders a market-level prior, so even a lender with a handful of deals can still show up when a deal fits them.

The second gap is feedback. History only shows funded deals, never the ones a lender turned down, so the model learns what lenders have done, not what they would refuse. Tracking how lenders actually respond to recommendations would give it a true signal to calibrate against.

The third is explanation. The model is interpretable by design, but a broker will trust "fit 85" far more if they can see the reasons spelled out: the state, the asset type, the loan size. Breaking each score into those pieces is the next step toward that.

The part I enjoyed most was watching the market's structure appear on its own. Nobody told the model about the Northeast corridor or agency housing products. It found them in ten years of deals.
