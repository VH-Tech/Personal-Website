---
title: 'Adapting Sphota to System One tasks'
description: 'Can a 240M model do the job of an 8B one for fast, typed decisions? Running Sphota through the CLM System One recipe, frozen and end to end.'
pubDate: 'Nov 29 2026'
---

## System One models

In *Thinking, Fast and Slow*, Daniel Kahneman describes two modes of thought. System 1 is fast and automatic: it recognizes a face, reads a word, or turns toward a sudden sound before the mind has formed a sentence about it. System 2 is slow and deliberate: it works through a proof or plans a trip, one step at a time.

Language models work like System 2 even when a task does not need it. To route a support ticket, pick one of five tools or decide whether to jump, a model writes its answer out token by token, and every token costs time. Much of the work inside software is made of these small, frequent choices: one answer from a fixed set, needed in milliseconds.

On 15 September 2026, TypeSafe AI released Jev and called it the first System One model. Jev does not write text. It takes an input and a schema of possible answers, and it returns a typed decision with calibrated probabilities. It launched in early access, hosted on TypeSafe's own servers, and Vercel reported that nearly 13% of its paid AI Gateway teams used Jev within 24 hours, its fastest-adopted model launch to date.

Jev's weights are closed. CLM, from Stanford and NVIDIA, followed with an open recipe for the same kind of model. CLM-8B reports results on par with Jev while running up to nine times faster, because it does not generate anything. It compares.

CLM embeds the current situation, the state, and each candidate action separately. Two small projection heads map the state and the actions into one shared space, and the model picks the candidate whose vector is closest to the state's. The number of candidates can change from one decision to the next, and because candidate texts repeat, their vectors can be cached, so most decisions need only the state to be embedded.

CLM-8B uses a frozen Qwen3-8B as its embedder. Only the two heads are trained, contrastively, in three stages:

- Pre: 62M question-answer pairs generated from web documents (Nemotron-CC v2.1 High-Quality DQA). Every other answer in the batch serves as a negative.
- Mid: the same kind of pairs, with up to ten generated hard negatives per question: wrong answers written to look right.
- Post: steps from agent trajectories (ADP v2), with question-answer pairs replayed alongside so the earlier stages are not forgotten.

CLM-8B's backbone has 8 billion parameters, and the whole method rests on how well that backbone turns text into meaning. The rest of this report asks how much of that size a System One model needs. We take Sphota, a 240M model 33 times smaller, and run it through the same recipe.

## Sphota-240M as an embedder

Sphota is a 240M-parameter non-causal model. It reads the whole input and arrives at its meaning once, instead of building it up token by token as a causal language model does when it predicts the next word.

That changes where an embedding comes from. A causal model such as Qwen3 has a natural summary of its input: the state of the last token, which has seen everything before it, and that is where CLM reads its embeddings. Sphota has no such position, because every part of its output has seen the whole input. The question becomes which representation, or which average of representations, carries the meaning a decision needs. We compare five answers below.

We use our strongest 240M checkpoint, which went through supervised fine-tuning and reinforcement learning after pretraining. As a control, we run its checkpoint before post-training through the same recipe.

## Adapting CLM's recipe

We kept CLM's recipe as close to the original as we could and changed only what the backbone required.

### What stayed the same

- Data: CLM's released pairs, splits, chunking and holdouts. Our hard-negative test is the same 191,161 held-out pairs. A second holdout measures general top-1: the gold answer against 1,023 other answers from the same batch.
- Heads: one for states and one for actions, each a three-layer network 1,536 wide that projects to 512 dimensions.
- Training: symmetric InfoNCE over batches of 16,384 pairs, a learned temperature starting at 0.07, pairs from the same document masked out, and hard negatives used only when matching states to actions.
- Stages: pre for 30,000 steps at a constant learning rate of 0.0065, mid at 0.001, and post for 1,200 steps at 0.0003, with 60% agent steps and 40% replayed pairs that keep their hard negatives, with the temperature frozen.

### What changed

- Tokenizer: CLM ships its data as Qwen3 token IDs. Qwen3's byte-level tokenizer decodes them to the exact original text, which we re-encode with Sphota's GPT-2 tokenizer.
- Stored vectors: with the backbone frozen, we embed every state, answer and negative once per pooling and train the heads on the stored vectors.
- Input length: question-answer states are embedded at full length, up to 8,002 tokens, and agent states keep their last 8,192 tokens. Sphota handles long inputs in length ranges, and a batch never mixes ranges, so every input is embedded exactly as it would be on its own.
- Embedding width: 768 to 2,304 dimensions depending on the pooling, instead of Qwen3's 4,096.

