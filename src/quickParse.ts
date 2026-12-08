// One-line entry: "cafe 35k momo", "lương 15tr vcb", "rút 2tr vcb", "grab 50k hôm qua".
// Words are matched without Vietnamese accents, so "luong" and "lương" both work.

import { addDays, TRANSFER_CATEGORY, type TransactionType } from './ledger'

export type QuickDraft = {
  type: TransactionType
  amount: number
  category: string
  date: string
  note: string
  paymentAccount: string
  toAccount?: string
  incomeSource?: string
}

/** Lowercase, no accents, đ → d. */
export const plain = (text: string) => text.toLocaleLowerCase('vi').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')

const ACCOUNT_ALIASES: [string, string[]][] = [
  ['Cash', ['cash', 'tien mat', 'tm']],
  ['Vietcombank (VCB)', ['vcb', 'vietcombank']],
  ['BIDV', ['bidv']],
  ['VietinBank', ['vietinbank', 'vtb', 'ctg']],
  ['Agribank', ['agribank', 'agr']],
  ['MB Bank', ['mb bank', 'mbbank', 'mb']],
  ['Techcombank', ['techcombank', 'tcb']],
  ['ACB', ['acb']],
  ['VPBank', ['vpbank', 'vpb']],
  ['Sacombank', ['sacombank', 'stb']],
  ['TPBank', ['tpbank', 'tpb']],
  ['HDBank', ['hdbank', 'hdb']],
  ['VIB', ['vib']],
  ['SHB', ['shb']],
  ['MSB', ['msb']],
  ['OCB', ['ocb']],
  ['SeABank', ['seabank', 'seab']],
  ['LPBank', ['lpbank', 'lpb']],
  ['Eximbank', ['eximbank', 'eib']],
  ['MoMo', ['momo']],
  ['ZaloPay', ['zalo pay', 'zalopay', 'zalo']],
  ['VNPay', ['vnpay']],
  ['ShopeePay', ['shopeepay', 'spay']],
]

// Checked in order: the first group with a matching phrase wins.
const EXPENSE_RULES: [string, RegExp][] = [
  ['Food & Drink', /\b(grab ?food|shopee ?food|be ?food)\b/],
  ['Bills', /\b(tien dien|dien nuoc|tien nuoc|internet|wifi|cuoc|dien thoai|4g|5g|hoa don|bill|netflix|spotify|youtube|icloud|google one|tien mang)\b/],
  ['Housing', /\b(thue nha|tien nha|tien phong|tien tro|nha tro|phong tro|rent)\b/],
  ['Health', /\b(thuoc|benh vien|kham|nha khoa|rang|gym|yoga|bac si|vitamin|bao hiem|health|pharmacy)\b/],
  ['Transport', /\b(grab|grabbike|grabcar|xang|gui xe|taxi|xe om|bus|xe buyt|gojek|xanh sm|be|ve xe|ve tau|may bay|parking|rua xe|sua xe|vetc)\b/],
  ['Food & Drink', /\b(cafe|ca phe|coffee|cf|tra sua|tra|an|com|pho|bun|banh|mi|lunch|dinner|breakfast|nhau|bia|highlands|starbucks|phuc long|lau|nuong|kfc|lotteria|pizza|che|kem|sinh to|nuoc|do an|di cho|cho|sieu thi|food|snack)\b/],
  ['Shopping', /\b(shopee|lazada|tiki|tiktok|quan ao|quan|ao|giay|dep|tui|my pham|uniqlo|mua|shopping|order)\b/],
]

const INCOME_RULES: [string, RegExp][] = [
  ['Salary', /\b(luong|salary)\b/],
  ['Freelance', /\b(freelance|lam them|job)\b/],
  ['Gift', /\b(qua tang|gift|li xi|lixi|mung tuoi)\b/],
  ['Refund', /\b(hoan tien|refund|hoan)\b/],
  ['Sales', /\b(ban hang|ban do|sales)\b/],
  ['Investment', /\b(lai|co tuc|dividend|interest)\b/],
  ['Other', /\b(thuong|bonus|thu nhap|nhan tien|nhan|income)\b/],
]

