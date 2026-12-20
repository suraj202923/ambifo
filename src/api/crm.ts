const DEFAULT_CRM_API_BASE = import.meta.env.PROD ? 'https://crm.ambifo.com' : ''
const CRM_API_BASE = (import.meta.env.VITE_CRM_API_URL || DEFAULT_CRM_API_BASE).replace(/\/$/, '')

export const MAX_RESUME_BYTES = 5 * 1024 * 1024

const RESUME_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]
const RESUME_FILE_EXTENSION = /\.(pdf|doc|docx)$/i

export interface CrmResponse {
  ok: boolean
  message: string
  lead_id: number
  created: boolean
  source: string
  form: string
}

export interface ContactLead {
  name: string
  email: string
  message: string
  phone?: string
  company?: string
  city?: string
  subject?: string
}

export interface NewsletterLead {
  email: string
  name?: string
  interests?: string
  consent?: boolean
}

export interface CareerLead {
  full_name: string
  email: string
  phone?: string
  city?: string
  position?: string
  department?: string
  experience_years?: number | string
  current_company?: string
  linkedin_url?: string
  portfolio_url?: string
  cover_letter?: string
  message?: string
  consent?: string | boolean
  resume?: File
}

class CrmApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'CrmApiError'
    this.status = status
  }
}

export function getCrmErrorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : 'Something went wrong. Please try again.'
}

export function isValidResume(file: File): boolean {
  return RESUME_MIME_TYPES.includes(file.type) || RESUME_FILE_EXTENSION.test(file.name)
}

function compact<T extends object>(payload: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(payload).flatMap(([key, value]) => {
      if (value === undefined || value === null) return []
      if (typeof value === 'string') {
        const trimmed = value.trim()
        return trimmed ? [[key, trimmed]] : []
      }
      return value === '' ? [] : [[key, value]]
    }),
  ) as Partial<T>
}

function readError(data: unknown, status: number): string {
  if (status === 429) return 'Too many submissions. Please try again in a minute.'
  if (data && typeof data === 'object') {
    const body = data as Record<string, unknown>
    if (typeof body.error === 'string' && body.error) return body.error
    if (typeof body.message === 'string' && body.message) return body.message
    if (typeof body.detail === 'string' && body.detail) return body.detail
    if (Array.isArray(body.detail)) {
      const messages = body.detail
        .map((item) => (item && typeof item === 'object' && 'msg' in item && typeof item.msg === 'string' ? item.msg : ''))
        .filter(Boolean)
      if (messages.length > 0) return messages.join(', ')
    }
  }
  return 'Submission failed. Please try again.'
}

async function parseResponse(response: Response): Promise<CrmResponse> {
  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) throw new CrmApiError(readError(data, response.status), response.status)
  return data as CrmResponse
}

async function post(path: string, body: BodyInit, headers?: HeadersInit): Promise<CrmResponse> {
  try {
    const response = await fetch(`${CRM_API_BASE}${path}`, { method: 'POST', headers, body })
    return await parseResponse(response)
  } catch (error) {
    if (error instanceof CrmApiError) throw error
    throw new CrmApiError('Network error. Please check your connection and try again.', 0)
  }
}

export function submitContact(payload: ContactLead): Promise<CrmResponse> {
  return post('/api/public/web-leads/contact', JSON.stringify(compact(payload)), { 'Content-Type': 'application/json' })
}

export function submitNewsletter(payload: NewsletterLead): Promise<CrmResponse> {
  return post('/api/public/web-leads/newsletter', JSON.stringify(compact(payload)), { 'Content-Type': 'application/json' })
}

export function submitCareer(payload: CareerLead): Promise<CrmResponse> {
  const form = new FormData()
  const fields: Array<[string, string | number | boolean | File | undefined]> = [
    ['full_name', payload.full_name],
    ['email', payload.email],
    ['phone', payload.phone],
    ['city', payload.city],
    ['position', payload.position],
    ['department', payload.department],
    ['experience_years', payload.experience_years],
    ['current_company', payload.current_company],
    ['linkedin_url', payload.linkedin_url],
    ['portfolio_url', payload.portfolio_url],
    ['cover_letter', payload.cover_letter],
    ['message', payload.message],
    ['consent', payload.consent],
    ['resume', payload.resume],
  ]

  fields.forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    form.append(key, value instanceof Blob ? value : String(value))
  })

  return post('/api/public/web-leads/career', form)
}
