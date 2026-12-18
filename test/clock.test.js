import test from 'node:test'
import assert from 'node:assert/strict'
import { createClock, sync, configure } from '../src/clock.js'

test('starts paused and keeps partial ticks across JSON saves', () => {
  const clock = createClock(100)
  assert.deepEqual(clock, { at: 100, running: false, ms: 5000, remainder: 0 })
  let ticks = 0
  const tick = () => ticks++
  assert.equal(configure(clock, 10100, tick, { running: true }), 0)
  assert.equal(sync(clock, 22599, tick), 2)
  assert.equal(clock.remainder, 2499)
  const saved = JSON.parse(JSON.stringify(clock))
  assert.equal(sync(saved, 25100, tick), 1)
  assert.equal(saved.remainder, 0)
  assert.equal(ticks, 3)
})

test('pausing settles elapsed ticks and excludes the entire paused interval', () => {
  const clock = createClock(0)
  let ticks = 0
  const tick = () => ticks++
  configure(clock, 0, tick, { running: true })
  assert.equal(configure(clock, 6100, tick, { running: false }), 1)
  assert.equal(sync(clock, 80000, tick), 0)
  configure(clock, 100000, tick, { running: true })
  assert.equal(sync(clock, 103899, tick), 0)
  assert.equal(sync(clock, 103900, tick), 1)
  assert.equal(ticks, 2)
})

test('speed changes settle at the old rate and scale progress in either direction', () => {
  const clock = createClock(0)
  const rates = []
  const tick = () => rates.push(clock.ms)
  configure(clock, 0, tick, { running: true })
  assert.equal(configure(clock, 12500, tick, { ms: 100 }), 2)
  assert.equal(clock.ms, 1000)
  assert.equal(clock.remainder, 500)
  configure(clock, 13750, tick, { ms: 4000, running: false })
  assert.equal(clock.remainder, 3000)
  configure(clock, 18000, tick, { running: true })
  assert.equal(sync(clock, 19000, tick), 1)
  assert.deepEqual(rates, [5000, 5000, 1000, 4000])
})

test('rollback and repeated timestamps never replay old ticks', () => {
  const clock = createClock(1000)
  let ticks = 0
  const tick = () => ticks++
  configure(clock, 1000, tick, { running: true })
  sync(clock, 7000, tick)
  for (const time of [0, 6000, 7000, 7000]) assert.equal(sync(clock, time, tick), 0)
  assert.equal(clock.at, 7000)
  assert.equal(clock.remainder, 1000)
  assert.equal(sync(clock, 11000, tick), 1)
  assert.equal(ticks, 2)
})

test('a single long gap discards time beyond 72 hours, without a backlog', () => {
  const clock = createClock(0)
  let ticks = 0
  const tick = () => ticks++
  configure(clock, 0, tick, { running: true, ms: 1000 })
  sync(clock, 750, tick)
  const now = 90 * 3600000
  assert.equal(sync(clock, now, tick), 72 * 3600)
  assert.equal(clock.remainder, 750)
  assert.equal(sync(clock, now, tick), 0)
  assert.equal(sync(clock, now + 250, tick), 1)
  assert.equal(ticks, 259201)
})

test('invalid saved intervals and remainders cannot cause runaway catch-up', () => {
  const clock = { at: 0, running: true, ms: 0, remainder: 1e20 }
  let ticks = 0
  assert.equal(
    sync(clock, 1750, () => ticks++),
    1,
  )
  assert.equal(ticks, 1)
  assert.equal(clock.ms, 1000)
  assert.equal(clock.remainder, 750)
})
