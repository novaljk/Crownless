import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, distance, isWild, points, route, wildPoint } from '../src/map.js'

test('wild IDs reconstruct from saved coordinates without expanding the road graph', () => {
  const before = Object.keys(points)
  const id = JSON.parse('{"pos":"wild-250-315"}').pos
  assert.ok(Object.hasOwn(points, id))
  assert.ok(isWild(id))
  assert.equal(points[id].x, 250)
  assert.equal(points[id].y, 315)
  assert.ok(points[id].name)
  assert.equal(wildPoint(250.1, 314.8), id)
  assert.ok(isWild(wildPoint(900, 570)))
  assert.ok(isWild(wildPoint(0, 0)))
  assert.deepEqual(Object.keys(points), before)
})

test('bad coordinates and noncanonical IDs are never accepted as a destination', () => {
  for (const args of [
    [0, -0.1],
    [901, 5],
    [3, 571],
    [Infinity, 3],
    ['5', 1],
    [3, NaN],
  ])
    assert.equal(wildPoint(...args), null)
  const here = wildPoint(100, 100)
  const a = { id: 'us', pos: here }
  for (const bad of ['wild-1-01', 'wild-1-571', 'wild-999-0', 'wild-1-1x', 'wild--1-3', '__proto__']) {
    assert.equal(isWild(bad), false)
    assert.equal(Object.hasOwn(points, bad), false)
    assert.deepEqual(route(here, bad), [])
    assert.deepEqual(route(bad, here), [])
    advance([a], { us: bad })
    assert.equal(a.pos, here)
  }
})

test('manual shortcuts and direct returns coexist with the original fast roads', () => {
  const waypoint = wildPoint(109, 364)
  assert.equal(distance.kiln.elm, 5)
  assert.equal(distance.kiln[waypoint] + distance[waypoint].elm, 3)
  assert.equal(route('gray', 'fort').length, 4)
  assert.equal(route('gray', wildPoint(802, 161)).length, 6)
  assert.equal(distance[waypoint][waypoint], 0)
  assert.deepEqual(Object.keys(distance[waypoint]), Object.keys(points))
})

test('the preview matches every tick, including a mid-route change and a reload', () => {
  const goal = wildPoint(0, 570)
  const first = route('fort', goal)
  let party = [{ id: 'us', pos: 'fort' }]
  advance(party, { us: goal })
  assert.equal(party[0].pos, first[0])
  assert.deepEqual(route(first[0], goal), first.slice(1))
  const saved = JSON.stringify(party)
  for (const target of ['reed', 'gray-iron-1', wildPoint(900, 570), wildPoint(5, 2)]) {
    party = JSON.parse(saved)
    const expected = route(party[0].pos, target)
    assert.equal(distance[party[0].pos][target], expected.length)
    assert.equal(distance[target][party[0].pos], expected.length)
    assert.deepEqual(route(party[0].pos, target, [target]), [])
    assert.deepEqual(route(party[0].pos, target, [expected[0]]), [])
    for (const id of expected) {
      advance(party, { us: target }, [party[0].pos])
      assert.equal(party[0].pos, id)
    }
    assert.equal(party[0].pos, target)
  }
})

function contacts(from, to, other, end) {
  const actors = [
    { id: 'a', pos: from },
    { id: 'b', pos: other },
  ]
  return advance(actors, { a: to, b: end })
}

test('wild interceptions require proximity at the same time, not just intersecting lines', () => {
  const left = wildPoint(100, 100)
  const right = wildPoint(164, 100)
  const pair = [['a', 'b']]
  assert.deepEqual(contacts(left, right, wildPoint(132, 68), wildPoint(132, 132)), pair)
  assert.deepEqual(contacts(left, right, wildPoint(132, 40), wildPoint(132, 104)), [])
  assert.deepEqual(contacts(left, right, wildPoint(130, 114)), pair)
  assert.deepEqual(contacts(left, right, wildPoint(130, 115)), [])
  assert.deepEqual(contacts(left, right, right, left), pair)
  assert.deepEqual(contacts(left, right, left), [])
  assert.deepEqual(contacts(left, right, right, wildPoint(228, 100)), [])
})

test('a wild patrol can screen a road but cannot fight a stationary party inside town', () => {
  const screen = wildPoint(339, 333)
  assert.deepEqual(contacts('gray', 'elm', screen), [['a', 'b']])
  assert.deepEqual(contacts('gray', null, wildPoint(418, 284), wildPoint(478, 284)), [])
  assert.deepEqual(contacts('gray', 'elm', 'gray-iron-1'), [])
})