## Benchmarks

We evaluate on the benchmarks CLM reports and on two decision benchmarks that come with training data. They fall into three groups: CLM's held-out question-answering test, zero-shot tasks the model is never trained on, and decision benchmarks where we can also fine-tune.

- Hard-negative question answering. CLM holds out 191,161 question-answer pairs from its training data, each with up to ten generated wrong answers written to look right. A pair counts as correct when the gold answer scores above all of its hard negatives. We also report general top-1, where the gold answer competes with 1,023 other answers from the same batch, and, after post, agent top-1 on held-out agent steps.
- T-Rex. A side-scrolling runner game played in real time through CLM's harness: 60 frames per second, five 60-second courses and up to six questions in flight. For each frame it is asked about, the model chooses to run, jump or duck. An answer that lands after a newer one is discarded, so a slow model acts on stale frames. A safety shield replaces an unsafe action when a safe one exists. We report courses survived and agreement with the game's planner.
- BFCL v4 function selection. The Berkeley Function Calling Leaderboard asks a model to call the right function for a user request. We use the two categories with one correct function among several: multiple (200 questions, 2 to 4 functions) and live_multiple (1,053 real user queries, 2 to 37 functions). We score only whether the chosen function is right, not its arguments; choosing at random would score 31.5%.
- WikiRacing. Starting from one Wikipedia article, the model must reach a target article by clicking links. We use 30 start-target pairs taken from games that people finished in Wikispeedia, every three or four clicks apart, over Wikispeedia's offline link graph of 4,604 articles. On each page, the model ranks the links it has not yet visited and clicks the top one, for up to 30 clicks.
- Typed-decisions. A public synthetic dataset of four business workflows: agent-trace observability, customer service, invoice processing and security incidents. Each case asks five typed questions about one shared state. The test set has 400 cases and 2,000 decisions, and training has 5,400 decisions; labels are probabilities from a teacher model. Jev's published score, without training on this dataset, is 72.7%.
- Jev-Bench. A public dataset that recasts 22 existing datasets as typed questions (choices, scores and yes-or-no decisions) from sources such as Banking77, CLINC150, MNLI, MMLU, ARC-Challenge, BoolQ and SST-5. It has 119,436 training and 22,771 test examples, and we report accuracy averaged equally over the 22 sources (macro accuracy). Jev's published score is 73.3%.

The first group uses CLM's own holdout, so it compares directly with CLM-8B. The zero-shot tasks show what a model can do with no task data at all. The two decision benchmarks come with training data, so we can also measure what fine-tuning adds.

## Choosing the pooling

We tried five ways to read an embedding out of Sphota. Each vector is normalized to unit length, and a concatenation is scaled back to unit length:

- Token pooling: the average of the per-token representations of the input.
- Meaning pooling: the average of the representation Sphota forms of the input's meaning.
- Encoder pooling: token and meaning pooling concatenated. Both come from the encoder side, so the rest of the model never runs.
- Full-model pooling: read after the whole model has processed that meaning.
- Combined pooling: all three concatenated.

Two choices came first. CLM does not publish how it lays out a state, so in a short probe of the pre stage we compared the document followed by the question with the question followed by the document. Document first won all six paired comparisons (two checkpoints, three poolings), and we used it from then on. The post-trained checkpoint also beat its pre-training checkpoint by 6 to 7 points in hard-negative top-1 after mid, for each of the three poolings run on both, so the remaining runs use the post-trained checkpoint.

| Pooling | Width | Hard-negative top-1 after pre | Hard-negative top-1 after mid | Hard-negative top-1 after post | General top-1 after post | Agent top-1 after post |
| --- | --- | --- | --- | --- | --- | --- |
| Token | 768 | 36.8% | 49.2% | 50.0% | 70.1% | 71.8% |
| Meaning | 768 | 37.5% | 48.8% | 49.6% | 71.2% | 85.5% |
| Encoder (token + meaning) | 1,536 | 39.3% | 54.7% | 55.5% | 77.4% | 85.3% |
| Full-model | 768 | 41.0% | 52.5% | 53.5% | 74.8% | 79.0% |
| Combined (all three) | 2,304 | 44.4% | 59.6% | 60.3% | 80.6% | 85.8% |
| CLM-8B, released heads | 4,096 | 51.7% | 69.2% | 68.6% |  |  |

