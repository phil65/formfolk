/** A figure acts for a few seconds, and every number of it is looked at. */
import { createActor } from '../act/actor.js'
import { posed } from '../figure/pose.js'
import type { Figure, Pose } from '../figure/types.js'
import { JOINTS, SHAPES } from '../model/names.js'
import { type Problem, reasonOf } from '../person/problem.js'

/** Seconds between two looks at the pose, and how often the whole skin is moved. */
const STEP = 0.2
const SKINS = 4

const problem = (message: string): Problem => ({ message, severity: 'error', path: [] })

/** What of a pose is no number, by its name. */
function brokenIn({ root, turns, shapes }: Pose): string | undefined {
  if (!root.every(Number.isFinite)) return 'the place of the hips'
  const joint = turns.findIndex((n) => !Number.isFinite(n))
  if (joint >= 0) return `the turn of ${JOINTS[Math.floor(joint / 4)]}`
  const shape = shapes.findIndex((n) => !Number.isFinite(n))
  return shape < 0 ? undefined : `the face shape ${SHAPES[shape]}`
}

/**
 * Lets a figure act, as a film will: it walks two metres, says something, is glad, sits down on a chair of 0.45 m, waves and gets
 * up again. What comes back is wrong: it can not act, or a number of a pose or a vertex is none. How it looks is not
 * judged, that takes pictures. For whoever builds figures another way than `buildFigure` does.
 */
export function rehearse(figure: Figure): Problem[] {
  try {
    const actor = createActor(figure)
    const there = actor.go({ at: 0, to: [0.5, 0, 2] })
    actor.say('Hello, how are you today?', { at: 0.5 }) // over while they walk
    actor.feel('happy', 1, { at: 1 })
    const seated = actor.sit({ at: there + 0.3, height: 0.45, until: there + 4.5 })
    actor.gesture('wave', { at: seated + 0.5 })
    const end = actor.busyUntil
    const times = Array.from({ length: Math.ceil(end / STEP) + 1 }, (_, i) => i * STEP)
    for (const t of times) {
      const broken = brokenIn(actor.poseAt(t))
      if (broken) return [problem(`acting breaks at second ${t.toFixed(1)}: ${broken} is no number`)]
    }
    for (let i = 0; i < SKINS; i++) {
      // Walking, sitting down, on the seat and getting up.
      const t = [0.6 * there, there + 1, seated + 0.8, end - 0.6][i]!
      const pose = actor.poseAt(t)
      const part = figure.parts.find((one) => !posed(figure, one, pose).every(Number.isFinite))
      if (part) return [problem(`acting breaks at second ${t.toFixed(1)}: ${part.name} has a vertex that is nowhere`)]
    }
    return []
  } catch (error) {
    return [problem(`it can not act: ${reasonOf(error)}`)]
  }
}
