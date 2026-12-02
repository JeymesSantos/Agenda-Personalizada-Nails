export type ServiceOption = {
  id: string
  title: string
  durationMin: number
  bufferMin: number
  priceCents: number
  visible: boolean
}

export type ClientHit = {
  id: string
  name: string
  whatsapp: string | null
  registered: boolean
}

export type BookingOption = {
  key: string
  serviceId: string
  templateId?: string
  title: string
  serviceTitle: string
  durationMin: number
  bufferMin: number
  priceCents: number
  description: string
  photoUrl: string | null
  photoPosition?: string
}