Combined pooling is best on both question-answering measures, and encoder pooling is second, within 5 points on hard negatives. On agent steps, encoder, meaning and combined pooling all reach about 85%, while full-model pooling (79.0%) and token pooling (71.8%) fall behind. Every pooling stays below CLM-8B, which reaches 68.6% hard-negative top-1 with the same recipe on a frozen backbone 33 times larger.

## The encoder alone works well

Combined pooling wins on question answering, but encoder pooling holds up on the zero-shot tasks while running only the encoder side of the model. It stays close on function selection, and it is the only pooling that plays T-Rex, where it survives every course, as CLM-8B and Jev do.

| Task | Encoder pooling | Combined pooling | CLM-8B (published) | Jev (published) |
| --- | --- | --- | --- | --- |
| T-Rex courses survived, of 5 (agreement with the planner) | 5 (65.9%) | 0 (51.5%) | 5 (65.8%) | 5 (98.7%) |
| T-Rex on CPU only, bf16 on 32 threads | 5 (67.5%) |  |  |  |
| BFCL v4 multiple (200 questions) | 96.5% | 97.5% |  |  |
| BFCL v4 live_multiple (1,053 questions) | 80.0% | 82.2% |  |  |
| BFCL v4, both (chance 31.5%) | 82.6% | 84.6% | 95.2% | 99.2% |
| WikiRacing targets reached, of 30 | 4 | 9 | 26 | 30 |
| Typed-decisions, zero-shot | 37.8% |  |  |  |
| Jev-Bench macro accuracy, zero-shot | 32.1% |  |  |  |

T-Rex is the clearest case. CLM's harness runs the game at 60 frames per second with six requests in flight, and an answer that lands after a newer one is discarded. The harness reports 1.4 ms of model time per decision for Sphota on one GPU, well inside one frame (16.5 ms); the Latency subsection below says what that number counts. With encoder pooling it survives all five courses, with the same agreement with the game's planner as CLM-8B. Running on CPU only, in bf16 on 32 threads, it again survives all five. Combined pooling survives none, despite its higher question-answering scores.

On BFCL, encoder pooling is within about 2 points of combined pooling on both categories. The trained heads add 15 to 18 points: cosine similarity of the raw encoder vectors, without heads, gets 79.0% and 65.4%. WikiRacing is the weak spot for every pooling. The model tends to click links that resemble the current page rather than the target. Jev, from CLM's published chart, leads both: 99.2% on BFCL and 30 of 30 on WikiRacing.

For deployment, a Sphota System One model can run its encoder alone. That is a fraction of the full model's compute, and it is fast enough on CPU to play a real-time game.

### Latency

System One models are meant for fast decisions, and latency is where a 240M model has the clearest advantage. On T-Rex, we compare Sphota with encoder pooling against the published results for CLM-8B and Jev, TypeSafe's hosted model, all run through CLM's harness.

| Model | Hardware | Request latency (p50) | Model time (p50) | Decisions per course (60 s) | Survived (agreement) |
| --- | --- | --- | --- | --- | --- |
| Sphota-240M (encoder pooling) | One H200 GPU | 16.5 ms | 1.4 ms | 3,572 | 5 of 5 (65.9%) |
| Sphota-240M (encoder pooling) | CPU only, 32 threads, bf16 | 16.5 ms | 1.2 ms | 3,455 | 5 of 5 (67.5%) |
| CLM-8B (published) | One RTX 4090 GPU | 16.5 ms | 2.6 ms | 3,342 | 5 of 5 (65.8%) |
| Jev (published) | Hosted API | 149.8 ms | 131.9 ms | 1,119 | 5 of 5 (98.7%) |

Request latency is the time from asking about a frame to the answer taking effect. The harness acts once per frame at 60 frames per second, so any model that answers within a frame shows 16.5 ms. Sphota on one GPU, Sphota on CPU only and CLM-8B all do; Jev takes 149.8 ms, about nine frames. Sphota makes 3.2 times as many decisions per course as Jev, and it survives every course on a CPU with no GPU at all.

Model time is what the harness measures inside the model call. The harness caches the vectors of texts it has already seen, so the median call reuses a cached vector and model time mostly counts the heads: 1.4 ms for Sphota on an H200 and 2.6 ms for CLM-8B on an RTX 4090, which are different GPUs. A state seen for the first time has to be embedded, which takes about 16 ms on CPU in bf16. That is why the CPU run discards more late answers (721, against 130 on the GPU) while still surviving every course. Jev agrees with the planner far more often (98.7%), at about nine times the request latency.

