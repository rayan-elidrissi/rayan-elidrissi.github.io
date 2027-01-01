# What changed between two mosquito surveys?

[Original article](https://rayan-elidrissi.github.io/articles/population/)

Rayan El Idrissi · Mathematical modelling · Field observations · December 2026

Research post · Public data

[Code](https://rayan-elidrissi.github.io/articles/population/lab/population.py) · [Results](https://rayan-elidrissi.github.io/articles/population/lab/results/population.json) · [Chicago data](https://data.cityofchicago.org/d/jqe8-8r6s)

In week 30 of 2024, the City of Chicago’s mosquito survey recorded 987 mosquitoes. A week later it recorded 2,728. The count rose by a factor of 2.8. Once I account for the number of samples and the noise of trapping, my estimate for the change in density is 1.6, with a 90% interval from 1.03 to 2.41. The mosquitoes probably increased. The data give only a one in five chance that they doubled.

Fig. 01. Left, observed mosquitoes per record and the density inferred by the model. Right, the false decline that appears in a constant population when missed visits are stored as zeros.

## Results

| Week 31 against week 30 | Ratio |
| --- | --- |
| Raw count | 2.76 |
| Count per sample record | 2.33 |
| Model estimate of density, median | 1.60 |
| Model estimate, 90% interval | 1.03 to 2.41 |
| Probability that density rose | 96% |
| Probability that it at least doubled | 20% |

## Start with the denominator

Week 31 had 102 sample records and week 30 had 86. More sampling finds more mosquitoes. Dividing by the number of records brings the ratio from 2.76 to 2.33. Select a week in the figure to see both quantities.

A record is a sample entry. One visit to a trap can produce several, so records measure effort only approximately.

## Then ask how noisy a week is

I modelled the count in week t as a negative binomial around the effort eₜ times a hidden density. The logarithm of that density follows a random walk.

yₜ ~ NegBin(eₜ exp(zₜ), k)    zₜ = zₜ₋₁ + σ εₜ

The parameter k controls how much weekly counts scatter around their mean, beyond what chance alone would give a Poisson count. The parameter σ controls how fast the density can move. Both are estimated from the 18 weeks of data. The posterior median of k is 21, with a 90% interval from 7 to 73. That corresponds to a weekly scatter of roughly 20% that has nothing to do with the population.

This explains the drop from 2.33 to 1.60. Week 30 sits below its neighbours and week 31 sits above them. The model attributes part of each deviation to a noisy week. If you believed the noise was smaller, you would believe the jump was larger. The data cannot settle that on their own, and the wide interval says so.

## Checking the model

I hid each interior week in turn and predicted it from the others. All 16 observations fell inside their 90% intervals. With good calibration I would expect about 14. The intervals are therefore on the wide side, which is the safer error. Four independent chains agreed, with the largest R-hat [1] at 1.003.

## An empty trap and a missed visit

A much larger error can enter before any model runs. A trap that was checked and found empty is a zero. A trap that nobody checked is not. A spreadsheet can store both as 0.

I simulated two surveys of a population that does not change and removed some visits from the second. When 30% of visits were missed and stored as zeros, the population appeared to fall by 29%. At 50% it appeared to halve. Dropping the missed visits from the average kept the error near 2%. No later analysis can recover from this mistake, because the evidence that a visit was missed is gone.

## Where this comes from

I met this problem while modelling how climate and habitat affect populations observed only occasionally. Differential equations described the aggregate and agent-based simulations described the variation between sites. Both have to be connected to field counts through a model of how the counting was done. The Chicago data are a public stand-in that lets me show that step.

## Limitations

- The city’s records are summed over sites. The set of sites visited can change from week to week, and the model does not know that. Comparing only the sites sampled in both weeks would be the first improvement.
- The model uses no weather. Rain or heat could explain part of the rise, or change how many mosquitoes enter a trap without changing how many exist.
- Density here means mosquitoes per record. It is an index and gives no population size.

## What’s next

A version with one density per site and shared weekly noise would separate a citywide change from a few productive traps. It needs the site-level table, which the city publishes.

## Acknowledgements

Data from the City of Chicago Data Portal.

The experiment code for this page was written with Claude, from Anthropic, and run on my laptop in December 2026. [Script](https://rayan-elidrissi.github.io/articles/population/lab/population.py) · [Raw results](https://rayan-elidrissi.github.io/articles/population/lab/results/population.json) · [How to rerun it](https://rayan-elidrissi.github.io/articles/population/lab/reproduce.txt)

## References

1. A. Vehtari et al. [Rank-normalization, Folding, and Localization: An Improved R-hat](https://arxiv.org/abs/1903.08008). Bayesian Analysis, 2021.
2. City of Chicago. [West Nile Virus Mosquito Test Results](https://data.cityofchicago.org/d/jqe8-8r6s).

Related study · [Crowd localization with P2PNet](https://rayan-elidrissi.github.io/articles/crowd/)

## Related research

- [Crowd localization with P2PNet](https://rayan-elidrissi.github.io/articles/crowd/)
