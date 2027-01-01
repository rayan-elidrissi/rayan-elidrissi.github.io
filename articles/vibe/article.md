# When two hands cross, which one is which?

[Original article](https://rayan-elidrissi.github.io/articles/vibe/)

Rayan El Idrissi and Alina Glushkova · Mines Paris – PSL · IHM 2025 · Tracking experiment added December 2026

Research post · Demo and simulation

[Project site](https://rayan-elidrissi.github.io/vibe/) · [Demo video](https://rayan-elidrissi.github.io/vibe/resources/demo_video.mp4) · [VIBE code](https://github.com/rayan-elidrissi/VIBE) · [Experiment code](https://rayan-elidrissi.github.io/articles/vibe/lab/vibe.py)

Cross your hands in front of a webcam, then separate them. A tracker can draw a perfect box around each hand and still swap left and right. Alina Glushkova and I built VIBE to compare what vision models see in the same clip. This post isolates the failure that its accuracy scores hide. With identical detections, a tracker that predicts motion kept both identities in 96% of crossings and only 49% of the clips where the hands touched and went back.

Fig. 01. Share of clips in which both hands keep their identity. All four trackers receive exactly the same boxes. Simulated clips, 400 per point. The third tab weakens the appearance cue.

## Results

| Half-second overlap | Hands cross | Hands touch, go back | p50 / p99 latency |
| --- | --- | --- | --- |
| Nearest box | 80% | 100% | 70 / 144 µs |
| Optimal assignment | 73% | 100% | 67 / 136 µs |
| Constant velocity | 96% | 49% | 141 / 297 µs |
| Velocity and appearance | 100% | 100% | 150 / 308 µs |

The latency is for the association step alone, in Python, on a laptop CPU. It is small next to the tens of milliseconds a hand detector takes. The choice of tracker is almost free in time and decisive for identity.

## Why identity matters here

Suppose a video shows someone assembling a part, with a tool in the right hand. If the identities swap during a crossing, the record says that the tool changed hands. A model trained on that record learns a step that nobody performed. Box accuracy is computed frame by frame, so it cannot see the mistake.

## What VIBE does

Fig. 02. The VIBE interface. Several models run on the same webcam stream or uploaded clip, next to their resource use.

VIBE runs hand detection, pose, segmentation and captioning models side by side. It accepts a live stream or a recording. I prefer recordings for comparison. Two live attempts at the same gesture never have the same occlusion, so a difference between models could be a difference between takes.

The dashboard reports accuracy, F1, latency and memory for each model. In the screenshot below RTMPose Hand and DexYCB Plus Plus show the same F1 of 86%, with displayed latencies of 35–40 ms and 70–90 ms.

## Isolating the association step

A swap has two possible sources. The detector can lose a hand, or the tracker can link the right boxes in the wrong order. To study the second, I fixed the first. I simulated two hands that meet, overlap and separate. While they overlap, the one behind is hidden. Box centres are jittered by 6% of a hand width and 2% are dropped at random. Every tracker then gets the same list of boxes.

Each tracker assigns boxes to tracks by minimising a cost. For track i and box j,

cᵢⱼ = ‖x̂ᵢ − zⱼ‖ + λ ‖aᵢ − eⱼ‖

The first term compares the box with the position predicted for the track. For the two simplest trackers the prediction is the last position seen. For the others it comes from a constant-velocity Kalman filter, as in SORT [1]. The second term compares appearance, as in DeepSORT [2]. It is switched off for the first three trackers.

## Each tracker encodes a guess about people

When both hands reappear, position alone is ambiguous. The nearest-box rule assumes that a hand comes out where it went in. That is true when the hands touch and part. The velocity rule assumes that a hand continues through. That is true when they cross. Neither rule is better in general. A benchmark containing only crossings would have ranked the velocity rule first and said nothing about where it fails.

Optimal assignment minimises the total cost over both hands, so it should beat the greedy nearest box. It did worse on crossings, 73% against 80%. Minimising a cost more thoroughly does not help when the cost describes the wrong motion.

## How good must appearance be?

Appearance settles the ambiguity, and it does not need to be reliable on any one frame. A cue that picks the right hand 84% of the time in a single frame gave 97% correct clips. At 76% it gave 91%. At 68% it gave 75%. The two hands are visible together for many frames before the overlap, so the track accumulates an average. A glove, a sleeve or the tool itself could supply enough signal.

## Limitations

- The clips are simulated, with smooth paths and one overlap each. The percentages rank the trackers under controlled conditions. They do not predict performance on VIBE recordings.
- Appearance is a two-dimensional synthetic feature. Two bare hands of the same person look much more alike than most tracked objects.
- The dashboard values are readings from our interface. They are not an independent benchmark of those models.

## What’s next

The experiment suggests a small test set for real footage. Record crossings and touches in equal numbers, label the identity of each hand before and after, and report the two rates separately. A metric such as HOTA [3] separates detection from association on longer clips. I would add both to VIBE next to F1.

## Acknowledgements

VIBE is joint work with Alina Glushkova at Mines Paris – PSL and was demonstrated at IHM 2025.

The experiment code for this page was written with Claude, from Anthropic, and run on my laptop in December 2026. [Script](https://rayan-elidrissi.github.io/articles/vibe/lab/vibe.py) · [Raw results](https://rayan-elidrissi.github.io/articles/vibe/lab/results/vibe.json) · [How to rerun it](https://rayan-elidrissi.github.io/articles/vibe/lab/reproduce.txt)

## References

1. A. Bewley et al. [Simple Online and Realtime Tracking](https://arxiv.org/abs/1602.00763). ICIP 2016.
2. N. Wojke, A. Bewley and D. Paulus. [Simple Online and Realtime Tracking with a Deep Association Metric](https://arxiv.org/abs/1703.07402). ICIP 2017.
3. J. Luiten et al. [HOTA: A Higher Order Metric for Evaluating Multi-Object Tracking](https://arxiv.org/abs/2009.07736). IJCV 2021.
4. F. Zhang et al. [MediaPipe Hands: On-device Real-time Hand Tracking](https://arxiv.org/abs/2006.10214). 2020.
5. T. Jiang et al. [RTMPose: Real-Time Multi-Person Pose Estimation based on MMPose](https://arxiv.org/abs/2303.07399). 2023.

Related study · [Vision for craft annotation](https://rayan-elidrissi.github.io/articles/craft/)

## Related research

- [3D hand reconstruction and inference latency](https://rayan-elidrissi.github.io/articles/hand/)
- [Vision for craft annotation](https://rayan-elidrissi.github.io/articles/craft/)
