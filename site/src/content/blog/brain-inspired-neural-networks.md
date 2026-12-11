---
title: 'Brain-inspired neural networks: what AI borrows from the brain, and where it differs'
description: 'From McCulloch–Pitts to spiking neurons and Loihi: what artificial neural networks copy from real brains, with code, and the big ways they still differ.'
pubDate: 2026-12-11T10:00:00Z
tags: ['neuroscience', 'deep-learning', 'neural-networks', 'neuromorphic']
coverLabel: 'Brain-inspired AI'
draft: false
---

A **neural network** is called that because its earliest designers were trying to model the brain. Eighty years later, the link is real but loose. Modern deep learning borrows a few big ideas from neuroscience (simple units, weighted connections, layered feature detectors) and ignores most of the rest. A separate field, **neuromorphic computing**, tries to stay much closer to biology with **spiking neurons** and special chips.

In this post I compare a biological neuron with an artificial one, walk through the history from 1943 to convolutional networks, contrast how brains and networks learn, show a short Python sketch of a perceptron and a leaky integrate-and-fire neuron, and finish with what today's networks still do not do like a brain.

## The biological neuron in one picture

![Diagram of a multipolar neuron showing dendrites, cell body, nucleus, axon with myelin sheath, and axon terminals](https://upload.wikimedia.org/wikipedia/commons/thumb/1/10/Blausen_0657_MultipolarNeuron.png/1280px-Blausen_0657_MultipolarNeuron.png)
*A multipolar neuron: dendrites receive signals, the axon sends them on. Image: [BruceBlaus](https://commons.wikimedia.org/wiki/File:Blausen_0657_MultipolarNeuron.png), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), via Wikimedia Commons.*

A neuron collects input on its **dendrites**, from thousands of other cells. Those inputs change the electrical voltage across its membrane. If the voltage crosses a **threshold**, the neuron fires a brief electrical pulse, a **spike** (action potential), down its **axon**. At the axon terminals, **synapses** pass the signal to the next neurons. Some synapses push the next neuron towards firing (excitatory), others push it away (inhibitory). Learning, to a large extent, is changing the strength of synapses.

The scale is hard to picture:

- **Neurons:** about **86 billion** in an adult human brain, with roughly as many non-neuronal cells. This comes from a 2009 cell count by [Azevedo, Herculano-Houzel and colleagues](https://bionumbers.hms.harvard.edu/bionumber.aspx?id=106399), which replaced the older, never-measured "100 billion" figure.
- **Synapses:** estimates are in the order of **10^14**. AI Impacts guesses about 1.8 to 3.2 × 10^14 for the whole brain, extrapolated from neocortex counts, so treat any single number as rough ([AI Impacts summarises the estimates and their limits](https://aiimpacts.org/scale-of-the-human-brain/)).
- **Power:** the brain uses about **20% of the body's energy** at rest ([BrainFacts, Society for Neuroscience](https://www.brainfacts.org/Brain-Anatomy-and-Function/Anatomy/2019/How-Much-Energy-Does-the-Brain-Use-020119)), which is usually quoted as about **20 watts**. A NIST researcher puts it as exaflop-scale computing [with just 20 watts of power](https://www.nist.gov/node/1736171). A 2021 PNAS paper by [Levy and Calvert](https://pmc.ncbi.nlm.nih.gov/articles/PMC8106317) argues the "oft-quoted 20 W" needs splitting up, and estimates that cortical *computation* itself uses only about 0.1 W, with long-distance communication costing far more.

Keep those three numbers in mind. They are the gap that neuromorphic engineers are chasing.

## The artificial neuron

An artificial neuron keeps only the outline of that story. It takes inputs `x`, multiplies each by a **weight** `w` (the synapse strength), adds a **bias** `b`, and passes the sum through an **activation function** `f`:

```text
y = f(w · x + b)
```

| Biology | Artificial neuron |
| --- | --- |
| Dendrites receive input | Input vector `x` |
| Synapse strength | Weight `w` |
| Membrane voltage summing inputs | Weighted sum `w · x + b` |
| Threshold and spike | Activation function (step, ReLU, GELU) |
| Spikes over time | A single number per forward pass |
| Changes in synapse strength | Weight updates during training |

The last two rows are where the copy is weakest. A real neuron lives in continuous time and talks in spikes. A standard artificial neuron computes one value, once, and has no notion of time unless the architecture adds it.

## A short history: 1943 to convolutional networks

### McCulloch and Pitts (1943)

Warren McCulloch and Walter Pitts published [A Logical Calculus of the Ideas Immanent in Nervous Activity](https://en.wikipedia.org/wiki/A_Logical_Calculus_of_the_Ideas_Immanent_in_Nervous_Activity) in the *Bulletin of Mathematical Biophysics* in 1943. Their neuron was binary: it fired (1) or did not (0), depending on whether its excitatory inputs reached a threshold, and inhibitory inputs could block it. They showed that networks of these units can compute logical functions. The weights were fixed by hand. There was no learning rule in the core model.

### Rosenblatt's perceptron (1958)

Frank Rosenblatt added learning. His 1958 paper, *The perceptron: a probabilistic model for information storage and organization in the brain* in *Psychological Review* ([citation and background](https://en.wikipedia.org/wiki/Perceptron)), framed memory as stored in connections. According to the [Cornell Chronicle](https://news.cornell.edu/stories/2019/09/professors-perceptron-paved-way-ai-60-years-too-soon), the US Office of Naval Research demonstrated the perceptron in July 1958 on an IBM 704, where it learned to tell apart punch cards marked on the left from those marked on the right. In 1969 Marvin Minsky and Seymour Papert's book *Perceptrons* showed the limits of single-layer perceptrons, and the Chronicle describes that critique as helping to bring on an "AI winter".

Here is the perceptron learning rule in a few lines of Python. It learns logical AND, which a single perceptron can do because AND is linearly separable (XOR is not; the 1969 book showed that single-layer perceptrons cannot learn XOR).

```python
import numpy as np

def train_perceptron(X, y, epochs=20, lr=1.0):
    """X: (n_samples, n_features). y: labels in {0, 1}."""
    w = np.zeros(X.shape[1])
    b = 0.0
    for _ in range(epochs):
        for xi, target in zip(X, y):
            pred = 1 if xi @ w + b > 0 else 0
            error = target - pred        # -1, 0 or +1
            w += lr * error * xi         # strengthen or weaken "synapses"
            b += lr * error
    return w, b

X = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], dtype=float)
y = np.array([0, 0, 0, 1])               # logical AND

w, b = train_perceptron(X, y)
print([1 if x @ w + b > 0 else 0 for x in X])   # [0, 0, 0, 1]
```

The update only changes weights when the prediction is wrong, and it moves them in the direction that would have fixed the mistake.

### Hubel and Wiesel, the neocognitron and CNNs

The most successful borrowing from neuroscience came from vision. In the late 1950s David Hubel and Torsten Wiesel recorded from single neurons in the visual cortex of cats. They found **simple cells** that respond to edges at a particular angle and position, and **complex cells** that respond to an edge wherever it falls within a larger area. Their work on information processing in the visual system earned them a share of the 1981 Nobel Prize in Physiology or Medicine ([summary on Wikipedia](https://en.wikipedia.org/wiki/David_H._Hubel)).

Kunihiko Fukushima turned that idea into a network. His **neocognitron** (published in *Biological Cybernetics* in 1980) stacked layers of **S-cells**, which detect local features, and **C-cells**, which tolerate small shifts in those features. Features are combined layer by layer until higher layers recognise whole patterns ([overview](https://en.wikipedia.org/wiki/Neocognitron)).

Swap S-cells for **convolution** and C-cells for **pooling**, train the whole thing end to end with backpropagation, and you have a **convolutional neural network (CNN)**. Yann LeCun and colleagues did exactly that in 1989 to read handwritten US zip codes, work that led to LeNet ([LeNet history](https://en.wikipedia.org/wiki/LeNet)). Local receptive fields, shared weights and a hierarchy of features are still the core of image models today.

## How brains learn vs how networks learn

### Hebbian learning and STDP

In his 1949 book *The Organization of Behavior*, Donald Hebb proposed that when one neuron repeatedly helps to make another fire, the connection between them grows stronger ([Hebbian theory](https://en.wikipedia.org/wiki/Hebbian_theory)). It is often shortened to "cells that fire together wire together". A plain Hebbian rule is unstable (weights grow without limit), so models add normalising rules such as Oja's rule or BCM theory.

Experiments in the late 1990s showed that **timing** matters. In **spike-timing-dependent plasticity (STDP)**, if the input neuron spikes a few milliseconds *before* the output neuron, the synapse strengthens. If it spikes *after*, the synapse weakens. Key studies include Markram et al. (*Science*, 1997) and Bi and Poo (*Journal of Neuroscience*, 1998), and the effective window is typically tens of milliseconds ([STDP overview](https://en.wikipedia.org/wiki/Spike-timing-dependent_plasticity)).

The important property: Hebbian learning and STDP are **local**. A synapse only needs to know what the two neurons on either side of it are doing.

### Backpropagation

Deep learning trains networks with **backpropagation**, popularised by Rumelhart, Hinton and Williams in their 1986 *Nature* paper "Learning representations by back-propagating errors" ([history](https://en.wikipedia.org/wiki/Backpropagation)). The network makes a prediction, computes a single global error, and then sends error signals backwards through every layer to work out how each weight should change.

That works extremely well on GPUs, but it is hard to map onto biology. One problem is **weight transport**: the backward pass reuses the exact forward weights, which would require each synapse to know the strength of synapses elsewhere. Lillicrap and colleagues showed in [Random feedback weights support learning in deep neural networks](https://arxiv.org/abs/1411.0247) that networks can still learn when the backward pass uses *random* fixed weights, which is one of several attempts to find a more brain-like version of backprop. Whether the brain does anything like backpropagation is still an open research question.

| | Brain (Hebbian / STDP) | Deep learning (backprop) |
| --- | --- | --- |
| Information used | Local activity of two neurons | Global error from the output |
| Timing | Spike order in milliseconds | No time, just layers |
| Supervision | Mostly unsupervised, plus reward signals | Usually a loss on labelled or next-token data |
| Runs during | Normal life, all the time | A separate training phase |

## Spiking neural networks and the LIF neuron

A **spiking neural network (SNN)** keeps time and spikes. Each neuron has a membrane voltage that rises with input, leaks back towards rest, and emits a spike when it crosses a threshold. The classic model is the **leaky integrate-and-fire (LIF)** neuron. In the textbook [Neuronal Dynamics](https://neuronaldynamics.epfl.ch/online/Ch1.S3.html) by Gerstner, Kistler, Naud and Paninski, it is written as:

```text
tau_m * du/dt = -(u - u_rest) + R * I(t)
if u reaches threshold theta: emit a spike, then reset u to u_r
```

Here `u` is the membrane voltage, `u_rest` the resting voltage, `tau_m` the membrane time constant, `R` the membrane resistance and `I(t)` the input current. A simple Euler simulation looks like this:

```python
import numpy as np

def simulate_lif(I, dt=0.1, tau_m=10.0, R=1.0,
                 u_rest=-65.0, u_reset=-70.0, theta=-50.0):
    """Leaky integrate-and-fire neuron.
    I: input current per time step (nA). Times in ms, voltages in mV, R in megaohms.
    Returns the voltage trace and the spike times (ms)."""
    u = u_rest
    trace, spike_times = [], []
    for step, current in enumerate(I):
        du = (-(u - u_rest) + R * current) * (dt / tau_m)   # leak + input
        u += du
        if u >= theta:                     # threshold crossed: spike
            spike_times.append(step * dt)
            u = u_reset                    # reset after the spike
        trace.append(u)
    return np.array(trace), spike_times

I = np.full(1000, 20.0)                    # 100 ms of constant 20 nA input
trace, spikes = simulate_lif(I)
print(len(spikes), "spikes at", spikes)
```

With these numbers the input alone would hold the voltage at -45 mV, above the -50 mV threshold, so the neuron fires regularly (about every 16 ms after the first spike). Lower the current to 10 nA and the voltage settles at -55 mV and never fires. That is the core behaviour of a spiking neuron: **it is silent unless its input is strong enough**, and its output is a pattern of spike times, not a single number.

Training SNNs is harder than training ordinary networks because a spike is an all-or-nothing event with no useful gradient. A common workaround is **surrogate gradients**: use the real spike in the forward pass and a smooth approximation in the backward pass ([Neftci, Mostafa and Zenke, 2019](https://arxiv.org/abs/1901.09948)).

## Neuromorphic hardware

GPUs are built for dense matrix maths. Neuromorphic chips are built for spikes: many small cores, memory placed next to compute, and work done only when a spike arrives.

| Chip / system | Year | Neurons | Synapses | Notes |
| --- | --- | --- | --- | --- |
| IBM TrueNorth | 2014 | ~1 million | ~256 million | 4,096 cores, 5.4 billion transistors, 63 mW on a 400×240, 30 fps video task ([Merolla et al., *Science*](https://www.research.ibm.com/publications/a-million-spiking-neuron-integrated-circuit-with-a-scalable-communication-network-and-interface)) |
| Intel Loihi | 2017 | ~130,000 | — | 128 cores, 14 nm, on-chip learning engines ([Intel](https://www.intel.fr/content/www/fr/fr/research/neuromorphic-computing.html)) |
| Intel Loihi 2 | 2021 | ~1 million per chip | — | Intel 4 process, "graded" spikes that carry a value ([IEEE Spectrum](https://spectrum.ieee.org/neuromorphic-computing-with-lohi2)) |
| Intel Hala Point | 2024 | up to 1.15 billion | 128 billion | 1,152 Loihi 2 chips, up to 2,600 W ([Intel](https://www.intel.com/content/www/us/en/newsroom/news/intel-builds-worlds-largest-neuromorphic-system.html)) |

Intel compares Hala Point's neuron count to an owl's brain or a capuchin monkey's cortex. That puts the gap in perspective: the largest neuromorphic system announced so far has about 1% of the neurons and around 0.1% of the synapses of a human brain, and draws over a hundred times the brain's power at full load. These chips are research platforms. They shine on sparse, event-driven tasks (sensor processing, some optimisation problems), not on training a large language model.

## What today's networks do not do like brains

Large language models are built from billions of artificial neurons, but they are not brain simulations. The [Transformer](/blog/transformer-architecture-explained/) behind them is an engineering design: attention, matrix multiplication and backpropagation, with no spikes and no biological learning rules. Some clear differences:

- **No spikes, no time.** A Transformer processes tokens in a fixed series of layers. A brain runs continuously, and the timing of spikes carries information.
- **Dense, not sparse, activity.** In a standard dense network every neuron in a layer computes on every input. Biological activity is sparse and event-driven, which is a big part of the energy gap.
- **Training is separate from use.** A model is trained, frozen, then deployed. Brains learn all the time. When a network is trained on new tasks one after another, it tends to lose old skills, a problem known as **catastrophic forgetting** ([Kirkpatrick et al.](https://arxiv.org/abs/1612.00796)).
- **Non-local learning.** Backprop needs a global error signal and symmetric backward weights. Synapses in the brain mostly learn from local activity, plus broadcast signals such as reward.
- **Much simpler neurons.** Real neurons have dendrites that do their own processing, many cell types and chemical signalling. An artificial neuron is a weighted sum and a nonlinearity.
- **Energy.** A brain runs on roughly 20 W. Training and serving large models uses data centres.

None of this means the brain is the "right" design for AI. Planes do not flap their wings. But the brain is still the best working example of general, efficient, always-learning intelligence, so it keeps supplying ideas.

▶ **Watch:** [But what is a neural network? | Deep learning chapter 1](https://www.youtube.com/watch?v=aircAruvnKk) — 3Blue1Brown.

## Key takeaways

- An artificial neuron copies the outline of a real one: weighted inputs, a sum and a threshold-like activation. It drops spikes, time and most of the biology.
- The line runs from McCulloch and Pitts (1943) to Rosenblatt's perceptron (1958), and from Hubel and Wiesel's visual cortex work to Fukushima's neocognitron and CNNs.
- Brains learn with local rules such as Hebbian learning and STDP. Deep learning uses backpropagation, which works well but is hard to map onto biology.
- Spiking neural networks and LIF neurons keep time and spikes, and run on neuromorphic chips such as IBM TrueNorth and Intel Loihi 2.
- The brain's roughly 86 billion neurons, ~10^14 synapses and ~20 W budget are still far beyond any chip. Today's networks also lack continual learning and sparse, event-driven activity.

## References

- [Equal numbers of neuronal and nonneuronal cells make the human brain an isometrically scaled-up primate brain (BioNumbers entry)](https://bionumbers.hms.harvard.edu/bionumber.aspx?id=106399) — Azevedo et al., *Journal of Comparative Neurology*, 2009, via Harvard BioNumbers
- [Scale of the Human Brain](https://aiimpacts.org/scale-of-the-human-brain/) — AI Impacts
- [How Much Energy Does the Brain Use?](https://www.brainfacts.org/Brain-Anatomy-and-Function/Anatomy/2019/How-Much-Energy-Does-the-Brain-Use-020119) — BrainFacts.org, Society for Neuroscience, 2019
- [Brain-Inspired Computing Can Help Us Create Faster, More Energy-Efficient Devices — If We Win the Race](https://www.nist.gov/node/1736171) — Advait Madhavan, NIST, 2023
- [Communication consumes 35 times more energy than computation in the human cortex, but both costs are needed to predict synapse number](https://pmc.ncbi.nlm.nih.gov/articles/PMC8106317) — Levy and Calvert, PNAS, 2021
- [A Logical Calculus of the Ideas Immanent in Nervous Activity](https://en.wikipedia.org/wiki/A_Logical_Calculus_of_the_Ideas_Immanent_in_Nervous_Activity) — overview of McCulloch and Pitts, 1943, Wikipedia
- [Perceptron](https://en.wikipedia.org/wiki/Perceptron) — Wikipedia (cites Rosenblatt, *Psychological Review* 65(6), 1958)
- [Professor's perceptron paved the way for AI – 60 years too soon](https://news.cornell.edu/stories/2019/09/professors-perceptron-paved-way-ai-60-years-too-soon) — Cornell Chronicle, 2019
- [David H. Hubel](https://en.wikipedia.org/wiki/David_H._Hubel) — Wikipedia
- [Neocognitron](https://en.wikipedia.org/wiki/Neocognitron) — Wikipedia
- [LeNet](https://en.wikipedia.org/wiki/LeNet) — Wikipedia
- [Hebbian theory](https://en.wikipedia.org/wiki/Hebbian_theory) — Wikipedia
- [Spike-timing-dependent plasticity](https://en.wikipedia.org/wiki/Spike-timing-dependent_plasticity) — Wikipedia
- [Backpropagation](https://en.wikipedia.org/wiki/Backpropagation) — Wikipedia
- [Random feedback weights support learning in deep neural networks](https://arxiv.org/abs/1411.0247) — Lillicrap et al., 2014
- [Neuronal Dynamics: integrate-and-fire models](https://neuronaldynamics.epfl.ch/online/Ch1.S3.html) — Gerstner, Kistler, Naud and Paninski, Cambridge University Press
- [Surrogate Gradient Learning in Spiking Neural Networks](https://arxiv.org/abs/1901.09948) — Neftci, Mostafa and Zenke, 2019
- [A million spiking-neuron integrated circuit with a scalable communication network and interface](https://www.research.ibm.com/publications/a-million-spiking-neuron-integrated-circuit-with-a-scalable-communication-network-and-interface) — Merolla et al., *Science*, 2014, IBM Research
- [Neuromorphic Computing](https://www.intel.fr/content/www/fr/fr/research/neuromorphic-computing.html) — Intel Labs
- [Intel's Neuromorphic Chip Gets A Major Upgrade](https://spectrum.ieee.org/neuromorphic-computing-with-lohi2) — Samuel K. Moore, IEEE Spectrum, 2021
- [Intel Builds World's Largest Neuromorphic System to Enable More Sustainable AI](https://www.intel.com/content/www/us/en/newsroom/news/intel-builds-worlds-largest-neuromorphic-system.html) — Intel, 2024
- [Overcoming catastrophic forgetting in neural networks](https://arxiv.org/abs/1612.00796) — Kirkpatrick et al., 2016
- [But what is a neural network? | Deep learning chapter 1](https://www.youtube.com/watch?v=aircAruvnKk) — 3Blue1Brown (video)
