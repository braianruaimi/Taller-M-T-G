export type PaymentMethod = 'Efectivo' | 'Transferencia' | 'Tarjeta de crédito' | 'Tarjeta de débito'
export const paymentMethods: PaymentMethod[] = ['Efectivo', 'Transferencia', 'Tarjeta de crédito', 'Tarjeta de débito']
export type RepairStage = 'ingresado' | 'en_reparacion' | 'listo'
export const repairStages: { value: RepairStage; label: string }[] = [
  { value: 'ingresado', label: 'Ingresado' },
  { value: 'en_reparacion', label: 'En reparación' },
  { value: 'listo', label: 'Listo' },
]
export interface Payment { id: string; date: string; amount: number; method: PaymentMethod | '' }

export interface VehicleOrder {
  id: string
  enteredBy: string
  repairBy?: string
  quoteId?: string
  customer: string
  dni: string
  phone: string
  brand: string
  model: string
  plate: string
  repair: string
  entryDate: string
  expectedDate: string
  price: number
  paymentMethod: PaymentMethod | ''
  status: 'pending' | 'delivered'
  paidDate: string | null
  legacyPaid: number
  repairStage?: RepairStage
  payments?: Payment[]
}

export type QuoteStatus = 'pending' | 'sent' | 'accepted' | 'rejected'
export const quoteStatuses: { value: QuoteStatus; label: string }[] = [
  { value: 'pending', label: 'Pendiente' },
  { value: 'sent', label: 'Enviado' },
  { value: 'accepted', label: 'Aceptado' },
  { value: 'rejected', label: 'Rechazado' },
]
export const workshopPeople = ['Seba Gonzales (Dueño)', 'Maxi Hernandez (Empleado)', 'Emi Hernandez (Empleado)']

export interface QuotePart { id: string; description: string; quantity: number; unitPrice: number }
export interface QuoteStatusChange { status: QuoteStatus; changedAt: string }
export interface VehicleQuote {
  id: string
  status?: QuoteStatus
  statusHistory?: QuoteStatusChange[]
  partItems?: QuotePart[]
  customer: string
  phone: string
  plate: string
  brand: string
  model: string
  problem: string
  parts: string
  partsCost: number
  laborCost: number
}

export interface Appointment {
  id: string
  customer: string
  phone: string
  brand: string
  model: string
  plate: string
  reason: string
  date: string
  time: string
  status: 'scheduled' | 'completed' | 'cancelled'
}

export interface WorkshopData {
  version: 1
  orders: VehicleOrder[]
  quotes: VehicleQuote[]
  appointments: Appointment[]
}

