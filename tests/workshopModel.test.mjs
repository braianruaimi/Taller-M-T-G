import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const source = await readFile(new URL('../src/workshopModel.ts', import.meta.url), 'utf8')
const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { parseBackup, StorageService, getQuoteParts, quotePartsTotal } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)

const quote = {
  id: 'quote-1', customer: 'Cliente', phone: '2211234567', plate: 'AA123BB',
  brand: 'Ford', model: 'Fiesta', problem: 'Frenos', parts: 'Pastillas',
  partsCost: 120, laborCost: 80, status: 'accepted',
}
const order = {
  id: 'order-1', enteredBy: 'Seba', repairBy: 'Maxi', quoteId: quote.id,
  customer: quote.customer, dni: '12345678', phone: quote.phone, brand: quote.brand,
  model: quote.model, plate: quote.plate, repair: quote.problem,
  entryDate: '2026-11-23', expectedDate: '2026-11-23', price: 200,
  paymentMethod: 'Efectivo', status: 'pending', paidDate: null, legacyPaid: 0,
}

test('preserves quote status, converted order link and repairer through storage', () => {
  const storage = new Map()
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  }
  const data = { version: 1, orders: [order], quotes: [quote], appointments: [] }
  StorageService.save(data)
  assert.deepEqual(StorageService.load().data, data)
  delete globalThis.localStorage
})

test('accepts earlier backups without quote states or repairers', () => {
  const oldQuote = { ...quote }
  const oldOrder = { ...order }
  delete oldQuote.status
  delete oldOrder.repairBy
  delete oldOrder.quoteId
  assert.deepEqual(parseBackup({ version: 1, orders: [oldOrder] }), { version: 1, orders: [oldOrder], quotes: [], appointments: [] })
  assert.deepEqual(parseBackup({ version: 1, orders: [oldOrder], quotes: [oldQuote] }).quotes, [oldQuote])
})

test('preserves legacy part details and calculates item subtotals', () => {
  assert.deepEqual(getQuoteParts(quote), [{ id: 'legacy', description: 'Pastillas', quantity: 1, unitPrice: 120 }])
  const items = [{ id: 'a', description: 'Filtro', quantity: 2, unitPrice: 15.5 }, { id: 'b', description: 'Aceite', quantity: 1.5, unitPrice: 10 }]
  assert.equal(quotePartsTotal(items), 46)
  const updated = { ...quote, partItems: items, partsCost: 46 }
  assert.deepEqual(parseBackup({ version: 1, orders: [], quotes: [updated] }).quotes[0].partItems, items)
  assert.throws(() => parseBackup({ version: 1, orders: [], quotes: [{ ...updated, partsCost: 1 }] }))
})

test('retains and validates appointments and quote status history', () => {
  const appointment = { id: 'a1', customer: 'Cliente', phone: '123', brand: 'Ford', model: 'Fiesta', plate: '', reason: 'Frenos', date: '2026-11-23', time: '09:30', status: 'scheduled' }
  const statusHistory = [{ status: 'sent', changedAt: '2026-11-23T12:30:00.000Z' }]
  const backup = { version: 1, orders: [], quotes: [{ ...quote, statusHistory }], appointments: [appointment] }
  assert.deepEqual(parseBackup(backup), backup)
  assert.throws(() => parseBackup({ ...backup, appointments: [{ ...appointment, date: '2026-02-30' }] }))
  assert.throws(() => parseBackup({ ...backup, appointments: [appointment, appointment] }))
  assert.throws(() => parseBackup({ ...backup, quotes: [{ ...quote, statusHistory: [{ status: 'sent', changedAt: 'not-a-date' }] }] }))
})

test('rejects invalid quote statuses and malformed order attribution', () => {
  assert.throws(() => parseBackup({ version: 1, orders: [], quotes: [{ ...quote, status: 'unknown' }] }))
  assert.throws(() => parseBackup({ version: 1, orders: [{ ...order, repairBy: 42 }], quotes: [] }))
  assert.throws(() => parseBackup({ version: 1, orders: [{ ...order, quoteId: null }], quotes: [] }))
})
