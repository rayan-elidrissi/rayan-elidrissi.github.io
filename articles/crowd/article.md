# A crowd count can be right for the wrong reasons

[Original article](https://rayan-elidrissi.github.io/articles/crowd/)

Rayan El Idrissi · Computer vision · P2PNet study · December 2026

Research post · Controlled replication on synthetic crowds

[P2PNet paper](https://arxiv.org/abs/2107.12746) · [Code](https://rayan-elidrissi.github.io/articles/crowd/lab/crowd.py) · [Results](https://rayan-elidrissi.github.io/articles/crowd/lab/results/crowd.json) · [Project notes](https://github.com/rayan-elidrissi/point-based-crowd-counting)

I trained a small point-based crowd counter and kept only the images where its count was right to within one person. Those images still contained nine localisation mistakes each. The model had missed some heads, invented as many others, and the errors cancelled. I came to this through P2PNet, a method that predicts one point per head. Its central idea, giving each person exactly one prediction, turns out to be worth far more than cleaning up duplicates afterwards.

Fig. 01. Left, each dot is one of 300 test images. A model whose count reflected its mistakes would lie on the grey line. Right, share of heads missed where people are far apart and where they are close together, with the range over three training seeds.

## Results

| Mean of 3 seeds, 52 people per image | Counting error | Mistakes per image | nAP | Missed, densest quarter |
| --- | --- | --- | --- | --- |
| Nearest head gets credit | 21.9 | 71.7 | 0.23 | 94% |
| Nearest head, duplicates removed | 11.0 | 22.4 | 0.68 | 61% |
| One-to-one matching | 2.6 | 11.7 | 0.95 | 27% |
| One-to-one, duplicates removed | 2.6 | 10.7 | 0.94 | 27% |

A mistake is a missed head or a point with no head near it. The best model makes 11.7 of them and reports a counting error of 2.6. The count hides 78% of what went wrong.

## What a count cannot see

Counting is usually scored by mean absolute error. With FN missed heads and FP false points in an image,

counting error = |FP − FN|     mistakes = FP + FN

The first can be zero while the second is large. If the output is one number for an entire square, that may be acceptable. If it is used to find where a crowd is becoming dangerous, it is not. The model missed 4% of heads in the sparsest quarter and 27% in the densest. The missing people are in the places that matter.

## Giving every point a job

The network looks at the image on a grid. Each of its 1,024 cells proposes one point and a score. Training has to decide which proposals are right. The simple rule rewards every proposal close to a head. Around one person, several cells qualify, and all of them learn to fire.

P2PNet [1] uses the Hungarian algorithm to pick a single proposal for each head. The chosen set minimises the total cost over all pairs of proposal i and head j,

cost(i, j) = τ ‖pᵢ − gⱼ‖ − sᵢ

where s is the proposal’s score. Everything unmatched is trained as background, including a near duplicate. DETR [2] uses the same idea for boxes.

## Could a cleanup step do the same?

The usual remedy for duplicates is non-maximum suppression. It keeps the best point and deletes its neighbours within a radius. Comparing against a model without it would have been unfair, so I tuned the radius and the score threshold on 100 validation images for both methods.

It helps the simple rule a great deal, from 72 mistakes to 22. It cannot catch up. Suppression needs a radius, and in a dense crowd the distance between two people is as small as the distance between two duplicates. Any radius that removes the second also removes the first. That model still missed 61% of heads in the densest quarter.

One-to-one matching learns the difference from the image. Adding suppression on top of it changed little.

## How the experiment works

I render crowds of 20 to 89 people with perspective, so that heads shrink and crowd together towards the back. Heads that are mostly hidden are removed from the labels. Each model sees 500 training images for 450 steps, with the same architecture, seeds and schedule. Only the assignment rule changes.

```
one_to_one: rows, cols = linear_sum_assignment(tau * dist - score)
nearest:    rows = where(dist.min(1) < 4 px)
```

A prediction counts as correct if it falls within half the average distance to the three nearest heads, following the normalised average precision (nAP) of the paper. Ten pixels are a small miss in the foreground and the wrong person in the back row.

## Limitations

- The images are synthetic, 128 pixels wide, with a network of seven layers. The numbers compare training rules. They are not comparable with published results on ShanghaiTech.
- Training is short. Longer training would lower all the errors and might narrow the gap.
- The threshold is tuned to minimise counting error, as a counting product would do. Another choice would trade missed heads for false ones.
- The public repository of my earlier P2PNet replication contains notes only. The code for this page is separate and complete.

## What’s next

The dense quarter is where the remaining errors are. Two explanations fit the results. The grid may be too coarse to separate two heads that fall in one cell, or the features may be too blurred to tell them apart. Doubling the grid while keeping the features fixed would separate the two.

## Acknowledgements

The method and the matching formulation belong to the authors of P2PNet. My work is the replication and the comparison above.

The experiment code for this page was written with Claude, from Anthropic, and run on my laptop in December 2026. [Script](https://rayan-elidrissi.github.io/articles/crowd/lab/crowd.py) · [Raw results](https://rayan-elidrissi.github.io/articles/crowd/lab/results/crowd.json) · [How to rerun it](https://rayan-elidrissi.github.io/articles/crowd/lab/reproduce.txt)

## References

1. Q. Song et al. [Rethinking Counting and Localization in Crowds: A Purely Point-Based Framework](https://arxiv.org/abs/2107.12746). ICCV 2021.
2. N. Carion et al. [End-to-End Object Detection with Transformers](https://arxiv.org/abs/2005.12872). ECCV 2020.

Related study · [Estimating mosquito population change](https://rayan-elidrissi.github.io/articles/population/)

## Related research

- [VIBE and hand identity tracking](https://rayan-elidrissi.github.io/articles/vibe/)
- [Estimating mosquito population change](https://rayan-elidrissi.github.io/articles/population/)