const TRANSFER_WORDS = /\b(chuyen|rut|nap|transfer|top up|topup|withdraw)\b/
const UNIT_WORDS: Record<string, number> = { k: 1e3, nghin: 1e3, ngan: 1e3, tr: 1e6, trieu: 1e6, cu: 1e6, m: 1e6, d: 1, vnd: 1 }

/** "35k" → 35000, "1tr5" → 1500000, "1.5m" → 1500000, "35.000" → 35000, "35" → 35000. */
const readAmount = (token: string, unitToken?: string) => {
  const match = /^\+?(\d+(?:[.,]\d+)*)(k|nghin|ngan|tr|trieu|cu|m|d|vnd)?(\d{1,3})?$/.exec(token)
  if (!match) return null
  const [, number, ownUnit, tail] = match
  const unit = ownUnit ?? (unitToken && UNIT_WORDS[unitToken] ? unitToken : undefined)
  if (tail && !(unit && UNIT_WORDS[unit] >= 1e3)) return null
  let value: number
  if (!unit && /^\d{1,3}([.,]\d{3})+$/.test(number)) value = Number(number.replace(/[.,]/g, ''))
  else value = Number(number.replace(',', '.'))
  if (!Number.isFinite(value)) return null
  if (tail) value = Number(`${Math.trunc(value)}.${tail}`)
  // Plain small numbers are thousands in everyday shorthand: "cafe 35".
  const amount = unit ? value * UNIT_WORDS[unit] : value < 1000 ? value * 1000 : value
  return { amount: Math.round(amount), usedNext: !ownUnit && !!unit }
}

const readDate = (tokens: string[], index: number, today: string) => {
  const word = tokens[index]
  const next = tokens[index + 1]
  if (word === 'hom' && next === 'qua') return { date: addDays(today, -1), length: 2 }
  if (word === 'hom' && next === 'kia') return { date: addDays(today, -2), length: 2 }
  if (word === 'hom' && next === 'nay') return { date: today, length: 2 }
  if (word === 'yesterday') return { date: addDays(today, -1), length: 1 }
  if (word === 'today') return { date: today, length: 1 }
  const dayMonth = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(word)
  if (dayMonth) {
    const year = dayMonth[3] ? (dayMonth[3].length === 2 ? `20${dayMonth[3]}` : dayMonth[3]) : today.slice(0, 4)
    const date = `${year}-${dayMonth[2].padStart(2, '0')}-${dayMonth[1].padStart(2, '0')}`
    if (!Number.isNaN(new Date(`${date}T12:00:00`).getTime())) return { date, length: 1 }
  }
  return null
}

const readAccount = (tokens: string[], index: number) => {
  for (const [account, aliases] of ACCOUNT_ALIASES) {
    for (const alias of aliases) {
      const words = alias.split(' ')
      if (words.every((word, offset) => tokens[index + offset] === word)) return { account, length: words.length }
    }
  }
  return null
}

/** Capitalises typed text, or reuses the spelling of a name you already have ("tien loi" → "Tiền lời"). */
const nameFrom = (typed: string, known: string[]) =>
  known.find((name) => plain(name) === plain(typed)) ?? typed.charAt(0).toLocaleUpperCase('vi') + typed.slice(1)

/**
 * "momo 40k", "vcb 200k tiền lời": a line that starts with an account and then an amount is money coming
 * into that account. The words after the amount name its category and source; with none, both are Other.
 */
