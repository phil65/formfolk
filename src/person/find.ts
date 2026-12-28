/** How many letters have to be changed, added or removed to get from one word to the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      const change = row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
      next.push(Math.min(change, row[j]! + 1, next[j - 1]! + 1))
    }
    row = next
  }
  return row[b.length]!
}

const plain = (word: string) => word.toLowerCase().replace(/[\s_-]/g, '')

/** The known word somebody most likely meant, when one is near enough to be no guess. */
export function nearest(word: string, known: readonly string[]): string | undefined {
  const wanted = plain(word)
  if (!wanted || wanted.length > 40) return undefined
  let best: string | undefined
  let least = Infinity
  for (const one of known) {
    const name = plain(one)
    const far =
      name.startsWith(wanted) || wanted.startsWith(name) ? Math.min(1, distance(wanted, name)) : distance(wanted, name)
    if (far < least) [best, least] = [one, far]
  }
  return least <= Math.max(1, Math.floor(Math.min(wanted.length, plain(best ?? '').length) / 3)) ? best : undefined
}
