import { describe, it, expect } from 'vitest'
import { buildShuffleQueue, nextIndex, nextRepeat, prevIndex } from './queue'

const OFF = { shuffle: false, shuffleQueue: [], shufflePosition: 0, repeat: 'off' }

describe('buildShuffleQueue', () => {
  it('keeps the track that is playing where it is', () => {
    const queue = buildShuffleQueue(6, 2)

    expect(queue[0]).toBe(2)
    expect(queue).toHaveLength(6)
    expect(new Set(queue).size).toBe(6)
  })

  it('shuffles the rest', () => {
    const queue = buildShuffleQueue(20, 0)
    const rest = queue.slice(1)

    expect(new Set(rest).size).toBe(19)
    expect(rest).not.toContain(0)
  })

  it('has every track when nothing is playing', () => {
    const queue = buildShuffleQueue(4)

    expect(queue).toHaveLength(4)
    expect(new Set(queue).size).toBe(4)
  })
})

describe('nextIndex', () => {
  it('goes on to the next track', () => {
    expect(nextIndex({ ...OFF, length: 5, currentIndex: 1 })).toBe(2)
  })

  it('stops at the end of the queue', () => {
    expect(nextIndex({ ...OFF, length: 5, currentIndex: 4 })).toBeNull()
  })

  it('goes round the end when the button is pressed', () => {
    expect(nextIndex({ ...OFF, length: 5, currentIndex: 4, wrap: true })).toBe(0)
  })

  it('starts at the beginning when nothing is playing', () => {
    expect(nextIndex({ ...OFF, length: 5, currentIndex: -1 })).toBe(0)
  })

  it('repeats the same track when repeat is one, unless the button was pressed', () => {
    expect(nextIndex({ ...OFF, repeat: 'one', length: 5, currentIndex: 2 })).toBe(2)
    expect(nextIndex({ ...OFF, repeat: 'one', length: 5, currentIndex: 2, wrap: true })).toBe(3)
  })

  it('starts again at the end when repeat is all', () => {
    expect(nextIndex({ ...OFF, repeat: 'all', length: 5, currentIndex: 4 })).toBe(0)
  })

  it('follows the shuffled order', () => {
    const queue = [3, 1, 4, 0, 2]

    expect(nextIndex({ shuffle: true, shuffleQueue: queue, shufflePosition: 0, repeat: 'off', length: 5 })).toBe(1)
    expect(nextIndex({ shuffle: true, shuffleQueue: queue, shufflePosition: 2, repeat: 'off', length: 5 })).toBe(0)
  })

  it('starts the shuffled order again at the end when repeat is all', () => {
    const queue = [3, 1, 4]

    expect(nextIndex({ shuffle: true, shuffleQueue: queue, shufflePosition: 2, repeat: 'all', length: 3 })).toBe(0)
  })

  it('has nothing to play in an empty queue', () => {
    expect(nextIndex({ ...OFF, length: 0, currentIndex: -1 })).toBeNull()
  })
})

describe('prevIndex', () => {
  it('goes back to the one before', () => {
    expect(prevIndex({ ...OFF, length: 5, currentIndex: 3 })).toBe(2)
  })

  it('goes round the beginning when the button is pressed', () => {
    expect(prevIndex({ ...OFF, length: 5, currentIndex: 0, wrap: true })).toBe(4)
  })

  it('stays at the first track otherwise', () => {
    expect(prevIndex({ ...OFF, length: 5, currentIndex: 0 })).toBe(0)
  })

  it('follows the shuffled order backwards', () => {
    const queue = [3, 1, 4, 0, 2]

    expect(prevIndex({ shuffle: true, shuffleQueue: queue, shufflePosition: 2, repeat: 'off', length: 5 })).toBe(1)
  })
})

describe('nextRepeat', () => {
  it('cycles off, all and one', () => {
    expect(nextRepeat('off')).toBe('all')
    expect(nextRepeat('all')).toBe('one')
    expect(nextRepeat('one')).toBe('off')
  })
})
