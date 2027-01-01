# How do you annotate a goldsmith’s touch?

[Original article](https://rayan-elidrissi.github.io/articles/craft/)

Rayan El Idrissi · Mines Paris – PSL · 2025 · Signal study, December 2026

Engineering post · Tool and simulation

[Workbench photograph](https://rayan-elidrissi.github.io/articles/craft/assets/goldsmith.png) · [Code](https://rayan-elidrissi.github.io/articles/craft/lab/craft.py) · [Results](https://rayan-elidrissi.github.io/articles/craft/lab/results/craft.json)

A pair of pliers changes direction against a ring. That instant is what a student needs to replay. At Mines Paris – PSL I built video annotation tools that use vision-language models to help craft instructors mark such moments. Locating the turn depends first on what you measure the motion against. When both hands drift by only 2 mm, tracking the pliers in the image isolates the turn in 18% of simulated clips. Tracking them relative to the other hand does so in 99%.

Fig. 01. Share of 600 simulated clips in which a detector returns the true reversal and no other. Tabs change the shared motion of the hands, the noise of the tracker and the travel needed to call a turn.

## Results

| Clips with the reversal and nothing else | Tool in the image | Tool relative to the other hand |
| --- | --- | --- |
| Hands perfectly still | 99% | 99% |
| 2 mm of shared motion | 18% | 99% |
| 8 mm of shared motion | 0.2% | 99% |
| 8 mm, tracker noise doubled to 0.6 mm | 0% | 54% |
| 8 mm, tracker noise at 1 mm | 0% | 3% |

The change of reference is worth more than any tuning I tried. The last two rows give the condition attached to it. Two tracks are subtracted, so the noise of both ends up in the result, and it has to stay well below a millimetre.

## A moment worth a caption

“The goldsmith shapes the ring” helps a student find an operation in a long video. “The pliers turn back while the supporting hand stays still” gives the student a reason to replay one second of it. A vision-language model can propose the first kind of caption from a few frames. The second kind needs a time, and a sampled set of frames often misses the turn itself.

In the photograph, follow the tool from its handle to the ring, then look at the supporting hand.

## The bench moves too

The two hands work as a pair. They lift, settle and drift together while the tool makes a stroke of about a centimetre between them. In the image, the stroke is added to the drift. If w is the position of the supporting hand and s the stroke, a camera sees

x_tool = s + w, so s = x_tool − x_hand

The subtraction removes the shared part exactly in my simulation, because I built the drift to be shared. On a real bench the hands also rotate and the ring slips. The 99% is therefore an upper limit for the method. The collapse of the image-based version needs no such caveat. Two millimetres of drift are enough to cause it.

## From a track to a timestamp

The detector smooths the relative track with a short Savitzky–Golay filter [1]. It reports a turn once the tool has travelled back by a minimum distance.

```
x = smooth(tool - hand)
turn when x falls h millimetres below its last peak,
     or rises h millimetres above its last valley
```

The distance h separates a reversal from a tremor. At 0.5 mm the detector reported more than four false turns per clip. Between 1.5 and 4 mm the result was flat at 99%. A setting that works over such a range is one an instructor never has to touch. In the image frame no setting worked, and the best reached 11%.

The median distance between the detected and true instant was 58 ms, about three and a half frames at 60 frames per second. A tenth of clips were off by more than 108 ms. The tool pauses at the turn, and any instant inside the pause is a fair answer. The interface should therefore propose a short interval and let the instructor move its edges.

## What only the instructor can supply

The track says when the pliers turned. It cannot say why. The goldsmith may have felt the metal resist, seen the shape close or needed a better grip. That explanation should be stored separately from the timestamp, so that correcting one never erases the other.

## Limitations

- The clips are simulated. I have no annotated workshop recordings that I can publish, and no measured agreement between instructors.
- Each clip contains one stroke along one direction. Filing and polishing reverse many times a second.
- Submillimetre noise is demanding for hand tracking from a webcam. A close-up camera or markers on the tool may be needed.

## What’s next

I would have two instructors mark the same ten minutes of video without seeing each other’s work. The distance between their marks sets the target for the detector. There is no point in locating a turn to 58 ms if two experts place it 300 ms apart.

## Reproducing it

The experiment code for this page was written with Claude, from Anthropic, and run on my laptop in December 2026. [Script](https://rayan-elidrissi.github.io/articles/craft/lab/craft.py) · [Raw results](https://rayan-elidrissi.github.io/articles/craft/lab/results/craft.json) · [How to rerun it](https://rayan-elidrissi.github.io/articles/craft/lab/reproduce.txt)

## References

1. A. Savitzky and M. Golay. [Smoothing and Differentiation of Data by Simplified Least Squares Procedures](https://doi.org/10.1021/ac60214a047). Analytical Chemistry, 1964.

Related study · [3D hand reconstruction and inference latency](https://rayan-elidrissi.github.io/articles/hand/)

## Related research

- [VIBE and hand identity tracking](https://rayan-elidrissi.github.io/articles/vibe/)
- [3D hand reconstruction and inference latency](https://rayan-elidrissi.github.io/articles/hand/)
