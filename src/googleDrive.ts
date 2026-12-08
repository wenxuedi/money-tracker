export type DriveTransaction = {
  id: string
  type: 'income' | 'expense'
  category: string
  amount: number
  date: string
  note: string
  incomeSource?: string
  paymentAccount?: string
}

export type DriveBudgetLimits = Record<string, number>

type GoogleTokenResponse = {
  access_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

type GoogleTokenClient = {
  requestAccessToken: (options?: { prompt?: string }) => void
}

type GoogleIdentity = {
  accounts: {
    oauth2: {
      initTokenClient: (options: {
        client_id: string
        scope: string
        callback: (response: GoogleTokenResponse) => void
        error_callback: (error: { type?: string }) => void
      }) => GoogleTokenClient
      revoke: (token: string, callback?: () => void) => void
    }
  }
}

declare global {
  interface Window {
    google?: GoogleIdentity
  }
}

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata openid email profile'
const BACKUP_NAME = 'giay-bac-data.json'
const IDENTITY_SCRIPT = 'https://accounts.google.com/gsi/client'
const SESSION_TOKEN_KEY = 'money-tracker-drive-session-v1'

let accessToken = ''
let backupFileId = ''
let identityScriptPromise: Promise<void> | undefined

const readSessionToken = () => {
  try {
    const saved = sessionStorage.getItem(SESSION_TOKEN_KEY)
    if (!saved) return ''
    const session = JSON.parse(saved) as { accessToken?: unknown; expiresAt?: unknown }
    if (typeof session.accessToken === 'string'
      && typeof session.expiresAt === 'number'
      && session.expiresAt > Date.now() + 30_000) return session.accessToken
    sessionStorage.removeItem(SESSION_TOKEN_KEY)
  } catch {
      try { sessionStorage.removeItem(SESSION_TOKEN_KEY) } catch { return '' }
  }
  return ''
}

const cacheSessionToken = (token: string, expiresIn: number) => {
  accessToken = token
  try {
    sessionStorage.setItem(SESSION_TOKEN_KEY, JSON.stringify({
      accessToken: token,
      expiresAt: Date.now() + Math.max(60, expiresIn) * 1000,
    }))
  } catch { /* Keep the token in memory if session storage is unavailable. */ }
}

const clearAccessToken = () => {
  accessToken = ''
    try { sessionStorage.removeItem(SESSION_TOKEN_KEY) } catch { return }
}

const isTransaction = (value: unknown): value is DriveTransaction => {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<DriveTransaction>
  return typeof item.id === 'string'
    && (item.type === 'income' || item.type === 'expense')
    && typeof item.category === 'string'
    && typeof item.amount === 'number'
    && Number.isFinite(item.amount)
    && item.amount > 0
    && typeof item.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
    && typeof item.note === 'string'
    && (item.incomeSource === undefined || typeof item.incomeSource === 'string')
    && (item.paymentAccount === undefined || typeof item.paymentAccount === 'string')
}

const ensureIdentityScript = async () => {
  if (window.google?.accounts.oauth2) return
  if (!identityScriptPromise) {
    identityScriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${IDENTITY_SCRIPT}"]`)
      const script = existing ?? document.createElement('script')
      const onLoad = () => resolve()
      const onError = () => reject(new Error('Google Identity Services could not be loaded.'))
      script.addEventListener('load', onLoad, { once: true })
      script.addEventListener('error', onError, { once: true })
      if (!existing) {
        script.src = IDENTITY_SCRIPT
        script.async = true
        script.defer = true
        document.head.appendChild(script)
      }
      if (window.google?.accounts.oauth2) resolve()
    }).catch((error: unknown) => {
      identityScriptPromise = undefined
      throw error
    })
  }
  await identityScriptPromise
}

const requestAccessToken = async (clientId: string, prompt: 'none' | 'select_account') => {
  await ensureIdentityScript()
    return new Promise<{ accessToken: string; expiresIn: number }>((resolve, reject) => {
    const tokenClient = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description ?? 'Google did not grant access to Drive.'))
          return
        }
          resolve({ accessToken: response.access_token, expiresIn: response.expires_in ?? 3600 })
      },
      error_callback: (error) => reject(new Error(`Could not open the Google sign-in window (${error.type ?? 'unknown'}).`)),
    })
    tokenClient.requestAccessToken({ prompt })
  })
}

