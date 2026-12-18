import { rally } from './rally.js'
import { reinforce } from './reinforcement.js'
import { flankForce } from './flank.js'
import { previewBattle } from './company.js'
const responses = { hold: '全队迎战', safe: '择机截援', split: '派斥候截援' }
function safeWin(plan) {
  return plan.outcome === 'win' && !plan.injury && !plan.opening?.injury
}
// A detached scout draws the support away. It cannot also scout the withdrawal,
// lead a skirmish, earn main-line experience or enable a skill this encounter.
function jointPlan(a, lead, ally, pos) {
  const combined = reinforce(lead, ally)
  if (!combined) return null
  const detachment = flankForce(a, 'scout')
  const hold = previewBattle(a, combined, a.stance, pos)
  const split = detachment && previewBattle(detachment, lead, a.stance, pos)
  const cut =
    !!split && (a.response === 'split' || (a.response === 'safe' && !safeWin(hold) && safeWin(split)))
  return {
    hold,
    split,
    cut,
    combined,
    detachment,
    front: cut ? detachment : a,
    enemy: cut ? lead : combined,
  }
}
function meetingPlan(w, waiting) {
  if (w.rally === false) return null
  const joint = rally(w, waiting)
  return joint && reinforce(joint.lead, joint.ally) ? joint : null
}
function contactAlly(joint, pairs) {
  if (!joint) return null
  const { lead, ally, to, target } = joint
  if (lead.pos !== to || ally.pos !== to) return null
  // Both must actually touch the same target. Crossing just one of their
  // approaches or slipping out of the meeting point splits the attackers.
  if (![lead, ally].every((b) => pairs.some(([a, r]) => a === target && r === b))) return null
  return (a, b) => (a === target && b === lead && !ally.cooldown && !ally.breakaway ? ally : null)
}
export { responses, jointPlan, meetingPlan, contactAlly }
