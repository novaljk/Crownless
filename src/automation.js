import { bond } from './contracts.js'

// Counters belong to one continuous order. Preferences and temporary errands
// can change without splitting it. No journal parsing or second simulation.
const modes = ['work', 'patrol', 'trade', 'escort', 'watch', 'contract']
const circuit = ['gray', 'iron', 'fort', 'wheat']
const balance = (a) => a.cash + (a.shift ? bond : 0)
const counters = () => ({ income: 0, expense: 0, wages: 0, cycles: 0, supplied: 0 })

function snapshot(w, a) {
  const t = w.totals
  return {
    balance: balance(a),
    collected: Object.values(w.depots ?? {}).reduce((n, d) => n + (d.collected ?? 0), 0),
    earned: (t.capturedGold ?? 0) + (t.playerRewards ?? 0) + (t.contractPay ?? 0) + (t.fees ?? 0),
    lost: (t.lostGold ?? 0) + (t.forfeits ?? 0),
    sold: t.playerSales ?? 0,
    supplied: t.supplied ?? 0,
    wins: t.playerWins ?? 0,
    losses: t.losses ?? 0,
    fees: t.fees ?? 0,
    captured: t.capturedGold ?? 0,
    rewards: t.playerRewards ?? 0,
    spoils: t.spoilsIncome ?? 0,
    lostGold: t.lostGold ?? 0,
    pay: t.contractPay ?? 0,
    worked: a.lastShift ?? 0,
    rebuildTicks: t.rebuildTicks ?? 0,
    stolen: t.playerStolen ?? 0,
    errand: !!a.errand,
  }
}

function record(run, tick, income, expense, wages = 0, cycles = 0, supplied = 0) {
  const day = Math.ceil(tick / 4)
  if (run.days.at(-1)?.day !== day) {
    run.days.push({ day, ...counters() })
    if (run.days.length > 7) run.days.shift()
  }
  for (const row of [run, run.days.at(-1)]) {
    row.income += income
    row.expense += expense
    row.wages += wages
    row.cycles += cycles
    row.supplied += supplied
  }
}

// After a successful command and before advancing the clock. Starting from a
// legacy save takes an opening balance now, with no invented earlier results.
export function syncAutomation(w, a) {
  if (!a) return
  const target = a.mode === 'watch' ? a.job?.to : a.mode === 'escort' ? a.job?.id : null
  const key = modes.includes(a.mode) ? a.mode + '/' + target : null
  const run = w.automation?.current
  if (run) {
    // Manual recall and a cancelled bond can be debited between ticks.
    const charge = run.before.balance - balance(a)
    if (charge > 0) record(run, Math.max(w.tick, run.start + 1), 0, charge)
    run.before.balance = balance(a)
    if (run.key === key) return
    if (run.end > run.start || run.expense) {
      const { before, ...closed } = run
      w.automation.previous = closed
    }
    w.automation.current = null
  }
  if (!key) return
  w.automation ??= {}
  w.automation.current = {
    key,
    mode: a.mode,
    target,
    start: w.tick,
    end: w.tick,
    ...counters(),
    days: [],
    sold: 0,
    wins: 0,
    losses: 0,
    collected: 0,
    ...(a.mode === 'patrol' && circuit.includes(a.pos) ? { at: circuit.indexOf(a.pos), legs: 0 } : {}),
    before: snapshot(w, a),
  }
}

function completion(w, a, run, prev, now) {
  if (run.mode === 'escort') return Number(now.fees > prev.fees)
  if (run.mode === 'contract' || run.mode === 'watch') return Number(now.pay > prev.pay)
  if (run.mode === 'work') return Number(now.worked !== prev.worked)
  if (a.errand || prev.errand) return 0
  if (run.mode === 'trade') {
    // A partial sale, abandoned load, resale of pre-existing cargo or a
    // plundered shipment cannot complete a new purchase-to-sale cycle.
    const f = a.freight
    if (f?.loadedAt === w.tick && a.cargo[f.good]) run.batch = f.loadedAt
    if (now.stolen > prev.stolen) delete run.batch
    if (run.batch != null && !f) {
      delete run.batch
      return Number(now.sold > prev.sold)
    }
    return 0
  }
  // A patrol circuit requires four consecutive legs in the actual waypoint
  // order, back to the first town. A pursuit or a supply detour is not a lap.
  if (a.recovering || a.tending || a.haul || a.relief || a.quarry || a.pos !== a.goal) return 0
  const at = circuit.indexOf(a.pos)
  if (at < 0 || at !== a.waypoint || at === run.at) return 0
  run.legs = run.at != null && (run.at + 1) % circuit.length === at ? run.legs + 1 : 0
  run.at = at
  if (run.legs < circuit.length) return 0
  run.legs = 0
  return 1
}