## Unfreezing the whole model

With the backbone frozen, the best pooling reaches 60.3% hard-negative top-1, 8 points below CLM-8B, and the heads cannot change what the backbone puts into the vectors. In this section, every parameter on the decision path trains. We do this in two ways: by fine-tuning the whole model directly on the decision benchmarks, and by running CLM's three stages end to end.

### Why only Sphota can be fully fine-tuned

Of the three models compared in this report, only Sphota can be trained end to end in practice.

- Jev is closed. Its weights are not released and it runs only on TypeSafe's servers, so it can be used only as it is served.
- CLM-8B is open, but its recipe keeps Qwen3-8B frozen. Every CLM stage, and CLM's own fine-tuning, trains only the two heads on vectors that are computed once and stored. Training the backbone as well would mean holding weights, gradients and optimizer state for 8 billion parameters, about 128 GB before any activations, and running every text through the 8B model with gradients at every step.
- Sphota-240M needs about 4 GB for the same weights, gradients and optimizer state. One node of eight H200 GPUs runs all three stages end to end in 7.3 hours, and a whole-model fine-tune on Jev-Bench takes about an hour on one GPU.

Contrastive training doubles the size of the backbone. Each step encodes thousands of texts with gradients, states, answers, and hard negatives from a 4,096-pair batch, so they can serve as each other's negatives. Gradient caching limits memory to one small group of texts at a time, but the compute still grows with the backbone: with 33 times the parameters, the same three stages would take on the order of ten days on the same node. At 240M, end-to-end training is cheap enough to run every stage, compare checkpoints and fine-tune from each of them.

### Fine-tuning on the decision benchmarks

Typed-decisions (5,400 training examples, 2,000 test decisions) and Jev-Bench (119,436 training examples, 22,771 test examples from 22 sources, scored by macro accuracy) come with training data. We fine-tune with the same contrastive loss, stop on validation accuracy, and compare with Sphota-240M base, our pointer-head model trained on the same data. Rows run with three seeds report the mean.

| What trains | Pooling | Typed-decisions | Jev-Bench macro |
| --- | --- | --- | --- |
| Heads only (backbone frozen) |  | 70.4% | 63.6% |
| Encoder side and heads (3 seeds) | Encoder | 76.5% | 66.7% |
| Whole model and heads (3 seeds) | Full-model | 77.7% | 68.6% |
| Whole model and heads (3 seeds) | Combined | 76.9% | 68.5% |
| Whole model, heads from the frozen post stage (3 seeds) | Full-model / combined | 77.9% (full-model) | 69.0% (combined) |
| Sphota-240M base (reference) |  | 78.2% | 70.7% |

Training only the heads leaves Typed-decisions at 70.4%. Unfreezing the encoder side adds 6 points, and unfreezing the whole model adds about one more. That brings Sphota within half a point of Sphota-240M base on Typed-decisions and within about 2 points on Jev-Bench. Starting from the frozen post stage's heads helps a little.

### Running the stages end to end

Next we run pre, mid and post with the whole model training together with the heads. The data and loss are unchanged. Text is encoded inside the training loop, which needs a few changes to fit one node of eight H200 GPUs:

- Global batch 4,096. Each GPU embeds its share without gradients, the vectors are gathered so every item serves as a negative for every other, and each GPU then re-encodes its share in small pieces to backpropagate the exact loss gradient (gradient caching).
- Two learning rates: 5e-4 for the heads and 2e-5 for the backbone, with a 100-step warmup.
- Fixed budgets instead of convergence: 2,000 pre steps (about 13% of the pre data), one pass over the hard-negative data in mid (683 steps), and 600 post steps.
- Question-answer inputs are cut to 2,048 tokens, which affects 0.75% of states. Agent states keep their last 8,192 tokens, as in the frozen post stage.
- Combined pooling throughout, with the heads starting from the frozen pre stage's combined-pooling heads.

Pre takes 2.2 hours, mid 1.3 hours and post 3.8 hours.

