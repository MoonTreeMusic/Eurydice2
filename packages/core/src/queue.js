/**
 * The order tracks play in.
 *
 * Both clients keep a queue and move through it, and the rules for doing that
 * are the same whichever one is playing: what shuffle does to the order, what
 * repeat does at the end of it, and which track comes next. The players
 * differ — one drives an audio element, the other a native player — so only
 * the rules live here.
 */

/** A random order, with no repeats. */
export function fisherYates(items) {
  const shuffled = [...items]

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }

  return shuffled
}

/**
 * The order to play in when shuffle is on.
 *
 * The track that is playing stays where it is, so turning shuffle on does not
 * interrupt it, and the rest follow in a random order.
 */
export function buildShuffleQueue(length, currentIndex = null) {
  const others = Array.from({ length }, (_, i) => i).filter((i) => i !== currentIndex)
  const shuffled = fisherYates(others)

  return currentIndex !== null && currentIndex !== undefined
    ? [currentIndex, ...shuffled]
    : shuffled
}

/**
 * The track that plays next.
 *
 * `wrap` is set by the manual next and previous buttons, so they go round the
 * ends whatever repeat is set to. A track that ended on its own leaves it
 * unset, and repeat decides what happens at the end of the queue.
 *
 * @returns {number|null} the index, or null when there is nothing to play
 */
export function nextIndex({ length, currentIndex, shuffle, shuffleQueue, shufflePosition, repeat, wrap = false }) {
  if (!length) return null
  if (repeat === 'one' && !wrap) return currentIndex

  if (shuffle) {
    const queue = shuffleQueue || []
    const next = shufflePosition + 1

    if (next >= queue.length) {
      if (repeat === 'all' || wrap) {
        return queue.length ? 0 : null
      }
      return null
    }

    return queue[next]
  }

  const next = (currentIndex ?? -1) + 1

  if (next >= length) {
    return repeat === 'all' || wrap ? 0 : null
  }

  return next
}

/**
 * The track that plays before this one.
 *
 * @returns {number|null} the index, or null when there is nothing to play
 */
export function prevIndex({ length, currentIndex, shuffle, shuffleQueue, shufflePosition, wrap = false }) {
  if (!length) return null

  if (shuffle) {
    const queue = shuffleQueue || []
    const prev = shufflePosition - 1

    if (prev < 0) {
      if (wrap && queue.length) {
        return queue.length - 1
      }
      return queue.length ? 0 : null
    }

    return queue[prev]
  }

  const prev = (currentIndex ?? 0) - 1

  if (prev < 0) {
    return wrap ? length - 1 : 0
  }

  return prev
}

/** What repeat is set to, when it is cycled. */
export function nextRepeat(repeat) {
  if (repeat === 'off') return 'all'
  if (repeat === 'all') return 'one'
  return 'off'
}
