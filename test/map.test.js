import test from 'node:test'
import assert from 'node:assert/strict'
import { towns, roads, points, route, advance } from '../src/map.js'

test('each road uses the same named points in either direction', () => {
  const data = { towns, roads, points }
  assert.deepEqual(JSON.parse(JSON.stringify(data)), data)
  assert.equal(Object.keys(towns).length, 9)
  const visited = new Set(Object.keys(towns))
  for (const [from, to, steps] of roads) {
    const forward = [from, ...route(from, to)]
    assert.equal(forward.length, steps + 1)
    assert.deepEqual([to, ...route(to, from)].reverse(), forward)
    for (const id of forward.slice(1, -1)) {
      assert.ok(!visited.has(id))
      visited.add(id)
    }
  }
  assert.deepEqual(visited, new Set(Object.keys(points)))
  for (const { x, y, name } of Object.values(points)) {
    assert.ok(x > 0 && x < 900 && y > 0 && y < 570 && name)
  }
})

test('closures reroute through either loop without changing subsequent trips', () => {
  const direct = ['gray-fort-1', 'gray-fort-2', 'gray-fort-3', 'fort']
  const detour = route('gray', 'fort', ['gray-fort-2'])
  assert.equal(detour.length, 9)
  assert.deepEqual(
    detour.filter((id) => towns[id]),
    ['iron', 'pine', 'bell', 'fort'],
  )
  assert.ok(!detour.includes('gray-fort-2'))
  assert.deepEqual(route('gray', 'wheat', ['gray-wheat-1']), ['elm', 'elm-wheat-1', 'wheat'])
  assert.deepEqual(route('gray', 'fort'), direct)
})

test('a closure forbids entry but permits departure', () => {
  assert.deepEqual(route('kiln', 'kiln'), [])
  assert.deepEqual(route('kiln', 'gray', ['iron']), [])
  assert.deepEqual(route('iron', 'kiln', ['kiln']), [])
  assert.deepEqual(route('kiln', 'iron', ['kiln']), ['iron'])
  assert.deepEqual(route('gray', 'unknown'), [])
  assert.deepEqual(route('unknown', 'gray'), [])
})

test('one tick catches crossings and contacts with stationary parties exactly once', () => {
  const actors = [
    { id: 'a', pos: 'gray', gold: 9 },
    { id: 'b', pos: 'gray-fort-1' },
    { id: 'c', pos: 'gray' },
    { id: 'd', pos: 'gray' },
  ]
  const goals = { a: 'fort', b: 'gray', d: 'gray' }
  assert.deepEqual(advance(actors, goals), [
    ['a', 'b'],
    ['b', 'c'],
    ['b', 'd'],
    ['c', 'd'],
  ])
  assert.deepEqual(
    actors.map((actor) => actor.pos),
    ['gray-fort-1', 'gray', 'gray', 'gray'],
  )
  assert.equal(actors[0].gold, 9)
  assert.deepEqual(advance(actors, goals), [
    ['b', 'c'],
    ['b', 'd'],
    ['c', 'd'],
  ])
  assert.equal(actors[0].pos, 'gray-fort-2')
})

test('converging parties meet midway, following into a vacated point does not count', () => {
  const actors = [
    { id: 1, pos: 'gray' },
    { id: 2, pos: 'wheat' },
    { id: 3, pos: 'elm' },
  ]
  assert.deepEqual(advance(actors, { 1: 'wheat', 2: 'gray', 3: 'gray' }), [[1, 2]])
  assert.deepEqual(
    actors.map((actor) => actor.pos),
    ['gray-wheat-1', 'gray-wheat-1', 'gray'],
  )
})

test('blocked parties wait and resume when the route reopens', () => {
  const actors = [
    { id: 'a', pos: 'kiln' },
    { id: 'b', pos: 'kiln' },
  ]
  assert.deepEqual(advance(actors, { a: 'gray' }, ['iron']), [['a', 'b']])
  assert.deepEqual(advance(actors, { a: 'gray' }), [])
  assert.equal(actors[0].pos, 'iron')
})
