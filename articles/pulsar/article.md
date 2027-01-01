# Can a robot reuse a skill after an arm swap?

[Original article](https://rayan-elidrissi.github.io/articles/pulsar/)

Rayan El Idrissi · Pulsar Robotics · Former co-founder and Chief Science Officer · 2026

Research post · Simulation

[Code](https://rayan-elidrissi.github.io/articles/pulsar/lab/pulsar.py) · [Results](https://rayan-elidrissi.github.io/articles/pulsar/lab/results/pulsar.json) · [S1](https://www.pulsar-robotics.com/s1/)

At Pulsar Robotics we built S1 around a modular core so that an operator could change its limbs and tools. That raises a question for anyone training policies on it. If the forearm gets 10% longer, how many new demonstrations does a pick-and-place skill need? In simulation the answer was zero, provided the controller knew the new length to within about 8 mm. With the old length in the model, the same policy missed every single part.

Fig. 01. Success of one pretrained policy when the controller’s forearm length is wrong, then the same task learned with 0 to 50 demonstrations on the new arm. Mean and 95% interval over five training seeds, 100 unseen starting positions each. Move the slider or click the chart.

## Results

| What we do after the swap | New demos | Success, 90% forearm | Success, 110% forearm |
| --- | --- | --- | --- |
| Reuse the policy, old length in the arm model | 0 | 0% | 0% |
| Reuse the policy, correct length in the arm model | 0 | 99.6% | 100% |
| Train a new policy from scratch | 5 | 59 ± 34% | 70 ± 21% |
| Train a new policy from scratch | 20 | 99.0% | 97.4% |

Fine-tuning on five demonstrations gave 95 to 99%. It did no better than changing one number in the kinematic model.

## Why this matters on a modular robot

Demonstrations are the expensive part of imitation learning. Someone has to stand at the robot and teleoperate it. On a robot with interchangeable limbs, a policy that must be retaught after each swap would cancel much of the benefit of swapping. I wanted to know how much of the skill lives in the policy and how much lives in the few numbers that describe the arm.

## The simulated arm

The arm has three joints and a gripper that points down. Both links are 30 cm long before the swap. This is a generic arm. It uses no S1 dimensions and no Pulsar data. The policy is a small neural network with two hidden layers of 128 units. It sees the joint angles, the wrist position computed by the arm model, the part position and the state of the gripper. It outputs a motion and an open or close command.

I pretrained it on 200 scripted demonstrations. Noise was added to the demonstrator’s motion so that the data contained recoveries as well as perfect trajectories [1]. A grasp counts only if the gripper closes within 12 mm of the part, horizontally and vertically. A trial succeeds when the part is released inside the tray.

## What I got wrong about action spaces

The protocol I wrote before running anything singled out the action representation. A policy that outputs joint motions seems tied to one arm. A policy that outputs wrist motions seems portable, because inverse kinematics absorbs the geometry. I trained both.

| Zero-shot, correct arm model | 90% forearm | 110% forearm |
| --- | --- | --- |
| Joint motions | 98.8% | 100% |
| Wrist motions | 99.6% | 100% |

There was no useful difference. Both policies act in a closed loop. At every step they see the vector from the wrist to the part, and a joint command that is slightly too large is corrected on the next step. What broke both of them was a wrong value for the wrist position itself. The policy steered a wrist that existed only in the model, declared it aligned, and closed on air. Every one of those failures was logged as a grasp failure.

## A cliff at the gripper tolerance

The size of the miss follows from the geometry. If the true forearm is L and the model believes L̂, the two wrists differ by a vector along the forearm.

‖x(q, L) − x(q, L̂)‖ = |L − L̂|

The gripper accepts 12 mm of horizontal error and 12 mm of vertical error. A miss of up to 12 mm can always fit. A miss longer than 12√2 ≈ 17 mm never can. Between the two, the result depends on the slope of the forearm at the moment of the grasp. The measured curve has that shape. Success was 99.6% at 8 mm, 92% at 10 mm, 76% at 12 mm, 24% at 15 mm and 0.1% at 20 mm. The drop starts below 12 mm because the policy also contributes a few millimetres of its own.

## Fixing it with a few touches

If one length is wrong, it can be estimated. I had the arm touch points whose positions were known, with a measurement error on each axis, and solved for the forearm length by least squares. With d the direction of the forearm at each touch and e the elbow position, the estimate is

L̂ = Σᵢ (xᵢ − eᵢ) · dᵢ / k

| Measurement noise per axis | Touches | Mean length error | Mean success | Worst of 60 runs |
| --- | --- | --- | --- | --- |
| 3 mm | 1 | 2.5 mm | 100% | 99% |
| 5 mm | 1 | 4.1 mm | 97.9% | 32% |
| 5 mm | 3 | 2.1 mm | 100% | 100% |

The last column is the one I would show an operator. One touch looks fine on average and still leaves an occasional swap that fails two times out of three. Three touches removed that tail here.

## When the elbow bends

A real arm bends under its own weight. If the bend sits after the motor encoder, the controller cannot see it. I expected this to break the result, since the bend changes with the pose and one length cannot describe it. I gave the elbow a finite stiffness and ran the same policy again on the longer forearm. The bend is quoted as the drop at the tool when a 30 cm forearm is horizontal.

| Success, 110% forearm, no new demos | 10 mm bend | 20 mm | 30 mm | 40 mm |
| --- | --- | --- | --- | --- |
| 12 mm gripper, exact length | 100% | 99.8% | 66% | 51% |
| 12 mm gripper, length and bend fitted | 100% | 100% | 100% | 100% |
| 6 mm gripper, exact length | 94% | 42% | 23% | 14% |
| 6 mm gripper, length and bend fitted | 99.9% | 99.9% | 100% | 99.7% |

Fig. 03. The same policy on an arm that bends, with a wide and a narrow gripper. Mean and 95% interval over five training seeds, with ten calibrations each when touches are used.

The first surprise is how much bend the policy tolerates. A 20 mm bend moved the tool by about 7 mm at the moment of the grasp, because the forearm is then steep and gravity has little leverage on it. The wide gripper absorbs that. The narrow one does not.

Measuring the length better is no help. Ten touches with a 1 mm probe gave the right length to the millimetre and the same failures. Fitting one more number from the same ten touches, the stiffness of the elbow, brought success back to at least 99.7% in every case above. The model then predicts the bend at each pose.

```
bend  = torque(q, length) / stiffness      # gravity on the forearm and tool
wrist = forward_kinematics(q, length, bend)
fit length and stiffness on the ten touches
```

On the shorter forearm, the narrow gripper stayed at 89% even with both numbers fitted. There the policy itself misses by 4 mm. That is the point where calibration has done its work and new demonstrations are worth collecting.

## Where the robot comes in

Fig. 04. S1 arm assemblies, from the product render on the Pulsar Robotics website. The experiment on this page does not use this geometry.

S1 is the reason I asked the question. I have no S1 transfer trials that I can publish, and the numbers above say nothing about its accuracy. What carries over is the order of operations. After a swap, calibrate first, run the old policy second and collect demonstrations only for what still fails.

## Limitations

- The arm is in balance at every step. There is no vibration, contact force or friction, and only the elbow bends. A gripper that pushes the part, or play in a joint that depends on direction, would not be captured by two numbers.
- The policy is given the exact position of the part. A camera mounted on the arm would also move after a swap, and its calibration would enter the same error budget.
- Only one parameter changes. A different gripper changes the contacts, which no kinematic model can correct.
- Training from scratch succeeds with 20 to 50 demonstrations because the task is easy. The advantage of reuse should be read at five demonstrations and below.

## What’s next

The next version belongs on hardware, with two forearms and one part. I would log the commanded wrist position, the wrist position measured from outside and the outcome of each grasp. I would fit the length first and add the stiffness only if the error grows with reach. If grasps still fail after that, the remaining gap is dynamics or perception, and new demonstrations start to earn their cost.

## Acknowledgements

S1 is the work of the whole Pulsar Robotics team, [listed here](https://www.pulsar-robotics.com/about-us/).

The experiments on this page were designed, coded and run with Claude, from Anthropic, on my laptop in December 2026, and the text was drafted with it. [Script](https://rayan-elidrissi.github.io/articles/pulsar/lab/pulsar.py) · [Bending elbow](https://rayan-elidrissi.github.io/articles/pulsar/lab/pulsar_bend.py) · [Results](https://rayan-elidrissi.github.io/articles/pulsar/lab/results/pulsar.json) · [Bend results](https://rayan-elidrissi.github.io/articles/pulsar/lab/results/pulsar_bend.json) · [How to rerun it](https://rayan-elidrissi.github.io/articles/pulsar/lab/reproduce.txt)

## References

1. M. Laskey et al. [DART: Noise Injection for Robust Imitation Learning](https://arxiv.org/abs/1703.09327). CoRL 2017.
2. Open X-Embodiment Collaboration. [Open X-Embodiment: Robotic Learning Datasets and RT-X Models](https://arxiv.org/abs/2310.08864). 2023.
3. L. Y. Chen et al. [Mirage: Cross-Embodiment Zero-Shot Policy Transfer with Cross-Painting](https://arxiv.org/abs/2402.19249). RSS 2024.
4. K. Lynch and F. Park. [Modern Robotics: Mechanics, Planning, and Control](http://modernrobotics.org). Cambridge University Press, 2017.

Related study · [VIBE and hand identity tracking](https://rayan-elidrissi.github.io/articles/vibe/)

## Related research

- [3D hand reconstruction and inference latency](https://rayan-elidrissi.github.io/articles/hand/)
- [VIBE and hand identity tracking](https://rayan-elidrissi.github.io/articles/vibe/)
