# Ideas for motion, from Booca All Sports

As of 2026-12-30. Nothing here is decided or built: each is talked through on its own, the small ones first. What is
decided moves to `design.md`, what is done to `status.md`, and its entry here goes.

They come from a look at [Booca All Sports](https://github.com/marcohildebrandmh-ops/booca-all-sports) (commit
`d2db7d8`): 1,928 motions in 414 sports on one figure, as 2,145 clips, with the checks and the way of working that made
them. formfolk grows any person and has no clips, so it is the other half of the same thing.

| | Idea | Size | Needs their data |
| --- | --- | --- | --- |
| 1 | [Wrists and forearms have limits](#1-wrists-and-forearms-have-limits) | small | no |
| 2 | [Shoulders follow the arms](#2-shoulders-follow-the-arms) | small | no |
| 3 | [Knees and elbows that lock or snap](#3-knees-and-elbows-that-lock-or-snap) | small | no |
| 4 | [What got worse](#4-what-got-worse) | small | no |
| 5 | [Gaits against measured angles](#5-gaits-against-measured-angles) | small | no, published numbers |
| 6 | [An examiner who knows nothing](#6-an-examiner-who-knows-nothing) | small, no code | no |
| 7 | [Clips](#7-clips) | large | yes, or another source |
| 8 | [Checks that clips need](#8-checks-that-clips-need) | medium, after 7 | no |
| 9 | [Fingers around any shape](#9-fingers-around-any-shape) | medium | no |
| 10 | [Two people who touch](#10-two-people-who-touch) | large | no |

## Low-hanging fruit

### 1. Wrists and forearms have limits

`checkMotion` finds feet, jumps, reaches, hands in the body and clashes. It says nothing of a hand that is bent or turned
as no hand can be, and a gesture written as data gets there easily: `reach` takes any `fingers` and `palm`, and
`placeHand` turns the hand to them whatever the forearm does.

Their limits: 70° up or down (about 90° where the palm carries weight), 30° sideways with short peaks to 40°, and a
forearm turned more than 180° is wrung the wrong way round. By their account every number they had was green while
forearms were wound up by 270°, until somebody looked.

Measured on our own gestures (usual person, the hand's turn under the forearm against the A-pose):

| Gesture | Bent | Turned |
| --- | --- | --- |
| `wave` | 13° | 0° |
| `clap` | 43° | 48° |
| `stop` | 69° | 90° |

So `stop` is at the edge already. **To do:** a finding `wrist` in `src/act/check.ts` (a `Stance` has the turns it needs),
with a message that says what helps: move the elbow (`elbow` in a `HandPlace`), not the hand alone. **To settle:** the
limit for turning, as our zero is the A-pose and theirs a T-pose with the palm forward; and whether `placeHand` should
move the elbow by itself when the hand would be turned too far (they do that, `ellbogen_mit` in `tools/greifer.py`).

### 2. Shoulders follow the arms

In people the collar bone rises and goes back as the arm goes up. Ours turns by manner, breath and feeling only
(`src/act/body.ts`), and in the gesture `shrug`; an arm that is raised turns in a shoulder that stays.

Their curve (`schulterweg` in `tools/rig.py`), for an arm raised by `e` degrees from hanging, `x = e / 120`:

- collar bone up: 5.9° + 11.1° · x, x at most 1.3
- collar bone back: 19.2° + 19.8° · x, x at most 1

They name Ludewig et al. 2009 (J Bone Joint Surg Am 91:378, pins in the bones of 12 people) as the source. We have not read
it; that comes first. **To do:** a turn of `left_shoulder` and `right_shoulder` by where the upper arm points, relative
to the A-pose, for swings, gestures and reaches alike. **To settle:** the shoulder moves the start of the arm, so a reach
has to be solved again after it. **To look at:** arms up from front and back, before and after, with a shirt and with a
jacket.

### 3. Knees and elbows that lock or snap

Two more findings for gestures and poses written as data. Theirs: a knee that changes by more than 14° in a sixtieth of
a second, an elbow by more than 20°; either one straighter than 5° for more than three frames. `jump` sees where a hand
or foot is, not that a joint flips on the way. Our straightest elbow in all built-in gestures is 12° from straight, the
straightest knee in the gaits 11°, so our own motion would pass.

### 4. What got worse

Their editing tools answer each change with what is new or worse than before, and what is gone, not with the whole list
(`compare` in `studio/checks.py`: the same kind and part within 0.12 s is the same finding). An agent that works on a
gesture in rounds would see at once whether its last change helped. **To do:** a pure function over two
`MotionReport`s. **To settle:** whether anybody needs it before there are longer motions to edit.

### 5. Gaits against measured angles

For 65 motions they list joint angles with the range that studies measured (`app/a/winkel.json`). For a sprint
they give 24 to 56° for the knee at its most bent (the inner angle, 180° is straight). Ours, measured the same way:

| Gait | Most bent | Straightest |
| --- | --- | --- |
| `walk` | 113° | 169° |
| `jog` | 79° | 166° |
| `run` | 66° | 163° |
| `sprint` | 52° | 161° |

So our sprint lies in that range, at its straight end. That also speaks to the open question in `status.md` whether the runner's leg
folds too much: at a sprint it does not. **To do:** a small table of ranges with their sources (the papers, read by us),
and a test per gait. The ranges are facts from papers; their table is not copied.

### 6. An examiner who knows nothing

A way of working, no code. Their loop is build, numbers, pictures, examiner, repair only what is listed, again. The examiner
is an agent that gets the name of the motion and nothing else: not what was changed, not what the builder thinks. It
answers with a verdict, the second and the size of each fault. What they learned and we can use as it is:

- numbers pass and the picture fails, and the other way round: both, always;
- look at the first and the last frame, from two sides, and at a second body;
- a finding of the examiner is a claim: check a surprising one before anything is changed;
- undo and do it better, no repair on a repair.

**To do:** a paragraph in `AGENTS.md`, or a skill, for reviews of motion.

## Larger

### 7. Clips

"Clips are for another day" was decided on 2026-12-29 (`status.md`, "Open questions"), so this reopens it.

**Tried on 2026-12-30:** their clips play on our figures. `evidence/clip-retarget.ts` reads a clip and answers a `Pose`:
their turns are kept in the world, each bone's rest direction is lined up with ours, the way of the hips is scaled by the length of the
legs, half of the hand's turn goes into the forearm. About 0.5 ms a pose. Nine clips were looked at as
stills, none in motion:

![A shot at goal, a squat, a jab and a leap on a formfolk figure](pictures/clips-trial.png)

*Motions: Booca All Sports, booca.org, CC BY 4.0, fitted to formfolk's figure.*

| Clip | A standing toe slides in the source | on a usual person | at 1.55 m | at 1.95 m |
| --- | --- | --- | --- | --- |
| squat | 0.1 cm | 2.1 cm | 2.3 cm | 1.9 cm |
| shot at goal | 1.3 cm | 1.6 cm | 1.5 cm | 1.7 cm |
| grand jeté | 0.2 cm | 2.2 cm | 2.2 cm | 2.3 cm |
| tennis serve | 2.0 cm | 2.5 cm | 2.8 cm | 2.4 cm |
| salsa | 4.2 cm | 3.8 cm | 3.5 cm | 4.2 cm |
| jab, cross, hook | 4.5 cm | 4.7 cm | 4.6 cm | 5.2 cm |
| baseball catcher | 1.9 cm | 5.8 cm | 6.3 cm | 5.2 cm |

**Not there yet:** feet held by IK where the source has them stand; things in the hands; hands that hold something or rest on
the body, on other proportions; blending from a walk into a clip and back; puppets, whose arms and legs are short.

**What there is to pick from:** by its titles much sport, exercise and dance, some of what a film wants (walks, runs, falling and
getting up, catching, carrying, football celebrations), no waving and no bowing.

**Licence and origin:** the motions are CC BY 4.0: "Booca All Sports, booca.org" has to be named by us and by whoever
shows them. By their labels 1,743 motions are made by hand, 167 are mixed and 18 are recordings. The recordings are others': CMU's
(free, also in sold products; no reselling of the data) and some data sets under CC BY. Of the 185 that are not made by hand,
85 name CMU in their own list of sources, so the origin of the rest has to be asked for. The project was two days old
when we looked. Take motions made by hand first, and check each.

**To settle, in this order:** whether we want clips at all; a file of our own beside `body.bin` or a function that
reads what a host brings; which twenty; from here, or from Quaternius (CC0, not looked into).

### 8. Checks that clips need

Only useful once there are clips or jumps: in the air the centre of mass falls with 9.8 m/s² (they accept 7.5 to 12.5,
with the masses of de Leva 1996); a loop closes, its last frame no farther from the first than one frame's step; a ball does not get
faster when nobody touches it.

### 9. Fingers around any shape

`graspOf` closes each finger joint by joint until it lies against the thing, for a round bar `thick` metres through. Theirs
(`loese` in `tools/greifer.py`) does the same against points on any surface, so each finger ends elsewhere around a ball,
a box or a tapered handle. Their thumb only closes, so it does not solve ours, which stands up along things thicker than about
3 cm. **To settle:** what a host would hand in as the surface; `take` knows a thickness only.

### 10. Two people who touch

`checkMotion` looks at one actor. Theirs measures how deep two skins lie in each other (more than 4.5 cm is a fault) and
moves limbs apart while grips hold (`trennen` in `tools/loesen.py`). For handshakes, hugs and dancing in a film. The
first step would be the check alone, over the simple forms of `forms.ts`.

## Not taken

- **Code:** Apache 2.0, but dense, mostly German and tied to their one skeleton. We take numbers and methods, not files.
- **Muscle values:** most are calculated, not measured, and nothing of ours shows them.
- **Their figure and equipment:** we grow our own people, and things belong to the host.
