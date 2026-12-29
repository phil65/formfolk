import { buildDraft } from '../draft/build.js'
import { diceOf } from '../draft/dice.js'
import type { Figure } from '../figure/types.js'
import type { Person } from '../person/types.js'
import { puppetDraft } from './look.js'

/**
 * A person as a puppet, whatever their `look` says: a simple round figure with a large round head on a small body, a
 * face of a few flat pieces, plain colours. No body file is needed; what comes out is a `Figure` that acts, packs and
 * draws like any other. `buildFigure` comes here for `look: puppet`, and `checkPerson` says which fields do not show.
 *
 * Experimental: how it looks and what it is called may change in any release.
 */
export const buildPuppet = (person: Person): Figure => buildDraft(puppetDraft(person, diceOf(person, 'puppet')), person)
