---
title: 'Can computers think?'
description: 'Do large reasoning models really think before they speak? Turing, Searle, Harnad and LeCun on the gap between computing and understanding.'
pubDate: 'Aug 16 2026'
category: 'life'
---

*Originally published on [LinkedIn](https://www.linkedin.com/pulse/can-computers-think-vatsal-hariramani-ect9c/).*

![Illustration of a brain in a glass jar wired into a machine, surrounded by icons of ideas, messages and money](../../assets/can-computers-think/cover.png)

Since the release of OpenAI's o1 model in 2024, leading artificial intelligence laboratories have marketed their latest models as LRMs, or Large Reasoning Models, claiming that these models *think before they speak*. To evaluate that claim, one must first define what thinking actually is - a deceptively tricky task.

## The Case For Machine Thinking

Alan Turing (1950) was one of the first people to address the question "Can machines think?" Instead of defining thinking directly, he replaced the question with a behavioural test he called the Imitation Game, today commonly known as the Turing Test. If a machine successfully fools a human evaluator into thinking it is human, it is considered capable of thinking.

Hilary Putnam's theory of functionalism (1967) further supports this view. He argued that mental states are defined by their functional roles rather than their physical substrate. It does not matter whether a function is achieved using carbon-based neurons or silicon-based chips - what matters is that it is achieved.

Modern AI models appear to satisfy both criteria. Specialised models solve problems from the International Mathematical Olympiad and diagnose rare diseases at levels comparable to specialist physicians. General-purpose models help lawyers argue cases, build complex software, tutor students, and help creatives iterate ideas at the speed of thought - often indistinguishably from human experts. If a mental state is nothing more than a functional role, as Putnam argued, then a system performing these functions across the entire breadth of human knowledge has mental states and is capable of thinking.

## Why This Argument Falls Short

This essay argues the contrary. It proposes a minimal but defensible criterion: **thinking requires not merely the production of correct outputs, but genuine understanding of what those inputs and outputs mean.**

Both Turing and Putnam, compelling as they sound, mistake computing performance for thinking.

Consider a calculator presented with 2 + 2. It returns 4 correctly and instantaneously. But would you call it thinking? A better term might be *computing*. The symbol "4" connects to nothing beyond other symbols in the calculator's circuitry. A child who has counted four apples, four steps, four coins understands that "4" refers to a quantity of real things in the world. That understanding is grounded in physical experience. The calculator has no such grounding. It is simply transforming one string of symbols into another, flawlessly.

## The Problem Persists at Any Scale

This may seem like an oversimplification given the billions of calculations these complex models perform per request. But grounding is not a limitation of simple devices alone.

John Searle's Chinese Room thought experiment (1980) demonstrates that the same problem persists at any scale of complexity. Imagine a person locked in a room, receiving slips of paper with Chinese symbols. The person does not understand Chinese but has a rulebook specifying exactly which symbols to write in response to any input. To an observer outside, the responses appear fluent and meaningful. Yet the person inside understands nothing.

The conclusion is clear: no matter how large the rulebook or how fast the room responds, there is an inherent absence of understanding. The room manipulates syntax - the formal structure of symbols - but has no access to semantics, the *meaning* those symbols carry. An LLM is, at its core, the room scaled up.

## Why More Data Cannot Fix This

Harnad's symbol grounding problem (1990) explains precisely why this gap cannot be closed from within language alone. If every symbol in a dictionary is defined by other symbols in the same dictionary, meaning is perpetually deferred through an infinite recursive loop of lookups. For a symbol to ultimately mean something, a minimal subset of symbols must be grounded in sensorimotor experience.

A person who has never perceived the colour red cannot have its meaning conveyed through symbols alone.

One might object that contemporary models are no longer limited to text - they process speech, images, and video. But Harnad did not point to a lack of input modalities. He pointed to a lack of *sensory experience*. The architecture of these models remains the same at its core: predicting the next token based on relational patterns between inputs, now derived from multiple modalities instead of just text. It is the same pattern completion machinery with a wider input vocabulary. It is equivalent to giving the Chinese Room a picture and audio dictionary.

## An Engineering Confirmation

LeCun (2022) arrives at the same conclusion from an engineering perspective. He argues that much of human common-sense knowledge results from direct interaction with the physical world, and that systems without such experience can only produce knowledge that is shallow and disconnected from reality. He illustrates this by noting that an adolescent learns to drive in roughly twenty hours of embodied practice, while machine learning systems require orders of magnitude more exposure and still fail in rare situations.

## The Empirical Evidence

Together, Searle, Harnad, and LeCun converge on the same theoretical conclusion: contemporary models, however complex and powerful, are fundamentally pattern completion systems that lack genuine understanding of their inputs and outputs. The minimal criterion proposed at the outset remains unmet.

This theoretical conclusion finds empirical confirmation in recent research. Shojaee et al. (2025), in a study published by Apple Machine Learning Research titled *The Illusion of Thinking*, demonstrated that frontier LRMs reason inconsistently across structurally similar problems, succeeding on some while failing on logically equivalent ones - showing that models fail to develop generalizable reasoning capabilities beyond certain complexity thresholds.

## So, Can Computers Think?

The answer is no - not today, and not with current architectures. Computers cannot think because they lack the genuine understanding that thinking requires.

LeCun's vision of world models - agents causally embedded in reality, learning through consequence rather than passive observation - points toward a more promising architectural direction.

Until that architecture exists, what contemporary systems perform before responding is not thinking.

It is, as Apple's researchers named it, **an illusion.**
