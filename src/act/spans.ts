/** Something that holds from a second to a second, and how much of it there is. */
export interface Held {
  from: number
  until: number
  amount: number
}

/** What each sample says (0: nothing), as the times it holds without a break. `sum`: amounts add up, else the most counts. */
export function runsOf(amounts: readonly number[], second: (i: number) => number, sum = false): Held[] {
  const runs: Held[] = []
  let now: Held | undefined
  amounts.forEach((amount, i) => {
    if (!(amount > 0)) {
      now = undefined
      return
    }
    if (!now) runs.push((now = { from: second(i), until: second(i), amount: 0 }))
    now.until = second(i)
    now.amount = sum ? now.amount + amount : Math.max(now.amount, amount)
  })
  return runs
}

/** Times that follow each other within `gap` seconds as one: a foot that slides at every step is one thing to say. */
export function joined(runs: readonly Held[], gap: number, sum = false): Held[] {
  const out: Held[] = []
  for (const run of runs) {
    const last = out.at(-1)
    if (!last || run.from - last.until > gap) out.push({ ...run })
    else {
      last.until = run.until
      last.amount = sum ? last.amount + run.amount : Math.max(last.amount, run.amount)
    }
  }
  return out
}
