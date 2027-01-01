# Which edge node should keep the next copy?

[Original article](https://rayan-elidrissi.github.io/articles/cache/)

Rayan El Idrissi, Farah Ait Salaht and Laëtitia Della Maestra · ESILV · De Vinci Research Day, 4 March 2025 · Replay study by Rayan El Idrissi, December 2026

Research post · Trace-driven simulation

[Poster](https://rayan-elidrissi.github.io/articles/cache/assets/poster.png) · [Code](https://rayan-elidrissi.github.io/articles/cache/lab/cache.py) · [Results](https://rayan-elidrissi.github.io/articles/cache/lab/results/cache.json)

An accurate forecast of tomorrow’s most popular file can still waste storage on a device where nobody asks for it. Farah Ait Salaht, Laëtitia Della Maestra and I designed a caching scheme for edge networks in which nodes share what they learn about demand. Replaying it in simulation shows who pays when sharing goes too far. With fully local tastes, a shared forecast took the three quietest nodes from a 46% hit rate to 20%, below a plain LRU cache at 30%.

Fig. 01. Hit rate of eight edge nodes as demand becomes more local. The quietest node serves 80 requests per period and the busiest serves 3,000. Mean and 95% interval over ten seeds.

## Results

| Hit rate, three quietest nodes | Same tastes everywhere | 40% local | 100% local |
| --- | --- | --- | --- |
| LRU | 29.2% | 21.4% | 29.8% |
| Shared forecast | 51.9% | 34.9% | 19.9% |
| Local forecast | 45.8% | 39.3% | 46.4% |
| Partially pooled, one strength | 51.9% | 40.4% | 43.7% |
| Partially pooled, one strength per node | 51.8% | 41.3% | 45.1% |

Sharing is worth six points to a quiet node when everybody wants the same files. It costs 26 points when nobody does. A mixture of the two forecasts keeps most of the gain and avoids most of the loss.

## The problem

An edge cache stores copies of files close to the people who request them. Each request served locally avoids a trip to the origin server. A small node has room for few files and sees few requests, so it has little evidence about what its users will want next. Its neighbours have more. Whether their evidence is relevant is exactly what the small node cannot tell from its own data.

Fig. 02. Our poster from De Vinci Research Day. The proposed design trains a demand model on each node, aggregates the updates into a shared model and lets a reinforcement learning policy choose what to store.

The poster describes a federated design in the sense of McMahan et al. [1]. Nodes share model updates and keep their request logs. The study below starts with counting and a greedy rule, which makes the effect of sharing visible without the noise of training. It then adds the learned parts of the poster and measures what they bring. The numbers on this page come from this replay. They are not comparable with the curves on the poster.

## The replay

Eight nodes request files from a catalogue of 1,500. File popularity follows a Zipf law with exponent 0.9, in line with web traces [2], and 3% of the files change rank in each period. Sizes are log-normal. Each cache holds 3% of the total volume of the catalogue. A parameter ρ sets the share of demand that is specific to a node.

pₙ(f) = (1 − ρ) p_shared(f) + ρ p_local,n(f)

At the start of each period, a policy fills the cache from its forecast. The period is then replayed request by request. LRU and LFU update after every request, as they would in production. The first four of sixteen periods are discarded as warm-up.

## How much should a node trust the others?

Let c be the decayed request counts of a node, n their sum and g the forecast pooled over all nodes. The partially pooled forecast is

p̂(f) = (c(f) + k g(f)) / (n + k)

Here k is the number of imaginary requests that the shared forecast is worth. A node that has seen far more than k requests relies on itself. A node that has seen fewer leans on the group. I chose k at each period by checking which value best predicted the previous one. The median choice fell from 100,000 with identical tastes, the largest value allowed, to 650 with fully local ones.

## A second mistake, hidden by the average

A single k looked sufficient at first. Over all requests it was within half a point of the best policy at every setting. The view by node says otherwise. With fully local demand, the quiet nodes scored 43.7% with the mixture and 46.4% on their own. The busy nodes send most of the requests, so they decide which k scores best, and the quiet ones inherit it.

Fitting k separately at each node recovers about half of that gap, reaching 45.1%. The rest is the price of estimating one more number from 80 requests. The general lesson is to report hit rate per node. The request-weighted average is dominated by the nodes that need help least.

## Does the learned method on the poster do better?

I trained a small demand model on the same requests. It gives each file a learned bias and passes the node’s own recent counts through a small network. The nodes train it locally and average their weights five times per period, as in federated averaging [1]. No node ever shows its counts. A second version refines the shared model on each node, as the poster proposes. A third keeps the counting formula and learns the placement rule from the hits it earns.

| Hit rate, all requests | Same tastes | 40% local | 100% local |
| --- | --- | --- | --- |
| Counting formula | 51.8% | 44.7% | 50.6% |
| Formula, learned placement | 51.7% | 44.7% | 50.6% |
| Federated model | 50.9% | 42.9% | 48.8% |
| Federated, refined on the node | 50.8% | 43.2% | 49.1% |
| Formula, neighbours answer misses | 52.6% | 53.5% | 63.5% |

Fig. 03. The learned parts of the poster against the formula, on the same requests. In the blue line, a node that misses asks the other seven before the origin. Mean and 95% interval over ten seeds.

The learned model never beat the formula, which has one number to fit per node. The learned placement rule moved the hit rate by 0.2 points at most, so the greedy rule was already close to the best of its family.

The model has one real strength. With fully local tastes, sharing counts dropped the quiet nodes to 20%. Sharing weights kept them at 42%, because the network still looks at the node’s own requests. For nodes that may not publish even their totals, three or four points of hit rate could be a fair price for that.

It also has a cost that the hit rate hides. Its forecasts change more from one period to the next, so quiet nodes download more files just to keep up. At 40% local demand, they fetched 94% of their traffic volume from the origin with the federated model and 83% with the formula.

## The larger gain is next door

The last row of the table changes no forecast. When a node misses, it asks the other seven before going to the origin. That is worth nine points at 40% local demand and thirteen at 100%, more than any forecast in this study. The gain grows as tastes diverge, because the nodes then store different files. With identical tastes they all store the same ones and have little to offer each other.

## Hits and bytes ask for different caches

A cache filled to maximise hits prefers many small files. One filled to minimise traffic keeps the popular large ones. With identical tastes and the same forecast, the first served 51.8% of requests and 35.1% of bytes. The second served 44.5% of requests and 45.4% of bytes.

```
value = p[n] / size    # maximise requests served
value = p[n]           # maximise bytes served, per unit of space
```

One line of code moves ten points from one metric to the other. A paper that reports a single hit rate has chosen an objective, whether or not it says so.

## How much is left?

A policy that knows the next period in advance reaches 61.1% over all requests with shared tastes, against 51.8% for the best forecast. That ceiling comes from the same greedy filling rule and a cache that stays fixed within the period. It is a reference for the forecaster. It is not the optimum of Belady’s algorithm [3], which can replace files between requests.

## Limitations

- The requests are synthetic and independent. Real sessions have bursts, which favour LRU.
- The demand model is much smaller than the LSTM and Transformer forecasters named on the poster. More data and longer histories could change the ranking.
- Requests between neighbours are counted as free. On a real network they cost time and capacity.
- The placement rule is learned by direct search over two parameters. It is a simple stand-in for the reinforcement learning agent of the poster.

## What’s next

The next step is a public trace with node identities. It would show whether real nodes differ enough for cooperation to pay, and whether real bursts give a learned model something that counting misses. I would start with cooperation, since it has the most to gain.

## Acknowledgements

The caching design is joint work with Farah Ait Salaht and Laëtitia Della Maestra. The replay study and its errors are mine.

The experiments on this page were designed, coded and run with Claude, from Anthropic, on my laptop in December 2026, and the text was drafted with it. [Replay](https://rayan-elidrissi.github.io/articles/cache/lab/cache.py) · [Learned methods](https://rayan-elidrissi.github.io/articles/cache/lab/cache_learned.py) · [Results](https://rayan-elidrissi.github.io/articles/cache/lab/results/cache.json) · [Learned results](https://rayan-elidrissi.github.io/articles/cache/lab/results/cache_learned.json) · [How to rerun it](https://rayan-elidrissi.github.io/articles/cache/lab/reproduce.txt)

## References

1. B. McMahan et al. [Communication-Efficient Learning of Deep Networks from Decentralized Data](https://arxiv.org/abs/1602.05629). AISTATS 2017.
2. L. Breslau et al. [Web Caching and Zipf-like Distributions: Evidence and Implications](https://doi.org/10.1109/INFCOM.1999.749260). INFOCOM 1999.
3. L. A. Belady. [A Study of Replacement Algorithms for a Virtual-Storage Computer](https://doi.org/10.1147/sj.52.0078). IBM Systems Journal, 1966.

Related study · [GPU memory placement for neural networks](https://rayan-elidrissi.github.io/articles/memory/)

## Related research

- [GPU memory placement for neural networks](https://rayan-elidrissi.github.io/articles/memory/)
- [SIRIUS dataset consistency on Sui](https://rayan-elidrissi.github.io/articles/sirius/)