| Model | After pre | After mid | After post |
| --- | --- | --- | --- |
| CLM-8B, frozen Qwen3-8B (published, CLM's own test set) | 52.1% | 69.2% | 68.5% |
| CLM-8B released heads, on our 191,161 held-out pairs | 51.7% | 69.2% | 68.6% |
| Sphota-240M, frozen backbone, combined pooling | 44.4% | 59.6% | 60.3% |
| Sphota-240M, end to end, combined pooling | 68.7% | 83.1% | 83.6% |

In the first 250 pre steps, hard-negative top-1 rises from 43.7% to 63.7%, and pre ends at 68.7%, within half a point of CLM-8B's best, before the model has seen a hard negative. Mid then adds 14 points, to 83.1%. Post lifts agent top-1 from 85.8% with the frozen backbone to 96.4%, without losing hard-negative accuracy. General top-1 settles at about 87%, against 80.6% with the frozen backbone.

### Fine-tuning from the end-to-end checkpoints

We fine-tune from the mid and post checkpoints, either with fresh heads or keeping the stage's own heads, and compare with fine-tuning from the original checkpoint. Each end-to-end run is one seed.

| Starting checkpoint | Heads | Pooling | Typed-decisions | Jev-Bench macro |
| --- | --- | --- | --- | --- |
| Original (3 seeds) | Fresh | Full-model | 77.7% | 68.6% |
| End-to-end mid | Fresh | Full-model | 76.4% | 68.4% |
| End-to-end mid | Fresh | Combined | 76.9% | 68.9% |
| End-to-end mid | Its own | Combined | 78.5% | 70.3% |
| End-to-end post | Fresh | Full-model | 75.4% | 67.7% |
| End-to-end post | Fresh | Combined | 73.4% | 68.3% |
| End-to-end post | Its own | Combined | 78.3% | 69.8% |
| Sphota-240M base (reference) |  |  | 78.2% | 70.7% |

Keeping the stage's own heads matters. With them, the mid checkpoint gives 78.5% on Typed-decisions and 70.3% on Jev-Bench, the best 240M results we have and level with Sphota-240M base. With fresh heads, the mid checkpoint roughly matches the original checkpoint and the post checkpoint falls below it, by up to 3.6 points. The stages move the backbone into a representation matched to their own heads; new heads pull it away from that representation, and the Jev-Bench runs stop early, at epochs 4 to 6. The mid checkpoint beats the post checkpoint in every configuration, consistent with post's agent data moving the backbone further from these benchmarks.

### Zero-shot after unfreezing

| Task | Frozen, encoder pooling | Frozen, combined pooling | End to end, combined pooling | CLM-8B (published) | Jev (published) |
| --- | --- | --- | --- | --- | --- |
| T-Rex courses survived, of 5 (agreement with the planner) | 5 (65.9%) | 0 (51.5%) | 0 (81.9%) | 5 (65.8%) | 5 (98.7%) |
| BFCL v4 multiple (200 questions) | 96.5% | 97.5% | 98.5% |  |  |
| BFCL v4 live_multiple (1,053 questions) | 80.0% | 82.2% | 87.2% |  |  |
| BFCL v4, both (chance 31.5%) | 82.6% | 84.6% | 89.0% | 95.2% | 99.2% |
| WikiRacing targets reached, of 30 | 4 | 9 | 6 | 26 | 30 |
| Typed-decisions, zero-shot | 37.8% |  | 40.7% |  |  |
| Jev-Bench macro accuracy, zero-shot | 32.1% |  | 34.7% |  |  |

End-to-end training helps where the task looks like its training data. BFCL rises to 98.5% on multiple and 87.2% on live_multiple, and zero-shot Typed-decisions and Jev-Bench each gain about 3 points over frozen encoder pooling. WikiRacing changes little, and T-Rex fails every course.

Agreement does not show the T-Rex failure: the end-to-end model agrees with the planner on 82% of decisions, more than any frozen model. Logging every decision on one course shows why:

- The planner's best action is "run" on 99% of frames, so agreement mostly counts easy frames. On frames with an obstacle coming, the end-to-end model agrees 50% of the time, against 76% for frozen encoder pooling.
- Its answers are close to uniform over the three actions: the top action's probability has a median of 0.53, against 0.80 for frozen encoder pooling.
- The harness's safety shield only replaces an unsafe action when a safe one still exists. The end-to-end model keeps running until no action is safe (80 such decisions on one course, against none), so the shield cannot help.

The game frames are text describing positions and distances, far from the question-answer and agent data the stages train on. One explanation is that the frozen encoder keeps a general representation that T-Rex can use, and end-to-end training gives some of it up for the tasks it trains on. Training encoder pooling end to end, so that only the encoder side adapts, is the direct test.

### Most deployments do not need zero-shot

Losing T-Rex matters less than it looks, because most decisions inside a business are not zero-shot. A support team routes tickets into the same queues every day, an invoice pipeline applies the same approval rules, and a fraud check asks the same question of every transaction. The set of answers is fixed, the inputs look alike from one week to the next, and the work leaves labels behind as it runs: corrections from staff, resolved tickets, audit outcomes.

Where task data exists, training on it beats generality. On Typed-decisions, the 240M model fine-tuned on 5,400 examples reaches 78.5%, above Jev's 72.7% without task training. Zero-shot ability is what a model needs before any data exists, for a new workflow on its first day.

That first day can be covered by a shadow period, which we propose as the way to deploy a Sphota System One model:

- **Day one.** Deploy the frozen model, which already makes useful decisions zero-shot, and serve its answers.
- **Shadow period.** For a few days, an LLM checks every decision off the request path. It sees the input, the possible answers and the model's choice, and either confirms the choice or gives the right answer. Users still get the System One model's answer at its own speed, so the LLM adds cost but no latency.
- **Fine-tune.** The checked decisions become the training set: real inputs from this deployment, with the LLM's answers as labels. The whole model is fine-tuned on them in about an hour on one GPU, and replaces the frozen model once it agrees with the LLM on a held-out day of traffic.
- **Keep checking a sample.** After the switch, the LLM checks a small share of decisions. If agreement falls, because the inputs have shifted or a new answer was added, another shadow period starts.

Checking every decision, rather than only the uncertain ones, catches the answers the model gets wrong with confidence, which a model that abstains when unsure would never send for review. The shadow period also measures how well the zero-shot model did on live traffic before anything is trained. A few days of a busy workflow give thousands of labelled decisions, about the size of Typed-decisions' training set, whose labels also come from a teacher model; fine-tuned on that set, the 240M model reaches 78.5%. The labels carry the LLM's own mistakes, so a person should review a sample of the disagreements.

## Conclusion

CLM's System One recipe carries over to Sphota-240M, a model 33 times smaller than CLM-8B's backbone. Read out through its encoder alone, a frozen Sphota survives every course of CLM's real-time T-Rex benchmark, as CLM-8B and Jev do, and it does so on a CPU with no GPU. It answers within one game frame and makes 3.2 times as many decisions per course as Jev, whose answers take about nine frames.

Training the whole model through the same stages improves question answering and tool selection: 83.6% hard-negative top-1 against 68.6% for CLM-8B, and 89.0% on BFCL function selection. Fine-tuned from the mid-stage checkpoint with its own heads, it reaches 78.5% on Typed-decisions and 70.3% on Jev-Bench, level with Sphota-240M base. It loses T-Rex, so the two settings serve different uses: the frozen encoder for fast, general decisions including real-time control, and end-to-end training for tasks close to its training data. Jev stays ahead on BFCL (99.2%), WikiRacing (30 of 30) and agreement with the T-Rex planner.

## Limitations

- Single seeds. Each end-to-end run and each pooling comparison is one seed; rows marked three seeds report the mean. Across seeds, scores on these benchmarks vary by 0.3 to 0.8 points, so the smaller differences are not settled.
- Different settings from CLM in the end-to-end runs: a batch of 4,096 instead of 16,384, fixed step budgets, and question-answer inputs cut to 2,048 tokens.
- Our own harnesses for BFCL and WikiRacing, applied the same way to every Sphota model. CLM did not publish its protocols, so the CLM-8B and Jev numbers on these two tasks come from CLM's chart, and our BFCL score covers the choice of function only.
- Mixed hardware in the latency comparison: Sphota ran on an H200 and on CPU, CLM-8B on an RTX 4090 in CLM's published run, and Jev through its hosted API.
- Sphota-240M base is our own pointer-head model, fine-tuned on the same benchmarks.

## Next steps

- Train encoder pooling end to end, to see whether the gains on question answering and tool selection can be kept without losing T-Rex.
- Repeat the recipe on Lithium, our 592M Sphota, also trained on 2T tokens.
- Warm the vector cache before a T-Rex course, so states seen for the first time do not arrive late on CPU.
- Measure CLM-8B on our own hardware for a same-machine latency comparison.
- Test the shadow period: label a few days of decisions with an LLM, fine-tune on them, and measure how many days of traffic it takes to match the LLM.