const KEY = 'taller-mtg-v1'
const LEGACY_KEY = 'autotaller-pro-v1'
const isoDate = /^\d{4}-\d{2}-\d{2}$/
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isString = (value: unknown): value is string => typeof value === 'string'
const validDate = (value: unknown): value is string => {
  if (!isString(value) || !isoDate.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function formatDate(date: string | null): string {
  if (!date) return 'Sin registrar'
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year}`
}

export const formatMoney = (value: number): string =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(value)

export const roundMoney = (amount: number): number => Math.round((amount + Number.EPSILON) * 100) / 100
export function getQuoteParts(quote: VehicleQuote): QuotePart[] {
  if (quote.partItems) return quote.partItems
  if (!quote.parts && quote.partsCost === 0) return []
  return [{ id: 'legacy', description: quote.parts || 'Repuestos sin detalle', quantity: 1, unitPrice: quote.partsCost }]
}
export const quotePartTotal = (part: QuotePart): number => roundMoney(part.quantity * part.unitPrice)
export const quotePartsTotal = (parts: QuotePart[]): number => roundMoney(parts.reduce((sum, part) => sum + quotePartTotal(part), 0))
export const formatQuoteParts = (quote: VehicleQuote): string => getQuoteParts(quote).map((part) =>
  `${part.description} · ${part.quantity} x ${formatMoney(part.unitPrice)} = ${formatMoney(quotePartTotal(part))}`
).join('\n')
export function getPayments(order: VehicleOrder): Payment[] {
  if (order.payments) return order.payments
  if (order.status === 'delivered' && order.paidDate && order.price > order.legacyPaid) {
    return [{ id: `migrado-${order.id}`, date: order.paidDate, amount: roundMoney(order.price - order.legacyPaid), method: order.paymentMethod }]
  }
  return []
}
export const paidTotal = (order: VehicleOrder): number => roundMoney(order.legacyPaid + getPayments(order).reduce((sum, payment) => sum + payment.amount, 0))
export const balance = (order: VehicleOrder): number => Math.max(0, roundMoney(order.price - paidTotal(order)))
export const normalizePlate = (plate: string): string => plate.toUpperCase().replace(/[^A-Z0-9]/g, '')
export function orderPayments(orders: VehicleOrder[]) {
  return orders.flatMap((order) => getPayments(order).map((payment) => ({ order, payment })))
}

function isOrder(value: unknown): value is VehicleOrder {
  if (!isRecord(value)) return false
  const fields = ['id', 'enteredBy', 'customer', 'dni', 'phone', 'brand', 'model', 'plate', 'repair']
  return fields.every((field) => isString(value[field]))
    && (value.repairBy === undefined || isString(value.repairBy))
    && (value.quoteId === undefined || isString(value.quoteId))
    && validDate(value.entryDate) && (value.expectedDate === '' || validDate(value.expectedDate))
    && typeof value.price === 'number' && Number.isFinite(value.price) && value.price >= 0
    && (value.paymentMethod === '' || paymentMethods.some((method) => method === value.paymentMethod))
    && (value.status === 'pending' || value.status === 'delivered')
    && (value.paidDate === null || validDate(value.paidDate))
    && typeof value.legacyPaid === 'number' && Number.isFinite(value.legacyPaid) && value.legacyPaid >= 0 && value.legacyPaid <= value.price
    && (value.status !== 'pending' || value.paidDate === null)
    && (value.repairStage === undefined || repairStages.some((stage) => stage.value === value.repairStage))
    && (value.payments === undefined || (Array.isArray(value.payments) && value.payments.every((payment: unknown) =>
      isRecord(payment) && isString(payment.id) && validDate(payment.date) && typeof payment.amount === 'number'
      && Number.isFinite(payment.amount) && payment.amount > 0
      && (payment.method === '' || paymentMethods.some((method) => method === payment.method))
    ) && roundMoney(value.legacyPaid + value.payments.reduce((sum: number, payment: Payment) => sum + payment.amount, 0)) <= roundMoney(value.price)))
}

function isQuote(value: unknown): value is VehicleQuote {
  if (!isRecord(value)) return false
  const fields = ['id', 'customer', 'phone', 'plate', 'brand', 'model', 'problem', 'parts']
  return fields.every((field) => isString(value[field]))
    && (value.status === undefined || quoteStatuses.some((status) => status.value === value.status))
    && (value.statusHistory === undefined || (Array.isArray(value.statusHistory) && value.statusHistory.every((change: unknown) =>
      isRecord(change) && quoteStatuses.some((status) => status.value === change.status)
      && isString(change.changedAt) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(change.changedAt)
      && !Number.isNaN(Date.parse(change.changedAt)) && new Date(change.changedAt).toISOString() === change.changedAt)))
    && typeof value.partsCost === 'number' && Number.isFinite(value.partsCost) && value.partsCost >= 0
    && typeof value.laborCost === 'number' && Number.isFinite(value.laborCost) && value.laborCost >= 0
    && (value.partItems === undefined || (Array.isArray(value.partItems) && value.partItems.every((part: unknown) =>
      isRecord(part) && isString(part.id) && part.id.length > 0 && isString(part.description) && part.description.trim().length > 0
      && typeof part.quantity === 'number' && Number.isFinite(part.quantity) && part.quantity > 0
      && typeof part.unitPrice === 'number' && Number.isFinite(part.unitPrice) && part.unitPrice >= 0
      && Number.isFinite(part.quantity * part.unitPrice)
    ) && new Set(value.partItems.map((part: QuotePart) => part.id)).size === value.partItems.length
      && Number.isFinite(quotePartsTotal(value.partItems)) && quotePartsTotal(value.partItems) === roundMoney(value.partsCost)))
}

function isAppointment(value: unknown): value is Appointment {
  if (!isRecord(value)) return false
  const fields = ['id', 'customer', 'phone', 'brand', 'model', 'plate', 'reason']
  return fields.every((field) => isString(value[field]))
    && validDate(value.date) && isString(value.time) && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.time)
    && (value.status === 'scheduled' || value.status === 'completed' || value.status === 'cancelled')
}

export function parseBackup(value: unknown): WorkshopData {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.orders) || !value.orders.every(isOrder)) {
    throw new Error('El archivo no es un respaldo válido de Taller M-T-G.')
  }
  const ids = value.orders.map((order) => order.id)
  if (new Set(ids).size !== ids.length) throw new Error('El respaldo contiene órdenes duplicadas.')
  const quotes = value.quotes === undefined ? [] : value.quotes
  if (!Array.isArray(quotes) || !quotes.every(isQuote)) {
    throw new Error('El respaldo contiene presupuestos inválidos.')
  }
  const quoteIds = quotes.map((quote) => quote.id)
  if (new Set(quoteIds).size !== quoteIds.length) throw new Error('El respaldo contiene presupuestos duplicados.')
  const appointments = value.appointments === undefined ? [] : value.appointments
  if (!Array.isArray(appointments) || !appointments.every(isAppointment)) throw new Error('El respaldo contiene turnos inválidos.')
  const appointmentIds = appointments.map((appointment) => appointment.id)
  if (new Set(appointmentIds).size !== appointmentIds.length) throw new Error('El respaldo contiene turnos duplicados.')
  return { version: 1, orders: value.orders, quotes, appointments }
}

function migrateLegacy(value: unknown): WorkshopData {
  if (!isRecord(value) || !Array.isArray(value.orders)) throw new Error('No se pudieron leer las órdenes de la versión anterior.')
  const orders = value.orders.map((item, index): VehicleOrder => {
    if (!isRecord(item) || !isString(item.customer) || !isString(item.car) || !isString(item.service) || !validDate(item.created) || typeof item.amount !== 'number' || !Number.isFinite(item.amount)) {
      throw new Error(`La orden anterior número ${index + 1} tiene datos inválidos. Exportá el respaldo antes de continuar.`)
    }
    return {
      id: isString(item.id) ? item.id : `ANT-${index + 1}`,
      enteredBy: '', customer: item.customer, dni: '', phone: isString(item.phone) ? item.phone : '',
      brand: item.car, model: '', plate: isString(item.plate) ? item.plate : '', repair: item.service,
      entryDate: item.created, expectedDate: '', price: Math.max(0, item.amount),
      paymentMethod: '', status: item.stage === 'entregado_cobrado' ? 'delivered' : 'pending',
      paidDate: null, legacyPaid: typeof item.paid === 'number' && Number.isFinite(item.paid) ? Math.max(0, item.paid) : 0,
    }
  })
  return parseBackup({ version: 1, orders })
}

export class StorageService {
  static load(): { data: WorkshopData; migrated: boolean } {
    const saved = localStorage.getItem(KEY)
    if (saved !== null) return { data: parseBackup(JSON.parse(saved) as unknown), migrated: false }
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy !== null) {
      const data = migrateLegacy(JSON.parse(legacy) as unknown)
      this.save(data)
      return { data, migrated: true }
    }
    return { data: { version: 1, orders: [], quotes: [], appointments: [] }, migrated: false }
  }

  static save(data: WorkshopData): void {
    localStorage.setItem(KEY, JSON.stringify(parseBackup(data)))
  }

  static download(data: WorkshopData): void {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `taller-mtg-respaldo-${localDate()}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export function monthlyOrders(orders: VehicleOrder[], month: string): VehicleOrder[] {
  return orders.filter((order) => order.status === 'delivered' && order.paidDate?.startsWith(`${month}-`))
}