const readDeposit = (original: string[], tokens: string[], today: string, incomeNames: string[]): QuickDraft | null => {
  const lead = readAccount(tokens, 0)
  if (!lead) return null
  const amountHit = readAmount(tokens[lead.length] ?? '', tokens[lead.length + 1])
  if (!amountHit || !(amountHit.amount > 0)) return null
  let date = today
  const rest: string[] = []
  for (let index = lead.length + (amountHit.usedNext ? 2 : 1); index < tokens.length; index++) {
    const dateHit = readDate(tokens, index, today)
    if (dateHit) {
      date = dateHit.date
      index += dateHit.length - 1
      continue
    }
    rest.push(original[index])
  }
  const typed = rest.join(' ').trim()
  const label = typed ? nameFrom(typed, incomeNames) : 'Other'
  return { type: 'income', amount: amountHit.amount, category: label, date, note: label, paymentAccount: lead.account, incomeSource: label }
}

export const parseQuickEntry = (text: string, today: string, expenseCategories: string[], incomeNames: string[] = []): QuickDraft | null => {
  const original = text.trim().split(/\s+/).filter(Boolean)
  const tokens = original.map(plain)
  const deposit = readDeposit(original, tokens, today, incomeNames)
  if (deposit) return deposit
  const keep = original.map(() => true)
  let amount = 0
  let date = today
  const accounts: { account: string; afterFrom: boolean }[] = []

  for (let index = 0; index < tokens.length; index++) {
    const dateHit = readDate(tokens, index, today)
    if (dateHit) {
      date = dateHit.date
      for (let offset = 0; offset < dateHit.length; offset++) keep[index + offset] = false
      index += dateHit.length - 1
      continue
    }
    if (!amount) {
      const amountHit = readAmount(tokens[index], tokens[index + 1])
      if (amountHit && amountHit.amount > 0) {
        amount = amountHit.amount
        keep[index] = false
        if (amountHit.usedNext) {
          keep[index + 1] = false
          index++
        }
        continue
      }
    }
    const accountHit = readAccount(tokens, index)
    if (accountHit) {
      const afterFrom = tokens[index - 1] === 'tu' || tokens[index - 1] === 'from'
      if (afterFrom) keep[index - 1] = false
      accounts.push({ account: accountHit.account, afterFrom })
      for (let offset = 0; offset < accountHit.length; offset++) keep[index + offset] = false
      index += accountHit.length - 1
    }
  }
  if (!amount) return null

  const words = tokens.filter((_, index) => keep[index]).join(' ')
  // Type and category come from the words left once the date, amount and accounts are taken out.
  const sentence = ` ${words} `
  const words2 = original.filter((_, index) => keep[index]).join(' ')
  const note = words2 ? words2.charAt(0).toLocaleUpperCase('vi') + words2.slice(1) : ''

  // Transfers: "rút 2tr vcb" (to cash), "chuyển 1tr vcb momo", "nạp 500k momo từ vcb".
  if (TRANSFER_WORDS.test(sentence) && accounts.length && (accounts.length > 1 || /\b(rut|withdraw)\b/.test(sentence))) {
    const from = accounts.find((item) => item.afterFrom) ?? accounts[0]
    const to = accounts.find((item) => item !== from)?.account ?? 'Cash'
    if (to !== from.account) {
      return { type: 'transfer', amount, category: TRANSFER_CATEGORY, date, note: note || 'Transfer', paymentAccount: from.account, toAccount: to }
    }
  }

  const account = accounts[0]?.account ?? 'Cash'
  const isIncome = text.trim().startsWith('+') || INCOME_RULES.some(([, pattern]) => pattern.test(sentence))
  if (isIncome) {
    const source = INCOME_RULES.find(([, pattern]) => pattern.test(sentence))?.[0] ?? 'Other'
    const category = source === 'Refund' ? 'Refund' : source === 'Sales' ? 'Sales' : 'Income'
    return { type: 'income', amount, category, date, note: note || source, paymentAccount: account, incomeSource: source }
  }

  // Your own categories (custom limits) win when their name is in the text.
  const custom = expenseCategories.find((category) => category !== 'Other' && words.includes(plain(category)))
  const guessed = custom ?? EXPENSE_RULES.find(([, pattern]) => pattern.test(sentence))?.[0] ?? 'Other'
  const category = expenseCategories.includes(guessed) ? guessed : 'Other'
  return { type: 'expense', amount, category, date, note: note || category, paymentAccount: account }
}
