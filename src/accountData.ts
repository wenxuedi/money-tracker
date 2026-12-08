import { GOLD_ACCOUNT } from './ledger'

export const INCOME_ACCOUNTS = {
  banks: [
    'Vietcombank (VCB)', 'BIDV', 'VietinBank', 'Agribank', 'MB Bank', 'Techcombank',
    'ACB', 'VPBank', 'Sacombank', 'TPBank', 'HDBank', 'VIB', 'SHB', 'MSB', 'OCB',
    'SeABank', 'LPBank', 'Eximbank',
  ],
  wallets: ['MoMo', 'ZaloPay', 'VNPay', 'ShopeePay'],
} as const

export type AccountBrand = { short: string; color: string; kind: 'Bank' | 'E-wallet'; logo?: string }

// Icons are the official App Store app icons of each bank / e-wallet, stored in public/logos/.
// A brand without a logo file falls back to a colored badge.
export const ACCOUNT_BRANDS: Record<string, AccountBrand> = {
  'Vietcombank (VCB)': { short: 'VCB', color: '#00693C', kind: 'Bank', logo: 'vcb.png' },
  BIDV: { short: 'BIDV', color: '#006B68', kind: 'Bank', logo: 'bidv.png' },
  VietinBank: { short: 'VTB', color: '#0D4DA1', kind: 'Bank', logo: 'icb.png' },
  Agribank: { short: 'AGR', color: '#AE1C3F', kind: 'Bank', logo: 'vba.png' },
  'MB Bank': { short: 'MB', color: '#141ED2', kind: 'Bank', logo: 'mb.png' },
  Techcombank: { short: 'TCB', color: '#E31837', kind: 'Bank', logo: 'tcb.png' },
  ACB: { short: 'ACB', color: '#1A4DA1', kind: 'Bank', logo: 'acb.png' },
  VPBank: { short: 'VPB', color: '#00884A', kind: 'Bank', logo: 'vpb.png' },
  Sacombank: { short: 'STB', color: '#0067AC', kind: 'Bank', logo: 'sacombank.png' },
  TPBank: { short: 'TPB', color: '#5E2D91', kind: 'Bank', logo: 'tpb.png' },
  HDBank: { short: 'HDB', color: '#D7141A', kind: 'Bank', logo: 'hdb.png' },
  VIB: { short: 'VIB', color: '#0066B3', kind: 'Bank', logo: 'vib.png' },
  SHB: { short: 'SHB', color: '#E0661B', kind: 'Bank', logo: 'shb.png' },
  MSB: { short: 'MSB', color: '#D21F26', kind: 'Bank', logo: 'msb.png' },
  OCB: { short: 'OCB', color: '#00884A', kind: 'Bank', logo: 'ocb.png' },
  SeABank: { short: 'SEA', color: '#C8102E', kind: 'Bank', logo: 'seab.png' },
  LPBank: { short: 'LPB', color: '#D9581E', kind: 'Bank', logo: 'lpbank.png' },
  Eximbank: { short: 'EIB', color: '#1B4F9C', kind: 'Bank', logo: 'eib.png' },
  MoMo: { short: 'momo', color: '#A50064', kind: 'E-wallet', logo: 'momo.png' },
  ZaloPay: { short: 'Zalo', color: '#0068FF', kind: 'E-wallet', logo: 'zalopay.png' },
  VNPay: { short: 'VNP', color: '#005BAA', kind: 'E-wallet', logo: 'vnpay.png' },
  ShopeePay: { short: 'SPay', color: '#D9431F', kind: 'E-wallet', logo: 'shopeepay.png' },
}

export const ACCOUNT_GROUPS: { label: string; accounts: readonly string[] }[] = [
  { label: 'Cash', accounts: ['Cash'] },
  { label: 'Banks', accounts: INCOME_ACCOUNTS.banks },
  { label: 'E-wallets', accounts: INCOME_ACCOUNTS.wallets },
]

export const accountLabel = (name: string) => name.replace(/\s*\([^)]*\)$/, '')
export const accountKind = (name: string) => name === 'Cash' ? 'In hand' : name === GOLD_ACCOUNT ? 'Holdings' : ACCOUNT_BRANDS[name]?.kind ?? 'Account'
