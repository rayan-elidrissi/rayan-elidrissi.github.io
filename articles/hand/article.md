# How far does a hand move while a model runs?

[Original article](https://rayan-elidrissi.github.io/articles/hand/)

Rayan El Idrissi · On-device inference · 3D hand reconstruction · December 2026

Research post · Measured on a laptop CPU, with a simulated camera pipeline

[Code](https://rayan-elidrissi.github.io/articles/hand/lab/hand.py) · [Results](https://rayan-elidrissi.github.io/articles/hand/lab/results/hand.json)

A camera delivers a frame every 8.3 milliseconds. A hand model needs 9. That gap of 0.7 ms looks harmless. If the system processes every frame, the pose on screen is more than 400 ms old after five seconds, and 3.5 cm from the real hand. If it skips to the newest frame, the pose is 17 ms old and 5 mm away. I had designed a benchmark for 3D hand reconstruction on Snapdragon hardware. This laptop version shows why accuracy, latency and scheduling must be measured together.

Fig. 01. Error and age of the displayed pose as inference slows down, for a camera at 120 frames per second. The service times have the shape measured on my laptop, scaled to each mean. Ten seconds of simulated motion.

## Results

| Build, 4 CPU threads | p50 | p95 | p99 | Joint error |
| --- | --- | --- | --- | --- |
| FP32 | 2.40 ms | 2.97 ms | 3.91 ms | 4.01 mm |
| FP32, operators fused | 2.19 ms | 2.66 ms | 3.43 ms | 4.01 mm |
| FP32, fused, channels last | 2.07 ms | 2.49 ms | 2.93 ms | 4.01 mm |
| INT8, fused | 1.14 ms | 1.53 ms | 2.23 ms | 4.07 mm |

Eight-bit integers halved the median latency and added 0.06 mm of error. Errors assume a palm 9 cm long. The builds were timed in alternation, 600 frames each, so that all of them saw the same state of the machine.

## Two clocks for the same prediction

Every prediction describes the past. The usual accuracy compares it with the hand at the moment of capture. A user compares it with the hand at the moment of display. If t_c is the capture time and t_d the display time, the second error is bounded by

‖x̂(t_c) − x(t_d)‖ ≤ ‖x̂(t_c) − x(t_c)‖ + ‖x(t_d) − x(t_c)‖

The first term belongs to the model. The second is how far the hand moved while the system worked. At 50 cm/s and 35 ms it is 17.5 mm, whatever the network does. Try other values.

## The model under test

I trained a small convolutional network to predict 21 joints in three dimensions from a 64 by 64 image. The images are drawings of a parametric hand with random position, rotation, scale and finger curl. The network has six convolution layers and a linear head. It is much simpler than a production hand model. Its role is to give a real latency distribution and a real accuracy cost for each optimisation.

The average error of 4 mm hides a difference. Palm joints were off by 1.5 mm and fingertips by 7.8 mm. Quantisation raised the palm error by 6% and left the fingertips almost unchanged. A pinch is made with fingertips, so a benchmark for interaction should report them on their own line.

## A queue that never recovers

I then fed a moving hand through the pipeline. A camera produces 120 frames per second, a worker processes them one at a time and a 60 Hz display shows the latest result. Each frame takes a time drawn from the measured distribution, scaled to represent a slower device.

| Mean inference 9 ms, camera interval 8.3 ms | Median age | Error on screen | Frames processed |
| --- | --- | --- | --- |
| Queue every frame | 417 ms | 34.6 mm | 100% |
| Newest frame only | 17 ms | 5.1 mm | 92% |

The queue gains 0.7 ms of delay per frame and never gives it back. After ten seconds the display is most of a second behind. The policy that throws away 8% of the frames is the accurate one. At 5 ms per frame the two policies are indistinguishable, which is how this bug passes a test on a fast development machine and appears on the target device.

```
frame = camera.queue.get()           # processes everything, falls behind
frame = camera.latest(drop_old=True) # always works on the present
```

## Predicting the present

If the delay is known, the system can extrapolate. I estimated joint velocity from two recent predictions and advanced the pose by its age. At 20 ms per frame this cut the error on screen from 6.9 to 5.7 mm. At 2 ms it made things slightly worse, 4.6 against 4.4 mm. Velocity estimated from noisy joints is noisier still, and there was little delay to repair. The break-even point here was between 9 and 12 ms. Adaptive filters such as the 1€ filter [1] address the same trade between jitter and lag.

## What this says about Snapdragon

I do not report Snapdragon numbers here. An accelerator on a phone has different operators, memory costs and thermal limits, and a laptop CPU predicts none of them. The structure of the benchmark transfers. It changes one optimisation at a time, times the builds in alternation, attaches the capture time to every prediction and evaluates the pose at display time. Energy per frame has to be added on the device.

## Limitations

- The images are synthetic line drawings with noise. The joint errors say nothing about real photographs.
- The 9 to 20 ms cases rescale laptop timings. A device that heats up has a distribution that changes shape over time.
- The age of the queued frames depends on the length of the test. Ten seconds is short for a real session.
- Display and camera run on aligned clocks, which removes some jitter that real hardware has.

## What’s next

The next split is between a wrist crossing the image and fingers closing on a small object. The first is dominated by delay and the second by fingertip accuracy. The right point on the latency and accuracy curve is probably different for each.

## Reproducing it

The experiment code for this page was written with Claude, from Anthropic, and run on my laptop in December 2026. [Script](https://rayan-elidrissi.github.io/articles/hand/lab/hand.py) · [Raw results](https://rayan-elidrissi.github.io/articles/hand/lab/results/hand.json) · [How to rerun it](https://rayan-elidrissi.github.io/articles/hand/lab/reproduce.txt)

## References

1. G. Casiez, N. Roussel and D. Vogel. [1€ Filter: A Simple Speed-based Low-pass Filter for Noisy Input in Interactive Systems](https://doi.org/10.1145/2207676.2208639). CHI 2012.
2. B. Jacob et al. [Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference](https://arxiv.org/abs/1712.05877). CVPR 2018.
3. F. Zhang et al. [MediaPipe Hands: On-device Real-time Hand Tracking](https://arxiv.org/abs/2006.10214). 2020.

Related study · [VIBE and hand identity tracking](https://rayan-elidrissi.github.io/articles/vibe/)

## Related research

- [VIBE and hand identity tracking](https://rayan-elidrissi.github.io/articles/vibe/)
- [GPU memory placement for neural networks](https://rayan-elidrissi.github.io/articles/memory/)
