# Which tensor earns its place in GPU memory?

[Original article](https://rayan-elidrissi.github.io/articles/memory/)

Rayan El Idrissi · Systems · December 2026

Research post · Measured on an RTX 5070 Laptop GPU

[Code](https://rayan-elidrissi.github.io/articles/memory/lab/memory.py) · [Results](https://rayan-elidrissi.github.io/articles/memory/lab/results/memory.json)

Training a network stores activations on the way forward and reads them on the way back. When they do not fit, some can wait in host memory. I spent my effort on choosing which ones to move. On a synthetic schedule, that choice hardly mattered. Fetching them early did, and cut the cost at 80% of the memory from 29% to 1%. Then I trained real networks. Moving activations early was still far better than PyTorch’s built-in option, and throwing them away to compute them again was usually better than both.

Fig. 01. Added time per step against keeping everything on the GPU, as the memory budget shrinks. Median of nine runs, each paired with a resident run just before and just after it.

## Results

| Added step time | Pyramid, 80% | Pyramid, 40% | Fast kernels, 40% | Time to decide |
| --- | --- | --- | --- | --- |
| On demand | +29% | +78% | +177% | < 0.4 ms |
| Largest first, prefetched | +1% | +38% | +126% | ≤ 0.1 ms |
| Longest gap first, prefetched | +1% | +38% | +127% | ≤ 0.1 ms |
| Search in a timing model | +1% | +36% | +158% | 17–55 ms |

These numbers come from a schedule of synthetic kernels, which isolates the effect of timing. [Real training](https://rayan-elidrissi.github.io/articles/memory/#training) follows below.

## The setting

I built a schedule that has the memory shape of a training step. Sixteen layers run forward, then backward in reverse order. Layer i writes an activation that its own backward step will read. The first activation therefore waits the longest and the last one hardly at all. “Pyramid” uses sizes from 96 MB down to 8 MB, like a convolutional network. “Uniform” uses sixteen tensors of 40 MB. “Fast kernels” is the pyramid with half the computation, so transfers have less work to hide behind.

The code calls the CUDA driver directly. There is no framework between the schedule and the hardware, so nothing else allocates, caches or reorders. Three queues run in parallel. One computes, one copies out and one copies in. The link moved 13.8 GB/s in each direction for large transfers.

## When matters more than which

Bringing back a tensor of s bytes over a link of bandwidth β takes s/β. If the copy can start while the GPU is doing something else for g milliseconds, the step is delayed by

stall = max(0, s/β − g)

On-demand loading sets g to zero, so each copy is paid in full. A 96 MB activation costs about 7 ms, more than the 2.5 ms forward pass of its layer. Prefetching starts the same copy as soon as earlier tensors leave enough space. All four policies in the 80% pyramid moved the same 192 MB. Three of them hid nearly all of it.

This is why the ranking rule had so little room. The rules “largest first” and “longest gap first” often select the same tensors, because early layers are both large and idle. Where they differ, the prefetch absorbs the difference. The uniform workload, in which every size is equal, shows the same pattern.

## How the clever policy lost

The search policy used a small model of the three queues to try exchanges and keep the best plan. The model was good. Its predicted overhead was within 1.3 points of the measurement in the median case and 6.9 points at worst. I also enumerated all 65,536 subsets for one workload, and the search had found the optimum of the model.

It still lost at the 40% budget with fast kernels, +158% against +126%. The plan had been computed while the laptop GPU was running at a reduced clock. Kernels looked slower than they would be during the benchmark, so moving more data looked free. The search chose to move 468 MB. The simple rules moved 368 MB. An optimiser is only as good as the timings it is given, and on a laptop those timings drift within a minute.

Planning time matters too. The search took up to 55 ms, about one full training step. That is acceptable once per run and unacceptable inside the loop.

## On real networks

I trained three networks in PyTorch on the same GPU. A Transformer with 38 million parameters, “GPT” in the table, predicts the next byte of Python source files. A wider one has 143 million. A ResNet reads enlarged handwritten digits. For each block, the program can keep its activations, move them to host memory or discard them and run the block again during the backward pass [1]. I measured the peak memory and the step time of 133 plans.

| Added step time, fastest plan that fits | GPT, 75% | GPT, 60% | Wide, 75% | Wide, 60% | ResNet, 75% | ResNet, 60% |
| --- | --- | --- | --- | --- | --- | --- |
| PyTorch save_on_cpu | +132% | +197% | +84% | +125% | +82% | +112% |
| Offload, prefetched | +40% | +60% | +7% | – | +24% | +39% |
| Recompute | +11% | +23% | +8% | +15% | +12% | +26% |
| Offload and recompute | +13% | +23% | +12% | +16% | +13% | +19% |

Fig. 03. Added time per training step when the peak must stay under a share of its normal value. Each point is the fastest measured plan of its kind, median of five runs, each paired with a normal step before and after. A missing point means that no plan of that kind fitted.

My prefetching beats the option built into PyTorch by a factor of three to twelve at the 75% budget, because «save_on_cpu» waits for every copy. Recomputing beats my prefetching on two networks out of three. Differences of a few points on the Transformer and the ResNet are within the noise. The wide Transformer is the steadiest measurement, with runs that agree within one or two points in most cases.

## A hidden copy still costs time

My timing model said that three blocks of the Transformer could be moved for free, since the copies fit behind the computation. The measured cost was 14%. To find out why, I ran the same copies while keeping the originals on the GPU, so that nothing ever waited for them. The step still slowed down by about 20%. The copies and the bookkeeping around them slow the work they hide behind.

That gives a simple comparison. A moved block cost 2 to 4 ms on this laptop, even when its copy was well hidden. Running a block again costs its forward time.

| Per block | Copy, one way | Forward pass | Cheaper in practice |
| --- | --- | --- | --- |
| Transformer | 7.0 ms | 1.3 ms | Recompute |
| Wide Transformer | 11.8 ms | 3.6 ms | About equal |
| ResNet, first block | 6.9 ms | 1.2 ms | Recompute |

Wider layers tip the balance. In a Transformer, the computation of a layer grows with the square of its width and its activations grow in proportion. Past some width, moving should win. The wide network here sits close to that point.

## Can the planner learn from its mistakes?

The timing model ignored the cost of hidden copies, so it liked moving too much. On the Transformer it picked plans that cost up to ten points more than the best one. I let it try its five favourite plans for a few real steps and keep the fastest. That helped in some cases and hurt in others, because one short trial is as noisy as the differences it has to judge. The better repair is to put that cost in the model.

## Making the measurement trustworthy

My first results were unusable. Repeated runs of the same schedule differed by 15% as the GPU moved between power states. I made three changes.

- Every run is divided by the mean of two resident runs, one immediately before and one immediately after. The order of policies is shuffled.
- Kernel durations are calibrated inside the benchmark, at the clock speed the benchmark sees. Before this, the timing model was wrong by a factor of two.
- A separate checking run writes a different value into each tensor, erases it on the GPU after it is copied out, and verifies it after reload. A schedule that reads too early fails.

```
overhead = t_policy / mean(t_resident_before, t_resident_after) - 1
```

## Limitations

- The first experiment uses synthetic kernels with chosen durations. Its 1% is a lower bound that real layers did not reach.
- In the second, only blocks at the start of the network are moved or recomputed, in order. Other choices may do better, above all in the ResNet.
- In the first experiment, the memory budget is enforced by the scheduler’s own accounting. In the second, it is the peak reported by the PyTorch allocator. Fragmentation is not measured in either.
- The networks are small, so the time Python needs to launch each operation is part of every measurement. It weighs most on the ResNet.
- One laptop GPU, one link. The ratio of compute time to transfer time sets everything here, and a server has a different one.

## What’s next

I would add the measured cost of a hidden copy to the timing model and vary the width of the Transformer until moving wins. That gives the crossing point, which the model should predict before it is measured. An optimiser such as Checkmate [2] solves the recomputation part exactly and is the baseline to beat. The same test on a server GPU would show how much of this is a property of laptops.

## Reproducing it

The experiments on this page were designed, coded and run with Claude, from Anthropic, on my laptop in December 2026, and the text was drafted with it. [Synthetic schedule](https://rayan-elidrissi.github.io/articles/memory/lab/memory.py) · [Real training](https://rayan-elidrissi.github.io/articles/memory/lab/memory_train.py) · [Results](https://rayan-elidrissi.github.io/articles/memory/lab/results/memory.json) · [Training results](https://rayan-elidrissi.github.io/articles/memory/lab/results/memory_train.json) · [How to rerun it](https://rayan-elidrissi.github.io/articles/memory/lab/reproduce.txt)

## References

1. T. Chen et al. [Training Deep Nets with Sublinear Memory Cost](https://arxiv.org/abs/1604.06174). 2016.
2. P. Jain et al. [Checkmate: Breaking the Memory Wall with Optimal Tensor Rematerialization](https://arxiv.org/abs/1910.02653). MLSys 2020.
3. J. Ren et al. [ZeRO-Offload: Democratizing Billion-Scale Model Training](https://arxiv.org/abs/2101.06840). USENIX ATC 2021.

Related study · [Edge caching and local demand](https://rayan-elidrissi.github.io/articles/cache/)

## Related research

- [Edge caching and local demand](https://rayan-elidrissi.github.io/articles/cache/)
- [3D hand reconstruction and inference latency](https://rayan-elidrissi.github.io/articles/hand/)
