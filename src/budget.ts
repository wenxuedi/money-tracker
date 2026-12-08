// Budget status with pace: compares what has been spent with how far the month has gone.

import { daysInMonth } from './ledger'

export type BudgetState = 'over' | 'risk' | 'ok'

export type BudgetItem = {
  name: string
  spent: number
  limit: number
  /** Share of the limit used, 0–1+. */
  used: number
  /** Share of the month gone, 0–1 (1 for past months). */
  pace: number
  /** Month-end spend if the current daily rate holds. */
  projected: number
  state: BudgetState
}

/** Days of the month that have happened: all of a past month, none of a future one. */
export const elapsedDays = (month: string, today: string) => {
  if (today.startsWith(month)) return Number(today.slice(8, 10))
  return month < today.slice(0, 7) ? daysInMonth(month) : 0
}

export const budgetItems = (spentByCategory: Map<string, number>, limits: Record<string, number>, month: string, today: string): BudgetItem[] => {
  const total = daysInMonth(month)
  const elapsed = elapsedDays(month, today)
  const isCurrent = today.startsWith(month)
  return Object.entries(limits)
    .filter(([, limit]) => limit > 0)
    .map(([name, limit]) => {
      const spent = spentByCategory.get(name) ?? 0
      const projected = elapsed ? (spent / elapsed) * total : spent
      // "At risk" needs a few days of data, so one big purchase on the 1st doesn't raise it.
      const state: BudgetState = spent > limit ? 'over' : isCurrent && elapsed >= 5 && projected > limit * 1.05 ? 'risk' : 'ok'
      return { name, spent, limit, used: spent / limit, pace: elapsed / total, projected, state }
    })
    .sort((a, b) => b.used - a.used)
}