const driveFetch = async (url: string, init: RequestInit = {}) => {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...init.headers,
    },
  })
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`Google Drive returned error ${response.status}${detail ? `: ${detail}` : ''}`)
  }
  return response
}

const findBackupFile = async () => {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name='${BACKUP_NAME}' and trashed=false`,
    pageSize: '1',
    fields: 'files(id,name)',
  })
  const response = await driveFetch(`https://www.googleapis.com/drive/v3/files?${params}`)
  const result = await response.json() as { files?: Array<{ id: string }> }
  return result.files?.[0]?.id ?? ''
}

export const connectGoogleDrive = async (clientId: string, allowedEmail: string, prompt: 'none' | 'select_account' = 'select_account') => {
  const cachedToken = readSessionToken()
  if (cachedToken) accessToken = cachedToken
  else {
    const token = await requestAccessToken(clientId, prompt)
    cacheSessionToken(token.accessToken, token.expiresIn)
  }
  try {
    const identityResponse = await driveFetch('https://www.googleapis.com/oauth2/v3/userinfo')
    const identity = await identityResponse.json() as { email?: string; name?: string; email_verified?: boolean; picture?: string }
    const email = identity.email?.toLocaleLowerCase('en-US') ?? ''
    if (!identity.email_verified || !email || email !== allowedEmail.toLocaleLowerCase('en-US')) {
      throw new Error('This Google account is not in the application allowlist.')
    }

    backupFileId = await findBackupFile()
    let transactions: DriveTransaction[] = []
    let budgetLimits: DriveBudgetLimits = {}
    let gold: unknown[] = []
    let goldLocalProducts: unknown = null
    if (backupFileId) {
      const response = await driveFetch(`https://www.googleapis.com/drive/v3/files/${backupFileId}?alt=media`)
      const backup: unknown = await response.json()
      if (!backup || typeof backup !== 'object' || !Array.isArray((backup as { transactions?: unknown }).transactions)) {
        throw new Error('The backup data in Drive is not formatted correctly.')
      }
      const candidate = (backup as { transactions: unknown[] }).transactions
      if (!candidate.every(isTransaction)) throw new Error('The Drive backup contains an invalid transaction.')
      transactions = candidate.filter((item) => !item.id.startsWith('seed-'))
      const savedGold = (backup as { gold?: unknown }).gold
      if (Array.isArray(savedGold)) gold = savedGold
      goldLocalProducts = (backup as { goldLocalProducts?: unknown }).goldLocalProducts ?? null
      const savedLimits = (backup as { budgetLimits?: unknown }).budgetLimits
      if (savedLimits && typeof savedLimits === 'object' && !Array.isArray(savedLimits)) {
        budgetLimits = Object.fromEntries(Object.entries(savedLimits)
          .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0))
      }
    }
    const picture = identity.picture?.startsWith('https://') ? identity.picture : ''
    return { email: identity.email!, name: identity.name?.trim() || 'Google Account', picture, transactions, budgetLimits, gold, goldLocalProducts }
  } catch (error) {
    window.google?.accounts.oauth2.revoke(accessToken)
    clearAccessToken()
    backupFileId = ''
    throw error
  }
}

export const saveTransactionsToDrive = async (transactions: DriveTransaction[], budgetLimits: DriveBudgetLimits, gold: unknown[], goldLocalProducts: unknown[]) => {
  if (!accessToken) throw new Error('You are not connected to Google Drive.')
  const backup = JSON.stringify({
    format: 'giay-bac-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    transactions,
    budgetLimits,
    gold,
    goldLocalProducts,
  })

  if (!backupFileId) {
    const response = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: BACKUP_NAME,
        mimeType: 'application/json',
        parents: ['appDataFolder'],
      }),
    })
    const created = await response.json() as { id?: string }
    if (!created.id) throw new Error('Could not create the data file in Google Drive.')
    backupFileId = created.id
  }

  await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${backupFileId}?uploadType=media`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: backup,
  })
}

export const disconnectGoogleDrive = () => {
  if (accessToken) window.google?.accounts.oauth2.revoke(accessToken)
  clearAccessToken()
  backupFileId = ''
}