// Once after settlement, including offline ticks. One primary action can
// move money either way. Separate combat, payouts and payroll first so a
// sale and a wage debit on the same night both remain visible.
export function finishAutomation(w, a) {
  const run = w.automation?.current
  if (!a || !run || w.tick <= run.end) return
  const prev = run.before
  const now = snapshot(w, a)
  const wages = w.tick % 4 === 0 ? (a.lastPaid ?? 0) : 0
  const income = now.earned - prev.earned
  const expense = now.lost - prev.lost + wages
  const transfer = now.collected - prev.collected
  const action = now.balance - prev.balance - transfer - income + expense
  const cycles = completion(w, a, run, prev, now)
  record(
    run,
    w.tick,
    income + Math.max(0, action),
    expense + Math.max(0, -action),
    wages,
    cycles,
    now.supplied - prev.supplied,
  )
  if (now.rebuildTicks > (prev.rebuildTicks ?? 0)) {
    run.rebuildTicks = (run.rebuildTicks ?? 0) + 1
    if (now.worked !== prev.worked) run.rebuildPay = (run.rebuildPay ?? 0) + Math.max(0, action)
  } else if (now.worked !== prev.worked) run.workPay = (run.workPay ?? 0) + Math.max(0, action)
  if (w.lastRebuild?.tick === w.tick) {
    run.lastRebuild = w.lastRebuild
    run.rebuildSpent = (run.rebuildSpent ?? 0) + w.lastRebuild.price
    run.rebuildHires = (run.rebuildHires ?? 0) + 1
  }
  if (w.rebuildStopped?.tick === w.tick) run.rebuildStopped = w.rebuildStopped
  if (w.lastRegroup?.tick === w.tick) run.regroupTicks = (run.regroupTicks ?? 0) + 1
  if (w.lastEscortLoss?.tick === w.tick) {
    run.lastLoss = w.lastEscortLoss
    run.lossesOnRoad = [run.lastLoss, ...(run.lossesOnRoad ?? [])].slice(0, 3)
    run.escortLosses = (run.escortLosses ?? 0) + 1
    run.escortLost = (run.escortLost ?? 0) + run.lastLoss.stolen
  }
  const r = w.battles?.[0]
  if (r?.tick === w.tick && r.convoy?.commit) {
    run.convoyCommits = (run.convoyCommits ?? 0) + 1
    run.convoySaves = (run.convoySaves ?? 0) + Number(r.convoy.saved)
    run.convoyValue = (run.convoyValue ?? 0) + (r.convoy.saved ? r.convoy.value : 0)
  }
  if (run.mode === 'escort' || run.mode === 'patrol')
    for (const key of ['fees', 'captured', 'rewards', 'spoils', 'lostGold']) {
      run[key] = (run[key] ?? 0) + now[key] - (prev[key] ?? now[key])
    }
  if (r?.tick === w.tick) {
    if (r.plan.outcome === 'loss') {
      run.defeats = (run.defeats ?? 0) + 1
      run.maxDefeats = Math.max(run.maxDefeats ?? 0, run.defeats)
    } else if (r.plan.outcome === 'win') delete run.defeats
    if (r.coordination) {
      run.coordinated = (run.coordinated ?? 0) + 1
      if (r.coordination.auto) run.autoCoordinated = (run.autoCoordinated ?? 0) + 1
      if (r.coordination.both) run.pairedWins = (run.pairedWins ?? 0) + 1
    }
    if (r.support) {
      run.joint = (run.joint ?? 0) + 1
      run.cuts = (run.cuts ?? 0) + Number(r.support.cut)
      if (r.support.blocked != null) {
        run.blocked = (run.blocked ?? 0) + r.support.blocked
        run.guided = (run.guided ?? 0) + Number(r.support.guided)
        if (r.support.cut) {
          run.attempted = (run.attempted ?? 0) + r.support.count
          run[r.support.role + 'Cuts'] = (run[r.support.role + 'Cuts'] ?? 0) + 1
        }
      }
      run.jointWins = (run.jointWins ?? 0) + Number(r.plan.outcome === 'win')
    }
    if (r.plan.outcome === 'escape') {
      run.escapes = (run.escapes ?? 0) + 1
      run.streak = (run.streak ?? 0) + 1
    } else delete run.streak
  }
  if (r?.tick === w.tick && r.opening?.result) {
    run.duels = (run.duels ?? 0) + 1
    run.vanguardWins = (run.vanguardWins ?? 0) + Number(r.opening.result === 'win')
    run.vanguardWounds = (run.vanguardWounds ?? 0) + Number(r.opening.injury > 0)
    run.autoLeads = (run.autoLeads ?? 0) + Number(!!r.automatic)
  }
  run.collected += transfer
  run.wins += now.wins - prev.wins
  run.losses += now.losses - prev.losses
  run.sold += now.sold - prev.sold
  run.end = w.tick
  run.before = now
}
