import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, ReactNode } from 'react'
import { ArrowDownToLine, ArrowRight, CalendarDays, CarFront, Check, CheckCircle2, ClipboardList, CreditCard, FileDown, FileJson2, FileText, LayoutDashboard, Menu, Plus, Search, Send, ShieldAlert, Wallet, Wrench, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { balance, formatDate, formatMoney, formatQuoteParts, getPayments, getQuoteParts, localDate, monthlyOrders, normalizePlate, orderPayments, paidTotal, parseBackup, paymentMethods, quotePartTotal, quotePartsTotal, quoteStatuses, repairStages, roundMoney, StorageService, workshopPeople } from './workshopModel'
import type { Appointment, Payment, PaymentMethod, QuotePart, QuoteStatus, RepairStage, VehicleOrder, VehicleQuote, WorkshopData } from './workshopModel'
import { createQuotePdf, createReceipt, downloadQuotePdf, downloadReceipt } from './workshopPdf'

type Page = 'dashboard' | 'orders' | 'deliveries' | 'quotes' | 'agenda' | 'income'
type OrderDraft = Omit<VehicleOrder, 'id' | 'status' | 'paidDate' | 'legacyPaid' | 'price' | 'payments' | 'repairStage'> & { price: string }

const navigation: { id: Page; label: string; icon: LucideIcon }[] = [
  { id: 'dashboard', label: 'Inicio', icon: LayoutDashboard },
  { id: 'orders', label: 'Vehículos ingresados', icon: ClipboardList },
  { id: 'deliveries', label: 'A entregar', icon: CarFront },
  { id: 'quotes', label: 'Presupuestos', icon: FileText },
  { id: 'agenda', label: 'Agenda de turnos', icon: CalendarDays },
  { id: 'income', label: 'Ingresos mensuales', icon: Wallet },
]

const inputClass = 'mt-2 min-w-0 w-full max-w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-3 text-sm text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-red-500 focus:ring-1 focus:ring-red-500'
const secondaryClass = 'inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800'
const primaryClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-red-950/40 hover:bg-red-500'
const backupDateKey = 'taller-mtg-last-backup'

function App() {
  const [loaded] = useState(() => {
    try { return { ...StorageService.load(), error: '' } }
    catch (error) {
      console.error('Error al cargar los datos:', error)
      return { data: { version: 1 as const, orders: [], quotes: [], appointments: [] }, migrated: false, error: 'No se pudieron leer los datos guardados. No se modificaron; importá un respaldo válido o revisá el almacenamiento del navegador.' }
    }
  })
  const [data, setData] = useState<WorkshopData>(loaded.data)
  const [page, setPage] = useState<Page>('dashboard')
  const [formOrder, setFormOrder] = useState<VehicleOrder | 'new' | null>(null)
  const [conversionQuote, setConversionQuote] = useState<VehicleQuote | null>(null)
  const [formQuote, setFormQuote] = useState<VehicleQuote | 'new' | null>(null)
  const [formAppointment, setFormAppointment] = useState<Appointment | 'new' | null>(null)
  const [assignOrder, setAssignOrder] = useState<VehicleOrder | null>(null)
  const [receipt, setReceipt] = useState<VehicleOrder | null>(null)
  const [delivery, setDelivery] = useState<VehicleOrder | null>(null)
  const [paymentOrder, setPaymentOrder] = useState<VehicleOrder | null>(null)
  const [historyOrder, setHistoryOrder] = useState<VehicleOrder | null>(null)
  const [query, setQuery] = useState('')
  const [repairFilter, setRepairFilter] = useState('')
  const [orderStatusFilter, setOrderStatusFilter] = useState('')
  const [quoteStatusFilter, setQuoteStatusFilter] = useState('')
  const [month, setMonth] = useState(localDate().slice(0, 7))
  const [message, setMessage] = useState('')
  const [error, setError] = useState(loaded.error)
  const [storageLocked, setStorageLocked] = useState(Boolean(loaded.error))
  const [mobileMenu, setMobileMenu] = useState(false)
  const [backupInfo] = useState(() => {
    try { return { last: Number(localStorage.getItem(backupDateKey)) || 0, error: false } }
    catch (readError) { console.error('Error al leer la fecha del respaldo:', readError); return { last: 0, error: true } }
  })
  const [lastBackup, setLastBackup] = useState(backupInfo.last)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(timer)
  }, [])
  const fileInput = useRef<HTMLInputElement>(null)
  const pending = useMemo(() => data.orders.filter((order) => order.status === 'pending'), [data.orders])
  const paidThisMonth = useMemo(() => monthlyOrders(data.orders, month), [data.orders, month])
  const totalMonth = orderPayments(data.orders).filter(({ payment }) => payment.date.startsWith(`${month}-`)).reduce((sum, { payment }) => sum + payment.amount, 0)

  const persist = (next: WorkshopData, success: string): boolean => {
    if (storageLocked) {
      setError('Los datos guardados no se pudieron leer. Importá un respaldo válido antes de registrar cambios.')
      return false
    }
    try {
      StorageService.save(next)
      setData(next)
      setError('')
      setMessage(success)
      return true
    } catch (saveError) {
      console.error('Error al guardar:', saveError)
      setError('No se pudieron guardar los cambios. Revisá el espacio disponible o importá un respaldo válido.')
      return false
    }
  }
  const saveOrder = (order: VehicleOrder) => {
    if (conversionQuote && data.orders.some((item) => item.quoteId === conversionQuote.id)) {
      setError('Este presupuesto ya fue convertido en un ingreso.')
      return
    }
    const exists = data.orders.some((item) => item.id === order.id)
    const savedOrder = conversionQuote ? { ...order, quoteId: conversionQuote.id } : order
    const orders = exists ? data.orders.map((item) => item.id === order.id ? savedOrder : item) : [savedOrder, ...data.orders]
    if (persist({ ...data, orders }, exists ? 'Vehículo actualizado correctamente.' : 'Vehículo ingresado correctamente.')) { setFormOrder(null); setConversionQuote(null) }
  }
  const exportBackup = () => {
    try {
      StorageService.download(data)
      try {
        const now = Date.now()
        localStorage.setItem(backupDateKey, String(now))
        setLastBackup(now)
        setNow(now)
        setMessage('Se inició la descarga del respaldo. Guardalo en un lugar seguro.')
      } catch (dateError) {
        console.error('Error al registrar la fecha del respaldo:', dateError)
        setError('Se inició la descarga, pero no se pudo guardar la fecha del respaldo. El recordatorio seguirá apareciendo.')
      }
    } catch (downloadError) {
      console.error('Error al descargar el respaldo:', downloadError)
      setError('No se pudo descargar el respaldo.')
    }
  }
  const saveQuote = (quote: VehicleQuote) => {
    const exists = data.quotes.some((item) => item.id === quote.id)
    const quotes = exists ? data.quotes.map((item) => item.id === quote.id ? quote : item) : [quote, ...data.quotes]
    if (persist({ ...data, quotes }, exists ? 'Presupuesto actualizado correctamente.' : 'Presupuesto guardado correctamente.')) setFormQuote(null)
  }
  const deleteQuote = (quote: VehicleQuote) => {
    if (!window.confirm(`¿Eliminar el presupuesto de ${quote.customer}? Esta acción no se puede deshacer.`)) return
    persist({ ...data, quotes: data.quotes.filter((item) => item.id !== quote.id) }, 'Presupuesto eliminado correctamente.')
  }
  const changeQuoteStatus = (quote: VehicleQuote, status: QuoteStatus) => {
    if ((quote.status ?? 'pending') === status) return
    const updated = { ...quote, status, statusHistory: [...(quote.statusHistory ?? []), { status, changedAt: new Date().toISOString() }] }
    persist({ ...data, quotes: data.quotes.map((item) => item.id === quote.id ? updated : item) }, 'Estado del presupuesto actualizado.')
  }
  const saveAppointment = (appointment: Appointment) => {
    const exists = data.appointments.some((item) => item.id === appointment.id)
    const appointments = exists ? data.appointments.map((item) => item.id === appointment.id ? appointment : item) : [appointment, ...data.appointments]
    if (persist({ ...data, appointments }, exists ? 'Turno actualizado correctamente.' : 'Turno guardado correctamente.')) setFormAppointment(null)
  }
  const changeAppointmentStatus = (appointment: Appointment, status: Appointment['status']) => {
    persist({ ...data, appointments: data.appointments.map((item) => item.id === appointment.id ? { ...item, status } : item) }, 'Estado del turno actualizado.')
  }
  const deleteAppointment = (appointment: Appointment) => {
    if (!window.confirm(`¿Eliminar el turno de ${appointment.customer}? Esta acción no se puede deshacer.`)) return
    persist({ ...data, appointments: data.appointments.filter((item) => item.id !== appointment.id) }, 'Turno eliminado correctamente.')
  }
  const assignRepair = (order: VehicleOrder, repairBy: string) => {
    if (persist({ ...data, orders: data.orders.map((item) => item.id === order.id ? { ...item, repairBy } : item) }, 'Responsable de reparación actualizado.')) setAssignOrder(null)
  }
  const downloadQuote = (quote: VehicleQuote) => {
    try { downloadQuotePdf(quote); setMessage('Se inició la descarga del presupuesto en PDF.'); return true }
    catch (pdfError) { console.error('Error al generar el presupuesto:', pdfError); setError('No se pudo generar el presupuesto en PDF.'); return false }
  }
  const shareQuote = async (quote: VehicleQuote) => {
    try {
      const file = new File([createQuotePdf(quote).output('blob')], `Taller-MTG-Presupuesto-${quote.id}.pdf`, { type: 'application/pdf' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Presupuesto Taller M-T-G', text: 'Presupuesto de reparación de Taller M-T-G' })
      } else {
        if (downloadQuote(quote)) setMessage('Se inició la descarga del PDF. Abrí WhatsApp y adjuntalo manualmente al chat del cliente.')
      }
    } catch (shareError) {
      if (shareError instanceof DOMException && shareError.name === 'AbortError') return
      console.error('Error al compartir presupuesto:', shareError)
      setError('No se pudo compartir el presupuesto. Probá descargarlo y adjuntarlo en WhatsApp.')
    }
  }
  const sendQuoteWhatsapp = (quote: VehicleQuote) => {
    const enteredPhone = quote.phone.replace(/\D/g, '')
    const phone = enteredPhone.startsWith('54') ? enteredPhone : enteredPhone.length === 10 ? `549${enteredPhone}` : ''
    if (!phone.startsWith('54') || phone.length < 12 || phone.length > 15) {
      setError('No se pudo identificar el número. Ingresá un número argentino de 10 dígitos o uno con código internacional (549...).')
      return
    }
    const text = `Hola ${quote.customer}, te enviamos el presupuesto de Taller M-T-G para tu ${quote.brand} ${quote.model}${quote.plate ? ` (${quote.plate})` : ''}.\n\nProblema: ${quote.problem}\nRepuestos:\n${formatQuoteParts(quote) || 'No especificados'}\nCosto de repuestos: ${formatMoney(quote.partsCost)}\nMano de obra: ${formatMoney(quote.laborCost)}\nTotal estimado: ${formatMoney(quote.partsCost + quote.laborCost)}.`
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
  }
  const confirmDelivery = (order: VehicleOrder) => {
    if (order.price <= 0 || balance(order) > 0) { setError('Registrá el saldo pendiente antes de confirmar la entrega.'); return }
    const updated: VehicleOrder = { ...order, status: 'delivered', paidDate: localDate(), payments: getPayments(order) }
    if (persist({ ...data, orders: data.orders.map((item) => item.id === order.id ? updated : item) }, 'Entrega registrada correctamente.')) setDelivery(null)
  }
  const changeRepairStage = (order: VehicleOrder, repairStage: RepairStage) => {
    persist({ ...data, orders: data.orders.map((item) => item.id === order.id ? { ...item, repairStage } : item) }, `Estado actualizado: ${repairStages.find((stage) => stage.value === repairStage)?.label}.`)
  }
  const addPayment = (order: VehicleOrder, payment: Payment) => {
    if (payment.amount <= 0 || payment.amount > balance(order)) { setError('El pago debe ser mayor a cero y no superar el saldo pendiente.'); return }
    const updated = { ...order, payments: [...getPayments(order), payment] }
    if (persist({ ...data, orders: data.orders.map((item) => item.id === order.id ? updated : item) }, 'Pago registrado correctamente.')) setPaymentOrder(null)
  }
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!window.confirm('Importar el respaldo reemplazará los datos actuales de Taller M-T-G. ¿Querés continuar?')) { event.target.value = ''; return }
    try {
      const backup = parseBackup(JSON.parse(await file.text()) as unknown)
      StorageService.save(backup)
      setData(backup)
      setStorageLocked(false)
      setError('')
      setMessage('Respaldo importado correctamente.')
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'No se pudo leer el respaldo.')
    }
    event.target.value = ''
  }
  const downloadPdf = async (order: VehicleOrder) => {
    try {
      downloadReceipt(order)
      setMessage('Se descargó el comprobante en PDF.')
    } catch (downloadError) {
      console.error('Error al generar PDF:', downloadError)
      setError('No se pudo generar el PDF. Intentá nuevamente.')
    }
  }
    const sharePdf = async (order: VehicleOrder) => {
      try {
        const file = new File([createReceipt(order).output('blob')], `Taller-MTG-${order.id}.pdf`, { type: 'application/pdf' })
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: 'Comprobante Taller M-T-G', text: 'Comprobante de reparación de Taller M-T-G' })
        } else {
          await downloadPdf(order)
          setMessage('PDF descargado. Abrí WhatsApp y adjuntalo manualmente al chat del cliente.')
        }
      } catch (shareError) {
        if (shareError instanceof DOMException && shareError.name === 'AbortError') return
        console.error('Error al compartir PDF:', shareError)
        setError('No se pudo compartir el PDF. Probá descargarlo y adjuntarlo en WhatsApp.')
      }
    }
    const whatsapp = (order: VehicleOrder, kind: 'quote' | 'ready' | 'update') => {
      if (kind === 'ready' && order.repairStage !== 'listo') {
        setError('Cambiá el estado a Listo antes de avisar al cliente.')
        return
      }
      const phone = order.phone.replace(/\D/g, '')
      if (!phone.startsWith('54') || phone.length < 12 || phone.length > 15) {
        setError('Para WhatsApp guardá el teléfono con código internacional, por ejemplo 54911XXXXXXXX.')
        return
      }
      const text = kind === 'quote'
        ? `Hola ${order.customer}, te enviamos el presupuesto de Taller M-T-G para tu ${order.brand} ${order.model}${order.plate ? ` (${order.plate})` : ''}.\nTrabajo: ${order.repair}\nTotal: ${formatMoney(order.price)}\nAbonado: ${formatMoney(paidTotal(order))}\nSaldo: ${formatMoney(balance(order))}.`
        : kind === 'ready'
          ? `Hola ${order.customer}, tu ${order.brand} ${order.model}${order.plate ? ` (${order.plate})` : ''} está listo para retirar en Taller M-T-G. Saldo pendiente: ${formatMoney(balance(order))}. ¡Te esperamos!`
          : `Hola ${order.customer}, te escribimos por tu ${order.brand} ${order.model}${order.plate ? ` (${order.plate})` : ''}. La fecha estimada de entrega es ${formatDate(order.expectedDate || null)} y el estado actual es ${repairStages.find((stage) => stage.value === (order.repairStage ?? 'ingresado'))?.label}. Si querés, coordinamos por acá una actualización. Taller M-T-G.`
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
    }
  const filtered = data.orders.filter((order) => `${order.customer} ${order.dni} ${order.phone} ${order.brand} ${order.model} ${order.plate} ${order.repair}`.toLocaleLowerCase('es-AR').includes(query.toLocaleLowerCase('es-AR'))
    && (!repairFilter || (repairFilter === '__unassigned' ? !order.repairBy : order.repairBy === repairFilter))
    && (!orderStatusFilter || (orderStatusFilter === 'delivered' ? order.status === 'delivered' : order.status === 'pending' && (order.repairStage ?? 'ingresado') === orderStatusFilter)))
  const filteredQuotes = data.quotes.filter((quote) => `${quote.customer} ${quote.phone} ${quote.brand} ${quote.model} ${quote.plate} ${quote.problem} ${formatQuoteParts(quote)}`.toLocaleLowerCase('es-AR').includes(query.toLocaleLowerCase('es-AR'))
    && (!quoteStatusFilter || (quote.status ?? 'pending') === quoteStatusFilter))

  return <div className="min-h-screen bg-zinc-950 text-zinc-100">
    {mobileMenu && <button className="fixed inset-0 z-30 bg-black/70 lg:hidden" onClick={() => setMobileMenu(false)} aria-label="Cerrar menú" />}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col overflow-y-auto overscroll-contain border-r border-zinc-800 bg-[#0c0c0e] transition-transform lg:translate-x-0 ${mobileMenu ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex items-center gap-2 border-b border-zinc-800 px-3 py-5"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600"><Wrench size={21} /></div><div><div className="text-lg font-bold tracking-tight">Taller <span className="text-red-500">M-T-G</span></div><div className="text-[10px] font-semibold tracking-widest text-zinc-400">GESTIÓN DE TALLER</div></div><button onClick={() => setMobileMenu(false)} className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center lg:hidden" aria-label="Cerrar menú"><X size={20} /></button></div>
      <div className="px-5 pb-2 pt-7 text-[10px] font-bold tracking-[.18em] text-zinc-400">MENÚ PRINCIPAL</div>
      <nav className="flex-1 space-y-1 px-3">{navigation.map((item) => <button key={item.id} onClick={() => { setPage(item.id); setMobileMenu(false); setQuery(''); setRepairFilter(''); setOrderStatusFilter(''); setQuoteStatusFilter('') }} className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm ${page === item.id ? 'bg-red-600/15 font-semibold text-red-400' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'}`}><item.icon size={18} />{item.label}{item.id === 'deliveries' && <span className="ml-auto rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300">{pending.length}</span>}</button>)}</nav>
      <div className="border-t border-zinc-800 p-4"><div className="mb-3 text-xs text-zinc-400">Tus datos se guardan en este navegador.</div><div className="flex gap-2"><button disabled={storageLocked} onClick={exportBackup} className={`${secondaryClass} flex-1 px-2 text-xs disabled:cursor-not-allowed disabled:opacity-40`}><ArrowDownToLine size={14} /> Exportar</button><button onClick={() => fileInput.current?.click()} className={`${secondaryClass} flex-1 px-2 text-xs`}><FileJson2 size={14} /> Importar</button><input ref={fileInput} type="file" accept=".json,application/json" onChange={importFile} className="hidden" /></div></div>
    </aside>
    <div className="lg:pl-64">
      <header className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950/95 px-5 py-2 backdrop-blur md:px-8"><div className="flex min-w-0 items-center gap-3"><button onClick={() => setMobileMenu(true)} className="flex h-11 w-11 shrink-0 items-center justify-center lg:hidden" aria-label="Abrir menú"><Menu size={21} /></button><span className="hidden text-sm text-zinc-400 xl:inline">Taller M-T-G <span className="mx-2 text-zinc-600">/</span> <span className="font-medium text-zinc-100">{navigation.find((item) => item.id === page)?.label}</span></span></div><VehicleQuickSearch orders={data.orders} onSelect={setHistoryOrder} /><span className="hidden text-xs capitalize text-zinc-400 sm:inline">{new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}</span></header>
      <main className="mx-auto max-w-[1400px] px-5 py-8 md:px-8">
        {error && <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-red-800 bg-red-950/40 p-4 text-sm text-red-200"><ShieldAlert size={18} className="shrink-0" /><span className="flex-1">{error}</span><button onClick={() => setError('')} aria-label="Cerrar aviso"><X size={16} /></button></div>}
        {message && <div role="status" className="mb-5 flex items-center gap-3 rounded-xl border border-zinc-700 bg-zinc-900 p-4 text-sm text-zinc-100"><CheckCircle2 size={18} className="text-emerald-400" /><span className="flex-1">{message}</span><button onClick={() => setMessage('')} aria-label="Cerrar aviso"><X size={16} /></button></div>}
        {!storageLocked && (data.orders.length > 0 || data.quotes.length > 0 || data.appointments.length > 0) && (!lastBackup || now - lastBackup >= 7 * 86400000 || lastBackup > now) && <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-amber-800/60 bg-amber-950/20 p-4 text-sm text-amber-200"><span className="flex-1">Recordá exportar un respaldo: los datos solo están en este navegador.{backupInfo.error ? ' No se pudo leer la fecha del último respaldo.' : ''}</span><button onClick={exportBackup} className={secondaryClass}><ArrowDownToLine size={14} /> Exportar respaldo</button></div>}
        {loaded.migrated && data.orders.some((order) => !order.enteredBy) && <div className="mb-5 rounded-xl border border-amber-800/60 bg-amber-950/20 p-4 text-sm leading-6 text-amber-200">Se recuperaron órdenes guardadas en la versión anterior. Revisá sus datos faltantes; los cobros sin fecha no se suman a ningún mes. Los datos originales permanecen en este navegador.</div>}
        {page === 'dashboard' && <><AppointmentAlerts appointments={data.appointments} now={now} onOpen={() => setPage('agenda')} /><Dashboard orders={data.orders} pending={pending} setPage={setPage} openNew={() => setFormOrder('new')} onReceipt={setReceipt} onEdit={setFormOrder} onAssign={setAssignOrder} onDeliver={setDelivery} onPayment={setPaymentOrder} onHistory={setHistoryOrder} onStage={changeRepairStage} onWhatsapp={whatsapp} /></>}
        {page === 'orders' && <><PageHeader eyebrow="REGISTRO DE REPARACIONES" title="Vehículos ingresados" description="Consultá los trabajos registrados y descargá sus comprobantes." action={<button onClick={() => setFormOrder('new')} className={primaryClass}><Plus size={17} /> Cargar vehículo</button>} /><SearchBox value={query} onChange={setQuery} /><OrderFilters orders={data.orders} responsible={repairFilter} setResponsible={setRepairFilter} status={orderStatusFilter} setStatus={setOrderStatusFilter} /><OrderList orders={filtered} onEdit={setFormOrder} onAssign={setAssignOrder} onReceipt={setReceipt} onDeliver={setDelivery} onPayment={setPaymentOrder} onHistory={setHistoryOrder} onStage={changeRepairStage} onWhatsapp={whatsapp} empty="No hay vehículos que coincidan con los filtros." /></>}
        {page === 'deliveries' && <><PageHeader eyebrow="SEGUIMIENTO DE REPARACIONES" title="A entregar" description="Vehículos ingresados que aún están pendientes de entrega y pago." action={<button onClick={() => setFormOrder('new')} className={primaryClass}><Plus size={17} /> Cargar vehículo</button>} /><SearchBox value={query} onChange={setQuery} /><OrderFilters orders={data.orders} responsible={repairFilter} setResponsible={setRepairFilter} status={orderStatusFilter} setStatus={setOrderStatusFilter} pendingOnly /><OrderList orders={filtered.filter((order) => order.status === 'pending')} onEdit={setFormOrder} onAssign={setAssignOrder} onReceipt={setReceipt} onDeliver={setDelivery} onPayment={setPaymentOrder} onHistory={setHistoryOrder} onStage={changeRepairStage} onWhatsapp={whatsapp} empty="No hay vehículos pendientes que coincidan con los filtros." /></>}
        {page === 'quotes' && <><PageHeader eyebrow="SOLICITUDES DE CLIENTES" title="Presupuestos" description="Registrá el problema del vehículo y detallá repuestos y mano de obra." action={<button onClick={() => setFormQuote('new')} className={primaryClass}><Plus size={17} /> Nuevo presupuesto</button>} /><SearchBox value={query} onChange={setQuery} /><label className="mb-5 block max-w-xs text-sm text-zinc-300">Estado del presupuesto<select value={quoteStatusFilter} onChange={(event) => setQuoteStatusFilter(event.target.value)} className={inputClass}><option value="">Todos los estados</option>{quoteStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label><QuoteList quotes={filteredQuotes} orders={data.orders} onEdit={setFormQuote} onDelete={deleteQuote} onSend={sendQuoteWhatsapp} onStatus={changeQuoteStatus} onConvert={(quote) => { setConversionQuote(quote); setFormOrder('new') }} onDownload={downloadQuote} onShare={(quote) => void shareQuote(quote)} /></>}
        {page === 'agenda' && <AgendaPage appointments={data.appointments} now={now} onNew={() => setFormAppointment('new')} onEdit={setFormAppointment} onStatus={changeAppointmentStatus} onDelete={deleteAppointment} />}
        {page === 'income' && <IncomePage orders={data.orders} month={month} setMonth={setMonth} totalMonth={totalMonth} paidThisMonth={paidThisMonth.length} onAssign={setAssignOrder} />}
      </main>
    </div>
    {formOrder && <OrderForm orders={data.orders} existing={formOrder === 'new' ? null : formOrder} quote={conversionQuote} onClose={() => { setFormOrder(null); setConversionQuote(null) }} onSave={saveOrder} />}
    {formQuote && <QuoteForm existing={formQuote === 'new' ? null : formQuote} onClose={() => setFormQuote(null)} onSave={saveQuote} />}
    {formAppointment && <AppointmentForm existing={formAppointment === 'new' ? null : formAppointment} onClose={() => setFormAppointment(null)} onSave={saveAppointment} />}
    {assignOrder && <AssignRepairModal order={assignOrder} onClose={() => setAssignOrder(null)} onSave={(repairBy) => assignRepair(assignOrder, repairBy)} />}
    {delivery && <Modal title="Confirmar entrega" onClose={() => setDelivery(null)}><p className="text-sm leading-6 text-zinc-300">Confirmá que {delivery.customer} retiró su vehículo y que el trabajo está totalmente pagado.</p><div className="mt-5 space-y-2 rounded-xl border border-zinc-700 bg-zinc-950 p-4 text-sm"><InfoRow label="Total" value={formatMoney(delivery.price)} /><InfoRow label="Abonado" value={formatMoney(paidTotal(delivery))} /><InfoRow label="Saldo pendiente" value={formatMoney(balance(delivery))} /></div>{balance(delivery) > 0 && <p className="mt-3 text-sm text-red-300">Registrá el saldo pendiente antes de confirmar la entrega.</p>}<div className="mt-6 flex justify-end gap-2"><button onClick={() => setDelivery(null)} className={secondaryClass}>Cancelar</button><button onClick={() => confirmDelivery(delivery)} disabled={balance(delivery) > 0 || delivery.price <= 0} className={`${primaryClass} disabled:opacity-40`}><Check size={16} /> Confirmar entrega</button></div></Modal>}
    {paymentOrder && <PaymentModal order={paymentOrder} onClose={() => setPaymentOrder(null)} onSave={(payment) => addPayment(paymentOrder, payment)} />}
    {historyOrder && <HistoryModal order={historyOrder} orders={data.orders} onClose={() => setHistoryOrder(null)} />}
    {receipt && <ReceiptModal order={receipt} onClose={() => setReceipt(null)} onDownload={() => void downloadPdf(receipt)} onShare={() => void sharePdf(receipt)} />}
  </div>
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-xs font-bold tracking-[.18em] text-red-400">{eyebrow}</p><h1 className="text-2xl font-bold tracking-tight text-white md:text-3xl">{title}</h1><p className="mt-2 text-sm text-zinc-400">{description}</p></div>{action}</div>
}
function Stat({ icon: Icon, label, value, note }: { icon: LucideIcon; label: string; value: string; note: string }) {
  return <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5"><div className="flex items-start justify-between"><span className="text-sm text-zinc-400">{label}</span><Icon size={19} className="text-red-400" /></div><div className="mt-4 font-mono text-2xl font-bold tabular-nums text-white">{value}</div><div className="mt-1 text-xs text-zinc-400">{note}</div></div>
}
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label className="mb-5 flex max-w-lg items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-900 px-3"><Search size={17} className="text-zinc-400" /><span className="sr-only">Buscar vehículo o cliente</span><input value={value} onChange={(event) => onChange(event.target.value)} placeholder="Buscar cliente, DNI, vehículo o patente..." className="w-full bg-transparent py-3 text-sm text-zinc-100 outline-none placeholder:text-zinc-500" /></label>
}
function OrderFilters({ orders, responsible, setResponsible, status, setStatus, pendingOnly = false }: { orders: VehicleOrder[]; responsible: string; setResponsible: (value: string) => void; status: string; setStatus: (value: string) => void; pendingOnly?: boolean }) {
  const people = [...new Set([...workshopPeople, ...orders.map((order) => order.repairBy).filter((person): person is string => Boolean(person))])]
  return <div className="mb-5 flex flex-wrap gap-3">
    <label className="text-sm text-zinc-300">Responsable de reparación<select value={responsible} onChange={(event) => setResponsible(event.target.value)} className={inputClass}><option value="">Todos</option><option value="__unassigned">Sin asignar</option>{people.map((person) => <option key={person} value={person}>{person}</option>)}</select></label>
    <label className="text-sm text-zinc-300">Estado del trabajo<select value={status} onChange={(event) => setStatus(event.target.value)} className={inputClass}><option value="">Todos</option>{repairStages.map((stage) => <option key={stage.value} value={stage.value}>{stage.label}</option>)}{!pendingOnly && <option value="delivered">Entregado y pagado</option>}</select></label>
  </div>
}
function AppointmentAlerts({ appointments, now, onOpen }: { appointments: Appointment[]; now: number; onOpen: () => void }) {
  const today = localDate(new Date(now))
  const end = new Date(`${today}T00:00:00`)
  end.setDate(end.getDate() + 3)
  const alerts = appointments.filter((item) => item.status === 'scheduled' && item.date <= localDate(end)).sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))
  if (!alerts.length) return null
  return <section aria-label="Recordatorios de turnos" className="mb-7 rounded-xl border border-amber-800/60 bg-amber-950/20 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Recordatorios de turnos</h2><p className="mt-1 text-xs text-zinc-400">Turnos vencidos y próximos en los siguientes 3 días.</p></div><button onClick={onOpen} className={secondaryClass}>Abrir agenda</button></div><div className="mt-4 grid gap-2">{alerts.map((item) => <div key={item.id} className="rounded-lg border border-zinc-700 bg-zinc-950/70 p-3 text-sm"><span className="font-semibold text-amber-300">{new Date(`${item.date}T${item.time}:00`).getTime() < now ? 'Vencido' : item.date === today ? 'Hoy' : 'Próximo'}</span> · {formatDate(item.date)} {item.time} · {item.customer} · {item.brand} {item.model}{item.plate ? ` · ${item.plate}` : ''}</div>)}</div></section>
}
function VehicleQuickSearch({ orders, onSelect }: { orders: VehicleOrder[]; onSelect: (order: VehicleOrder) => void }) {
  const [query, setQuery] = useState('')
  const search = query.trim().toLocaleLowerCase('es-AR')
  const plateSearch = normalizePlate(query)
  const matches = search
    ? [...orders]
      .filter((order) => order.customer.toLocaleLowerCase('es-AR').includes(search) || (plateSearch && normalizePlate(order.plate).includes(plateSearch)))
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate))
      .slice(0, 6)
    : []
  return <div className="relative min-w-[140px] max-w-md flex-1">
    <label className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3">
      <Search size={17} className="shrink-0 text-zinc-400" />
      <span className="sr-only">Buscar vehículos por patente o nombre y apellido</span>
      <input type="search" role="combobox" aria-expanded={Boolean(search)} aria-controls="vehicle-quick-search-results" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Patente o nombre y apellido..." className="w-full min-w-0 bg-transparent py-2.5 text-sm text-zinc-100 outline-none placeholder:text-zinc-500" />
    </label>
    {search && <div id="vehicle-quick-search-results" role="listbox" className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 p-1 shadow-xl">
      {matches.length ? matches.map((order) => <button key={order.id} type="button" role="option" aria-selected="false" onClick={() => { setQuery(''); onSelect(order) }} className="w-full rounded-md px-3 py-2 text-left hover:bg-zinc-800">
        <span className="block truncate text-sm font-medium text-zinc-100">{order.customer}</span>
        <span className="mt-0.5 block truncate text-xs text-zinc-400">{order.brand} {order.model}{order.plate ? ` · ${order.plate}` : ''} · {formatDate(order.entryDate)}</span>
      </button>) : <p className="px-3 py-3 text-sm text-zinc-400">No se encontraron vehículos con ese nombre o patente.</p>}
    </div>}
  </div>
}
type OrderActions = { onEdit: (order: VehicleOrder) => void; onAssign: (order: VehicleOrder) => void; onReceipt: (order: VehicleOrder) => void; onDeliver: (order: VehicleOrder) => void; onPayment: (order: VehicleOrder) => void; onHistory: (order: VehicleOrder) => void; onStage: (order: VehicleOrder, stage: RepairStage) => void; onWhatsapp: (order: VehicleOrder, kind: 'quote' | 'ready' | 'update') => void }
function Dashboard({ orders, pending, setPage, openNew, ...actions }: { orders: VehicleOrder[]; pending: VehicleOrder[]; setPage: (page: Page) => void; openNew: () => void } & OrderActions) {
  const currentMonth = localDate().slice(0, 7)
  const paid = monthlyOrders(orders, currentMonth)
  const total = orderPayments(orders).filter(({ payment }) => payment.date.startsWith(`${currentMonth}-`)).reduce((sum, { payment }) => sum + payment.amount, 0)
  return <><PageHeader eyebrow="PANEL DEL TALLER" title="Todo tu taller, en un solo lugar." description="Gestioná los ingresos, las entregas y lo que cobraste este mes." action={<button onClick={openNew} className={primaryClass}><Plus size={17} /> Cargar vehículo</button>} /><div className="mb-7 grid gap-4 sm:grid-cols-3"><Stat icon={CarFront} label="Vehículos a entregar" value={String(pending.length)} note="Reparaciones pendientes" /><Stat icon={CheckCircle2} label="Entregados este mes" value={String(paid.length)} note="Vehículos con pago confirmado" /><Stat icon={Wallet} label="Cobrado este mes" value={formatMoney(total)} note="Incluye pagos parciales" /></div><DeliveryAlerts pending={pending} onWhatsapp={actions.onWhatsapp} /><div className="mb-4 flex items-center justify-between"><div><h2 className="text-lg font-semibold">Próximas entregas</h2><p className="mt-1 text-sm text-zinc-400">Vehículos pendientes, ordenados por fecha estimada.</p></div><button onClick={() => setPage('deliveries')} className="flex items-center gap-1 text-sm font-semibold text-red-400 hover:text-red-300">Ver todos <ArrowRight size={15} /></button></div><OrderList orders={[...pending].sort((a, b) => (a.expectedDate || '9999').localeCompare(b.expectedDate || '9999')).slice(0, 5)} {...actions} empty="Todavía no hay vehículos a entregar. Cargá el primero para comenzar." /></>
}
function DeliveryAlerts({ pending, onWhatsapp }: { pending: VehicleOrder[]; onWhatsapp: OrderActions['onWhatsapp'] }) {
  const today = Date.parse(`${localDate()}T00:00:00Z`)
  const alerts = pending
    .filter((order) => order.expectedDate && Date.parse(`${order.expectedDate}T00:00:00Z`) <= today + 3 * 24 * 60 * 60 * 1000)
    .map((order) => ({ order, days: Math.round((Date.parse(`${order.expectedDate}T00:00:00Z`) - today) / (24 * 60 * 60 * 1000)) }))
    .sort((a, b) => a.days - b.days)
  if (!alerts.length) return <div className="mb-7 rounded-xl border border-zinc-800 bg-zinc-900/40 px-5 py-4 text-sm text-zinc-400">Sin entregas vencidas ni próximas a vencer en los próximos 3 días.</div>
  return <section aria-label="Alertas de entrega" className="mb-7 rounded-xl border border-amber-800/60 bg-amber-950/10 p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-semibold">Atención de entregas</h2><p className="mt-1 text-sm text-zinc-400">Vencidas, para hoy o dentro de los próximos 3 días.</p></div><span className="rounded-full bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">{alerts.length} {alerts.length === 1 ? 'vehículo' : 'vehículos'}</span></div>
    <div className="grid gap-3">{alerts.map(({ order, days }) => <article key={order.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/70 p-4">
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={`text-xs font-bold ${days < 0 ? 'text-red-300' : days === 0 ? 'text-amber-300' : 'text-yellow-200'}`}>{days < 0 ? `Atrasado hace ${Math.abs(days)} ${Math.abs(days) === 1 ? 'día' : 'días'}` : days === 0 ? 'Vence hoy' : days === 1 ? 'Vence mañana' : `Vence en ${days} días`}</span><span className="text-xs text-zinc-500">{formatDate(order.expectedDate)}</span></div><div className="mt-1 text-sm font-semibold">{order.brand} {order.model}{order.plate ? ` · ${order.plate}` : ''}</div><div className="mt-1 text-xs text-zinc-400">{order.customer} · {repairStages.find((stage) => stage.value === (order.repairStage ?? 'ingresado'))?.label}</div></div>
      <button onClick={() => onWhatsapp(order, 'update')} className={`${secondaryClass} px-3 py-2 text-xs`}>Avisar por WhatsApp</button>
    </article>)}</div>
  </section>
}
function InfoRow({ label, value }: { label: string; value: string }) { return <div className="flex justify-between gap-4"><span className="text-zinc-400">{label}</span><span className="text-right font-medium">{value}</span></div> }
function OrderList({ orders, onEdit, onAssign, onReceipt, onDeliver, onPayment, onHistory, onStage, onWhatsapp, empty }: { orders: VehicleOrder[]; empty: string } & OrderActions) {
  if (!orders.length) return <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-900/30 px-5 py-14 text-center"><CarFront size={28} className="mx-auto text-zinc-500" /><p className="mt-3 text-sm text-zinc-400">{empty}</p></div>
  return <div className="grid gap-3">{orders.map((order) => <article key={order.id} className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-3"><h3 className="text-base font-semibold">{order.brand} {order.model}</h3>{order.plate && <span className="font-mono text-xs uppercase text-zinc-400">{order.plate}</span>}{order.status === 'delivered' && <span className="text-xs font-semibold text-emerald-300">Entregado y pagado</span>}</div>{order.status === 'pending' && <RepairProgress stage={order.repairStage ?? 'ingresado'} />}<div className="mt-2 text-sm text-zinc-300">{order.customer} · {order.phone || 'Sin teléfono'}</div><div className="mt-2 text-xs text-zinc-400">Reparación a cargo de: {order.repairBy || 'Sin asignar'}</div><p className="mt-2 whitespace-pre-wrap text-sm text-zinc-400">{order.repair}</p><div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-400"><span>Ingreso: {formatDate(order.entryDate)}</span><span>Entrega estimada: {formatDate(order.expectedDate || null)}</span></div>{order.status === 'pending' && <label className="mt-3 inline-flex items-center gap-2 text-xs text-zinc-400">Estado <select aria-label={`Estado de ${order.customer}`} value={order.repairStage ?? 'ingresado'} onChange={(event) => onStage(order, event.target.value as RepairStage)} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100">{repairStages.map((stage) => <option value={stage.value} key={stage.value}>{stage.label}</option>)}</select></label>}</div><div className="text-left sm:text-right"><div className="font-mono text-lg font-bold tabular-nums">{formatMoney(order.price)}</div><div className="mt-1 text-xs text-zinc-400">Abonado: {formatMoney(paidTotal(order))} · Saldo: {formatMoney(balance(order))}</div><div className="mt-3 flex flex-wrap gap-2 sm:justify-end"><button onClick={() => onAssign(order)} className={`${secondaryClass} px-3 py-2 text-xs`}>Asignar responsable</button><button onClick={() => onHistory(order)} className={`${secondaryClass} px-3 py-2 text-xs`}>Historial</button><button onClick={() => onReceipt(order)} className={`${secondaryClass} px-3 py-2 text-xs`}><FileDown size={14} /> Comprobante</button><button onClick={() => onWhatsapp(order, 'quote')} className={`${secondaryClass} px-3 py-2 text-xs`}>WhatsApp presupuesto</button>{order.status === 'pending' && <><button onClick={() => onWhatsapp(order, 'ready')} className={`${secondaryClass} px-3 py-2 text-xs`}>Avisar listo</button><button onClick={() => onEdit(order)} className={`${secondaryClass} px-3 py-2 text-xs`}>Editar</button>{balance(order) > 0 && <button onClick={() => onPayment(order)} className={`${secondaryClass} px-3 py-2 text-xs`}>Registrar pago</button>}<button onClick={() => onDeliver(order)} className={`${primaryClass} px-3 py-2 text-xs`}><Check size={14} /> Entregado</button></>}</div></div></div></article>)}</div>
}
function RepairProgress({ stage }: { stage: RepairStage }) {
  const activeIndex = repairStages.findIndex((item) => item.value === stage)
  return <ol aria-label="Progreso de reparación" className="mt-3 grid max-w-md grid-cols-3 gap-2">
    {repairStages.map((item, index) => {
      const completed = index < activeIndex
      const active = index === activeIndex
      return <li key={item.value} aria-current={active ? 'step' : undefined}>
        <div className="flex items-center">
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${completed ? 'bg-emerald-500/15 text-emerald-300' : active ? 'bg-red-500/20 text-red-300 ring-1 ring-red-500/50' : 'bg-zinc-800 text-zinc-500'}`}>
            {completed ? <Check size={12} /> : index + 1}
          </span>
          {index < repairStages.length - 1 && <span className={`h-0.5 flex-1 ${completed ? 'bg-emerald-500/50' : 'bg-zinc-800'}`} />}
        </div>
        <span className={`mt-1 block text-[10px] ${active ? 'font-semibold text-red-300' : completed ? 'text-emerald-300' : 'text-zinc-500'}`}>{item.label}</span>
      </li>
    })}
  </ol>
}

function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={(event) => { if (event.target === event.currentTarget) onClose() }}><section role="dialog" aria-modal="true" aria-label={title} className={`max-h-[92vh] w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} overflow-y-auto break-words rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl`}><div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900 px-5 py-2"><h2 className="text-lg font-bold">{title}</h2><button onClick={onClose} aria-label="Cerrar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded text-zinc-400 hover:text-white"><X size={20} /></button></div><div className="p-5 md:p-6">{children}</div></section></div>
}
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="block text-sm font-medium text-zinc-300">{label}{children}</label> }
function AgendaPage({ appointments, now, onNew, onEdit, onStatus, onDelete }: { appointments: Appointment[]; now: number; onNew: () => void; onEdit: (appointment: Appointment) => void; onStatus: (appointment: Appointment, status: Appointment['status']) => void; onDelete: (appointment: Appointment) => void }) {
  const [filter, setFilter] = useState('scheduled')
  const visible = appointments.filter((item) => !filter || item.status === filter).sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))
  return <><PageHeader eyebrow="ORGANIZACIÓN DEL TALLER" title="Agenda de turnos" description="Registrá turnos y consultá recordatorios dentro de la aplicación." action={<button onClick={onNew} className={primaryClass}><Plus size={17} /> Nuevo turno</button>} />
    <AppointmentAlerts appointments={appointments} now={now} onOpen={() => setFilter('scheduled')} />
    <label className="mb-5 block max-w-xs text-sm text-zinc-300">Estado del turno<select value={filter} onChange={(event) => setFilter(event.target.value)} className={inputClass}><option value="scheduled">Pendientes</option><option value="completed">Realizados</option><option value="cancelled">Cancelados</option><option value="">Todos</option></select></label>
    <div className="grid gap-3">{visible.map((item) => <article key={item.id} className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5"><div className="flex flex-wrap justify-between gap-4"><div><div className="font-semibold">{formatDate(item.date)} · {item.time} · {item.customer}</div><div className="mt-1 text-sm text-zinc-300">{item.phone} · {item.brand} {item.model}{item.plate ? ` · ${item.plate}` : ''}</div><p className="mt-2 whitespace-pre-wrap text-sm text-zinc-400">{item.reason}</p><div className="mt-2 text-xs text-zinc-400">Estado: {item.status === 'scheduled' ? 'Pendiente' : item.status === 'completed' ? 'Realizado' : 'Cancelado'}</div></div><div className="flex flex-wrap items-start gap-2"><button onClick={() => onEdit(item)} className={secondaryClass}>Editar</button>{item.status === 'scheduled' ? <><button onClick={() => onStatus(item, 'completed')} className={secondaryClass}>Marcar realizado</button><button onClick={() => onStatus(item, 'cancelled')} className={secondaryClass}>Cancelar turno</button></> : <button onClick={() => onStatus(item, 'scheduled')} className={secondaryClass}>Volver a pendiente</button>}<button onClick={() => onDelete(item)} className={`${secondaryClass} text-red-300`}>Eliminar</button></div></div></article>)}{!visible.length && <p className="rounded-lg border border-zinc-800 p-6 text-center text-sm text-zinc-400">No hay turnos para el estado seleccionado.</p>}</div>
  </>
}
function AppointmentForm({ existing, onClose, onSave }: { existing: Appointment | null; onClose: () => void; onSave: (appointment: Appointment) => void }) {
  const [draft, setDraft] = useState(() => existing ?? { id: '', customer: '', phone: phonePrefix, brand: '', model: '', plate: '', reason: '', date: localDate(), time: '09:00', status: 'scheduled' as const })
  const [error, setError] = useState('')
  const update = (patch: Partial<Appointment>) => setDraft((current) => ({ ...current, ...patch }))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!draft.customer.trim() || !hasPhoneNumber(draft.phone) || !draft.brand.trim() || !draft.model.trim() || !draft.reason.trim() || !draft.date || !draft.time) { setError('Completá todos los campos obligatorios.'); return }
    const id = existing?.id ?? `TURNO-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()}`
    onSave({ ...draft, id, customer: draft.customer.trim(), phone: draft.phone.trim(), brand: draft.brand.trim(), model: draft.model.trim(), plate: draft.plate.trim().toUpperCase(), reason: draft.reason.trim() })
  }
  return <Modal title={existing ? 'Editar turno' : 'Nuevo turno'} onClose={onClose} wide><form onSubmit={submit} className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2"><Field label="Fecha *"><input type="date" className={inputClass} value={draft.date} onChange={(event) => update({ date: event.target.value })} required /></Field><Field label="Hora *"><input type="time" className={inputClass} value={draft.time} onChange={(event) => update({ time: event.target.value })} required /></Field><Field label="Nombre y apellido *"><input className={inputClass} value={draft.customer} onChange={(event) => update({ customer: event.target.value })} required /></Field><Field label="Teléfono *"><input type="tel" className={inputClass} value={draft.phone} onChange={(event) => update({ phone: withPhonePrefix(event.target.value) })} placeholder="+54 221 123 4567" required /></Field><Field label="Marca *"><input className={inputClass} value={draft.brand} onChange={(event) => update({ brand: event.target.value })} required /></Field><Field label="Modelo *"><input className={inputClass} value={draft.model} onChange={(event) => update({ model: event.target.value })} required /></Field><Field label="Patente (opcional)"><input className={`${inputClass} uppercase`} value={draft.plate} onChange={(event) => update({ plate: event.target.value })} /></Field><div className="sm:col-span-2"><Field label="Motivo *"><textarea className={`${inputClass} min-h-20 resize-y`} value={draft.reason} onChange={(event) => update({ reason: event.target.value })} required /></Field></div></div>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}<div className="flex justify-end gap-2 border-t border-zinc-800 pt-5"><button type="button" className={secondaryClass} onClick={onClose}>Cancelar</button><button type="submit" className={primaryClass}>Guardar turno</button></div>
  </form></Modal>
}
function QuoteList({ quotes, orders, onEdit, onDelete, onSend, onStatus, onConvert, onDownload, onShare }: { quotes: VehicleQuote[]; orders: VehicleOrder[]; onEdit: (quote: VehicleQuote) => void; onDelete: (quote: VehicleQuote) => void; onSend: (quote: VehicleQuote) => void; onStatus: (quote: VehicleQuote, status: QuoteStatus) => void; onConvert: (quote: VehicleQuote) => void; onDownload: (quote: VehicleQuote) => void; onShare: (quote: VehicleQuote) => void }) {
  if (!quotes.length) return <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-900/30 px-5 py-14 text-center"><FileText size={28} className="mx-auto text-zinc-500" /><p className="mt-3 text-sm text-zinc-400">No hay presupuestos que coincidan con los filtros.</p></div>
  return <div className="grid gap-3">{quotes.map((quote) => {
    const converted = orders.some((order) => order.quoteId === quote.id)
    return <article key={quote.id} className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5"><div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 flex-1"><h2 className="text-base font-semibold">{quote.customer}</h2><p className="mt-1 text-sm text-zinc-300">{quote.phone}</p><p className="mt-2 text-sm text-zinc-300">{quote.brand} {quote.model}{quote.plate && <span className="ml-2 font-mono text-xs uppercase text-zinc-400">{quote.plate}</span>}</p><p className="mt-3 whitespace-pre-wrap text-sm text-zinc-400"><span className="font-semibold text-zinc-300">Problema:</span> {quote.problem}</p>{getQuoteParts(quote).length > 0 && <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-400"><span className="font-semibold text-zinc-300">Repuestos:</span>{'\n'}{formatQuoteParts(quote)}</p>}<div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-400"><span>Repuestos: {formatMoney(quote.partsCost)}</span><span>Mano de obra: {formatMoney(quote.laborCost)}</span></div><label className="mt-3 inline-flex items-center gap-2 text-xs text-zinc-400">Estado <select aria-label={`Estado del presupuesto de ${quote.customer}`} value={quote.status ?? 'pending'} onChange={(event) => onStatus(quote, event.target.value as QuoteStatus)} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100">{quoteStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label>{converted && <span className="ml-3 text-xs text-emerald-300">Vehículo ingresado</span>}<details className="mt-3 text-xs text-zinc-400"><summary className="cursor-pointer text-zinc-300">Historial de estados</summary>{quote.statusHistory?.length ? <ol className="mt-2 space-y-1">{quote.statusHistory.map((change, index) => <li key={`${change.changedAt}-${index}`}>{new Date(change.changedAt).toLocaleString('es-AR')} · {quoteStatuses.find((status) => status.value === change.status)?.label}</li>)}</ol> : <p className="mt-2">No hay cambios registrados. Los estados anteriores a esta función no tienen fecha disponible.</p>}</details></div>
      <div className="flex flex-wrap items-center justify-end gap-2"><div className="mr-2 text-right"><div className="text-xs text-zinc-400">Total estimado</div><div className="font-mono text-lg font-bold tabular-nums">{formatMoney(quote.partsCost + quote.laborCost)}</div></div><button disabled={converted} onClick={() => onConvert(quote)} className={`${primaryClass} px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40`}>Convertir en ingreso</button><button onClick={() => onSend(quote)} className={`${secondaryClass} px-3 py-2 text-xs`}><Send size={14} /> Enviar presupuesto</button><button onClick={() => onDownload(quote)} className={`${secondaryClass} px-3 py-2 text-xs`}><FileDown size={14} /> Descargar PDF</button><button onClick={() => onShare(quote)} className={`${secondaryClass} px-3 py-2 text-xs`}>Compartir PDF</button><button onClick={() => onEdit(quote)} className={`${secondaryClass} px-3 py-2 text-xs`}>Editar</button><button onClick={() => onDelete(quote)} className={`${secondaryClass} px-3 py-2 text-xs text-red-300`}>Eliminar</button></div>
    </div></article>
  })}</div>
}
const phonePrefix = '+54 '
const withPhonePrefix = (value: string) => value.startsWith(phonePrefix) ? value : value.trim() === '+54' || !value.trim() ? phonePrefix : value.startsWith('+') ? value : `${phonePrefix}${value}`
const hasPhoneNumber = (value: string) => value.replace(/\D/g, '').replace(/^54/, '').length > 0
function QuoteForm({ existing, onClose, onSave }: { existing: VehicleQuote | null; onClose: () => void; onSave: (quote: VehicleQuote) => void }) {
  const [customer, setCustomer] = useState(existing?.customer ?? '')
  const [phone, setPhone] =   useState(existing?.phone ?? phonePrefix)
  const [plate, setPlate] = useState(existing?.plate ?? '')
  const [brand, setBrand] = useState(existing?.brand ?? '')
  const [model, setModel] = useState(existing?.model ?? '')
  const [problem, setProblem] = useState(existing?.problem ?? '')
  const [parts, setParts] = useState(() => existing ? getQuoteParts(existing).map((part) => ({ ...part, quantity: String(part.quantity), unitPrice: String(part.unitPrice) })) : [])
  const [laborCost, setLaborCost] = useState(String(existing?.laborCost ?? 0))
  const [error, setError] = useState('')
  const updatePart = (id: string, patch: { description?: string; quantity?: string; unitPrice?: string }) => setParts((current) => current.map((part) => part.id === id ? { ...part, ...patch } : part))
  const partItems: QuotePart[] = parts.map((part) => ({ ...part, quantity: Number(part.quantity), unitPrice: Number(part.unitPrice) }))
  const partsTotal = quotePartsTotal(partItems)
  const previewTotal = roundMoney(partsTotal + Number(laborCost))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const parsedLaborCost = Number(laborCost)
    if (!customer.trim() || !hasPhoneNumber(phone) || !brand.trim() || !model.trim() || !problem.trim()) {
      setError('Completá el nombre, teléfono, marca, modelo y problema.')
      return
    }
    if (parts.some((part) => !part.description.trim() || !part.quantity || !part.unitPrice || !Number.isFinite(Number(part.quantity)) || Number(part.quantity) <= 0 || !Number.isFinite(Number(part.unitPrice)) || Number(part.unitPrice) < 0) || !Number.isFinite(partsTotal) || !laborCost || !Number.isFinite(parsedLaborCost) || parsedLaborCost < 0 || !Number.isFinite(previewTotal)) {
      setError('Completá cada repuesto con una cantidad mayor a cero y un precio válido. La mano de obra debe ser igual o mayor a cero.')
      return
    }
    const id = existing?.id ?? `PRES-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()}`
    const savedParts = partItems.map((part) => ({ ...part, description: part.description.trim() }))
    onSave({ id, status: existing?.status ?? 'pending', statusHistory: existing ? existing.statusHistory : [{ status: 'pending', changedAt: new Date().toISOString() }], customer: customer.trim(), phone: phone.trim(), plate: plate.trim().toUpperCase(), brand: brand.trim(), model: model.trim(), problem: problem.trim(), partItems: savedParts, parts: savedParts.map((part) => part.description).join('\n'), partsCost: partsTotal, laborCost: roundMoney(parsedLaborCost) })
  }
  return <Modal title={existing ? 'Editar presupuesto' : 'Nuevo presupuesto'} onClose={onClose} wide><form onSubmit={submit} className="space-y-6">
    <section><div className="mb-4 flex items-center gap-2"><span className="font-mono text-xs text-red-400">01</span><h3 className="text-sm font-bold uppercase tracking-wider">Datos del cliente</h3></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Nombre y apellido *"><input className={inputClass} value={customer} onChange={(event) => setCustomer(event.target.value)} required /></Field><Field label="Número de teléfono *"><input className={inputClass} type="tel" value={phone} onChange={(event) => setPhone(withPhonePrefix(event.target.value))} placeholder="+54 221 123 4567" required /><span className="mt-1 block text-xs text-zinc-500">Los números argentinos locales de 10 dígitos se adaptan automáticamente para WhatsApp.</span></Field></div></section>
    <section><div className="mb-4 flex items-center gap-2"><span className="font-mono text-xs text-red-400">02</span><h3 className="text-sm font-bold uppercase tracking-wider">Datos del vehículo</h3></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Patente (opcional)"><input className={`${inputClass} font-mono uppercase`} value={plate} onChange={(event) => setPlate(event.target.value)} placeholder="AF 123 XY" /></Field><Field label="Marca *"><input className={inputClass} value={brand} onChange={(event) => setBrand(event.target.value)} placeholder="Ej. Volkswagen" required /></Field><Field label="Modelo *"><input className={inputClass} value={model} onChange={(event) => setModel(event.target.value)} placeholder="Ej. Gol" required /></Field><div className="sm:col-span-2"><Field label="Problema *"><textarea className={`${inputClass} min-h-24 resize-y`} value={problem} onChange={(event) => setProblem(event.target.value)} placeholder="Describí el problema del vehículo..." required /></Field></div></div></section>
    <section><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><span className="font-mono text-xs text-red-400">03</span><h3 className="text-sm font-bold uppercase tracking-wider">Detalle del presupuesto</h3></div><button type="button" className={secondaryClass} onClick={() => setParts((current) => [...current, { id: Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join(''), description: '', quantity: '1', unitPrice: '0' }])}><Plus size={14} /> Agregar repuesto</button></div>
      <div className="space-y-3">{parts.map((part, index) => <div key={part.id} className="rounded-lg border border-zinc-700 p-3"><div className="grid gap-3 sm:grid-cols-3"><Field label={`Repuesto ${index + 1} *`}><textarea className={`${inputClass} resize-y`} rows={1} value={part.description} onChange={(event) => updatePart(part.id, { description: event.target.value })} required /></Field><Field label={`Cantidad ${index + 1} *`}><input className={inputClass} type="number" min="0.01" step="0.01" value={part.quantity} onChange={(event) => updatePart(part.id, { quantity: event.target.value })} required /></Field><Field label={`Precio unitario ${index + 1} (ARS) *`}><input className={inputClass} type="number" min="0" step="0.01" value={part.unitPrice} onChange={(event) => updatePart(part.id, { unitPrice: event.target.value })} required /></Field></div><div className="mt-3 flex items-center justify-between gap-3 text-sm text-zinc-300"><span>Subtotal: {Number.isFinite(quotePartTotal(partItems[index])) ? formatMoney(quotePartTotal(partItems[index])) : 'Importe inválido'}</span><button type="button" onClick={() => setParts((current) => current.filter((item) => item.id !== part.id))} className="text-red-300 underline" aria-label={`Quitar repuesto ${index + 1}`}>Quitar</button></div></div>)}</div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2"><div className="rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-sm text-zinc-300">Total repuestos: {Number.isFinite(partsTotal) ? formatMoney(partsTotal) : 'Importe inválido'}</div><Field label="Mano de obra (ARS)"><input className={`${inputClass} font-mono`} type="number" min="0" step="0.01" value={laborCost} onChange={(event) => setLaborCost(event.target.value)} required /></Field></div><div className="mt-4 flex justify-between rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-sm"><span className="text-zinc-400">Total estimado</span><strong className="font-mono tabular-nums">{Number.isFinite(previewTotal) ? formatMoney(previewTotal) : 'Importe inválido'}</strong></div></section>
    {error && <div role="alert" className="rounded-lg border border-red-800 bg-red-950/30 p-3 text-sm text-red-200">{error}</div>}<div className="flex justify-end gap-2 border-t border-zinc-800 pt-5"><button type="button" onClick={onClose} className={secondaryClass}>Cancelar</button><button type="submit" className={primaryClass}><Check size={16} /> {existing ? 'Guardar cambios' : 'Guardar presupuesto'}</button></div>
  </form></Modal>
}
function AssignRepairModal({ order, onClose, onSave }: { order: VehicleOrder; onClose: () => void; onSave: (repairBy: string) => void }) {
  const [repairBy, setRepairBy] = useState(order.repairBy ?? '')
  return <Modal title="Responsable de reparación" onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); onSave(repairBy) }} className="space-y-4">
    <p className="text-sm text-zinc-300">{order.customer} · {order.brand} {order.model} {order.plate}</p>
    <Field label="Reparación a cargo de"><select className={inputClass} value={repairBy} onChange={(event) => setRepairBy(event.target.value)}><option value="">Sin asignar</option>{repairBy && !workshopPeople.includes(repairBy) && <option value={repairBy}>{repairBy}</option>}{workshopPeople.map((person) => <option key={person} value={person}>{person}</option>)}</select></Field>
    <p className="text-xs text-zinc-400">El cambio se refleja en los cobros anteriores y futuros de este vehículo.</p>
    <div className="flex justify-end gap-2"><button type="button" className={secondaryClass} onClick={onClose}>Cancelar</button><button type="submit" className={primaryClass}>Guardar responsable</button></div>
  </form></Modal>
}
function OrderForm({ existing, quote, orders, onClose, onSave }: { existing: VehicleOrder | null; quote: VehicleQuote | null; orders: VehicleOrder[]; onClose: () => void; onSave: (order: VehicleOrder) => void }) {
  const quotePartsForOrder = quote ? (quote.partItems ? formatQuoteParts(quote) : quote.parts) : ''
  const [draft, setDraft] = useState<OrderDraft>(() => existing ? { ...existing, price: String(existing.price) } : { enteredBy: '', repairBy: '', customer: quote?.customer ?? '', dni: '', phone: quote?.phone ?? phonePrefix, brand: quote?.brand ?? '', model: quote?.model ?? '', plate: quote?.plate ?? '', repair: quote ? `${quote.problem}${quotePartsForOrder ? `\nRepuestos: ${quotePartsForOrder}` : ''}` : '', entryDate: localDate(), expectedDate: localDate(), price: quote ? String(roundMoney(quote.partsCost + quote.laborCost)) : '', paymentMethod: '' })
  const [error, setError] = useState('')
  const update = (patch: Partial<OrderDraft>) => setDraft((current) => ({ ...current, ...patch }))
  const previous = !existing && normalizePlate(draft.plate).length >= 6 ? [...orders].sort((a, b) => b.entryDate.localeCompare(a.entryDate)).find((order) => normalizePlate(order.plate) === normalizePlate(draft.plate)) : undefined
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!draft.enteredBy.trim() || !draft.customer.trim() || !draft.dni.trim() || !hasPhoneNumber(draft.phone) || !draft.brand.trim() || !draft.model.trim() || !draft.repair.trim()) { setError('Completá todos los campos obligatorios.'); return }
    if (draft.expectedDate < draft.entryDate) { setError('La fecha de entrega no puede ser anterior a la fecha de ingreso.'); return }
    const price = Number(draft.price)
    if (!Number.isFinite(price) || price <= 0 || !draft.paymentMethod) { setError('Ingresá un precio mayor a cero y seleccioná un medio de pago.'); return }
    if (existing && price < paidTotal(existing)) { setError('El precio no puede ser menor al total abonado.'); return }
    const id = existing?.id ?? `MTG-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()}`
    onSave({ ...draft, enteredBy: draft.enteredBy.trim(), customer: draft.customer.trim(), dni: draft.dni.trim(), phone: draft.phone.trim(), brand: draft.brand.trim(), model: draft.model.trim(), repair: draft.repair.trim(), plate: draft.plate.trim().toUpperCase(), price, id, status: existing?.status ?? 'pending', paidDate: existing?.paidDate ?? null, legacyPaid: existing?.legacyPaid ?? 0, repairStage: existing?.repairStage ?? 'ingresado', payments: existing ? getPayments(existing) : [] })
  }
  return <Modal title={existing ? 'Editar vehículo' : quote ? 'Ingresar vehículo desde presupuesto' : 'Cargar vehículo'} onClose={onClose} wide><form onSubmit={submit} className="space-y-7">
    {quote && <p className="rounded-lg border border-zinc-700 p-3 text-sm text-zinc-300">Revisá los datos del presupuesto y completá los campos faltantes. El estado del presupuesto no cambiará automáticamente.</p>}
    {!existing && <div><Field label="Buscar visita anterior por patente"><input className={`${inputClass} font-mono uppercase`} value={draft.plate} onChange={(e) => update({ plate: e.target.value })} placeholder="AF 123 XY" /></Field>{previous && <div className="mt-2 rounded-lg border border-zinc-700 p-3 text-sm text-zinc-300">Visita encontrada: {previous.customer} · {previous.brand} {previous.model} <button type="button" className="ml-2 text-red-400 underline" onClick={() => update({ customer: previous.customer, dni: previous.dni, phone: previous.phone, brand: previous.brand, model: previous.model })}>Usar datos</button></div>}</div>}
    <section><div className="mb-4 flex items-center gap-2"><span className="font-mono text-xs text-red-400">01</span><h3 className="text-sm font-bold uppercase tracking-wider">Personas a cargo</h3></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Persona que carga *"><select className={inputClass} value={draft.enteredBy} onChange={(e) => update({ enteredBy: e.target.value })} required><option value="">Seleccionar persona</option>{draft.enteredBy && !workshopPeople.includes(draft.enteredBy) && <option value={draft.enteredBy}>{draft.enteredBy}</option>}{workshopPeople.map((person) => <option key={person} value={person}>{person}</option>)}</select></Field><Field label="Responsable de la reparación"><select className={inputClass} value={draft.repairBy ?? ''} onChange={(e) => update({ repairBy: e.target.value })}><option value="">Sin asignar</option>{draft.repairBy && !workshopPeople.includes(draft.repairBy) && <option value={draft.repairBy}>{draft.repairBy}</option>}{workshopPeople.map((person) => <option key={person} value={person}>{person}</option>)}</select></Field></div></section>
    <section><div className="mb-4 flex items-center gap-2"><span className="font-mono text-xs text-red-400">02</span><h3 className="text-sm font-bold uppercase tracking-wider">Datos del cliente</h3></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Nombre y apellido *"><input className={inputClass} value={draft.customer} onChange={(e) => update({ customer: e.target.value })} required /></Field><Field label="DNI *"><input className={inputClass} inputMode="numeric" value={draft.dni} onChange={(e) => update({ dni: e.target.value })} required /></Field><Field label="Número de teléfono *"><input className={inputClass} type="tel" value={draft.phone} onChange={(e) => update({ phone: withPhonePrefix(e.target.value) })} placeholder="+54 221 123 4567" required /></Field></div></section>
    <section><div className="mb-4 flex items-center gap-2"><span className="font-mono text-xs text-red-400">03</span><h3 className="text-sm font-bold uppercase tracking-wider">Datos del vehículo</h3></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Marca *"><input className={inputClass} value={draft.brand} onChange={(e) => update({ brand: e.target.value })} placeholder="Ej. Volkswagen" required /></Field><Field label="Modelo *"><input className={inputClass} value={draft.model} onChange={(e) => update({ model: e.target.value })} placeholder="Ej. Gol" required /></Field><Field label="Patente (opcional)"><input className={`${inputClass} font-mono uppercase`} value={draft.plate} onChange={(e) => update({ plate: e.target.value })} placeholder="AF 123 XY" /></Field><div className="sm:col-span-2"><Field label="¿Qué tiene el auto? / A reparar *"><textarea className={`${inputClass} min-h-28 resize-y`} value={draft.repair} onChange={(e) => update({ repair: e.target.value })} placeholder="Describí el problema o trabajo a realizar..." required /></Field></div><Field label="Fecha de ingreso *"><input className={inputClass} type="date" value={draft.entryDate} onChange={(e) => update({ entryDate: e.target.value })} required /></Field><Field label="Fecha estimada de entrega *"><input className={inputClass} type="date" value={draft.expectedDate} min={draft.entryDate} onChange={(e) => update({ expectedDate: e.target.value })} required /></Field></div></section>
    <section><div className="mb-4 flex items-center gap-2"><span className="font-mono text-xs text-red-400">04</span><h3 className="text-sm font-bold uppercase tracking-wider">Precio y medio de pago</h3></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Precio total del trabajo (ARS) *"><input className={`${inputClass} font-mono`} type="number" min="0.01" step="0.01" value={draft.price} onChange={(e) => update({ price: e.target.value })} placeholder="0,00" required /></Field><Field label="Medio de pago *"><select className={inputClass} value={draft.paymentMethod} onChange={(e) => update({ paymentMethod: e.target.value as PaymentMethod | '' })} required><option value="">Seleccionar medio</option>{paymentMethods.map((method) => <option key={method} value={method}>{method}</option>)}</select></Field></div><p className="mt-3 text-xs leading-5 text-zinc-400">Las señas y pagos se registran después de guardar el vehículo.</p></section>
    {error && <div role="alert" className="rounded-lg border border-red-800 bg-red-950/30 p-3 text-sm text-red-200">{error}</div>}<div className="flex justify-end gap-2 border-t border-zinc-800 pt-5"><button type="button" onClick={onClose} className={secondaryClass}>Cancelar</button><button type="submit" className={primaryClass}><Check size={16} /> {existing ? 'Guardar cambios' : 'Guardar vehículo'}</button></div>
  </form></Modal>
}
function ReceiptModal({ order, onClose, onDownload, onShare }: { order: VehicleOrder; onClose: () => void; onDownload: () => void; onShare: () => void }) {
  return <Modal title="Comprobante del trabajo" onClose={onClose}><div className="rounded-lg bg-white p-5 text-zinc-900"><h3 className="text-xl font-bold">Taller M-T-G</h3><p className="mt-1 text-xs text-zinc-600">Documento no fiscal. No reemplaza una factura autorizada por ARCA.</p><div className="space-y-2 py-4 text-sm"><InfoRow label="Cliente" value={order.customer} /><InfoRow label="Vehículo" value={[order.brand, order.model, order.plate].filter(Boolean).join(' · ')} /><InfoRow label="Trabajo" value={order.repair} /><InfoRow label="Total" value={formatMoney(order.price)} /><InfoRow label="Abonado" value={formatMoney(paidTotal(order))} /><InfoRow label="Saldo" value={formatMoney(balance(order))} /></div></div><p className="mt-3 text-xs text-zinc-400">Compartir abre las aplicaciones compatibles del celular; elegí WhatsApp. Si no está disponible, descargá el PDF y adjuntalo manualmente.</p><div className="mt-5 flex flex-wrap justify-end gap-2"><button onClick={onClose} className={secondaryClass}>Cerrar</button><button onClick={onShare} className={secondaryClass}>Compartir PDF</button><button onClick={onDownload} className={primaryClass}><FileDown size={16} /> Descargar PDF</button></div></Modal>
}

function PaymentModal({ order, onClose, onSave }: { order: VehicleOrder; onClose: () => void; onSave: (payment: Payment) => void }) {
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<PaymentMethod | ''>(order.paymentMethod)
  const [date, setDate] = useState(localDate())
  const [error, setError] = useState('')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const value = roundMoney(Number(amount))
    if (!Number.isFinite(value) || value <= 0 || value > balance(order) || !method || !date) { setError('Ingresá una fecha, medio y monto válido que no supere el saldo.'); return }
    const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('')
    onSave({ id, amount: value, date, method })
  }
  return <Modal title="Registrar pago o seña" onClose={onClose}><form onSubmit={submit} className="space-y-4"><div className="rounded-lg border border-zinc-700 p-3 text-sm"><InfoRow label="Cliente" value={order.customer} /><InfoRow label="Saldo pendiente" value={formatMoney(balance(order))} /></div><Field label="Monto (ARS)"><input className={inputClass} type="number" step="0.01" min="0.01" max={balance(order)} value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field><Field label="Fecha de pago"><input className={inputClass} type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field><Field label="Medio de pago"><select className={inputClass} value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod | '')} required><option value="">Seleccionar</option>{paymentMethods.map((item) => <option key={item}>{item}</option>)}</select></Field>{error && <p role="alert" className="text-sm text-red-300">{error}</p>}<div className="flex justify-end gap-2"><button type="button" className={secondaryClass} onClick={onClose}>Cancelar</button><button type="submit" className={primaryClass}>Guardar pago</button></div></form></Modal>
}

function HistoryModal({ order, orders, onClose }: { order: VehicleOrder; orders: VehicleOrder[]; onClose: () => void }) {
  const plate = normalizePlate(order.plate)
  const dni = order.dni.replace(/\D/g, '')
  const visits = orders.filter((item) => item.id === order.id || (plate.length >= 6 && normalizePlate(item.plate) === plate) || (dni.length >= 6 && item.dni.replace(/\D/g, '') === dni)).sort((a, b) => b.entryDate.localeCompare(a.entryDate))
  return <Modal title="Ficha e historial" onClose={onClose} wide><div className="mb-4 space-y-1 text-sm text-zinc-300"><p><b>Cliente:</b> {order.customer} · DNI {order.dni || 'sin registrar'}</p><p><b>Teléfono:</b> {order.phone || 'sin registrar'}</p><p><b>Vehículo:</b> {order.brand} {order.model} · {order.plate || 'sin patente'}</p></div><p className="mb-3 text-xs text-zinc-400">Visitas relacionadas por patente o DNI. Revisá los datos si cambió el propietario.</p><div className="space-y-3">{visits.map((visit) => <div key={visit.id} className="rounded-lg border border-zinc-700 p-4 text-sm"><div className="font-semibold">{formatDate(visit.entryDate)} · {visit.brand} {visit.model} {visit.plate}</div><p className="mt-2 whitespace-pre-wrap text-zinc-300">{visit.repair}</p><div className="mt-2 text-zinc-400">Precio: {formatMoney(visit.price)} · Abonado: {formatMoney(paidTotal(visit))} · Saldo: {formatMoney(balance(visit))}</div>{visit.legacyPaid > 0 && <div className="mt-1 text-xs text-amber-300">Pago previo sin fecha: {formatMoney(visit.legacyPaid)}</div>}{getPayments(visit).map((payment) => <div key={payment.id} className="mt-1 text-xs text-zinc-400">{formatDate(payment.date)} · {payment.method || 'Medio sin registrar'} · {formatMoney(payment.amount)}</div>)}</div>)}</div></Modal>
}

function currentISOWeek(): string {
  const today = new Date()
  const thursday = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()))
  const weekday = thursday.getUTCDay() || 7
  thursday.setUTCDate(thursday.getUTCDate() + 4 - weekday)
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

function isoWeekRange(week: string): { start: string; end: string } {
  const match = /^(\d{4})-W(\d{2})$/.exec(week)
  if (!match) throw new Error('La semana seleccionada no es válida.')
  const year = Number(match[1])
  const weekNumber = Number(match[2])
  if (weekNumber < 1 || weekNumber > 53) throw new Error('La semana seleccionada no es válida.')
  const monday = new Date(Date.UTC(year, 0, 4))
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7) + (weekNumber - 1) * 7)
  const saturday = new Date(monday)
  saturday.setUTCDate(saturday.getUTCDate() + 5)
  return { start: monday.toISOString().slice(0, 10), end: saturday.toISOString().slice(0, 10) }
}

function IncomePage({ orders, month, setMonth, totalMonth, paidThisMonth, onAssign }: { orders: VehicleOrder[]; month: string; setMonth: (month: string) => void; totalMonth: number; paidThisMonth: number; onAssign: (order: VehicleOrder) => void }) {
  const [period, setPeriod] = useState<'month' | 'week'>('month')
  const [week, setWeek] = useState(currentISOWeek)
  const [date, setDate] = useState('')
  const [method, setMethod] = useState('')
  const weekRange = isoWeekRange(week)
  const weekPayments = orderPayments(orders).filter(({ payment }) => payment.date >= weekRange.start && payment.date <= weekRange.end)
  const payments = orderPayments(orders).filter(({ payment }) => {
    const inPeriod = period === 'month'
      ? payment.date.startsWith(`${month}-`)
      : payment.date >= weekRange.start && payment.date <= weekRange.end
    return inPeriod && (!date || payment.date === date) && (!method || payment.method === method)
  }).sort((a, b) => b.payment.date.localeCompare(a.payment.date))
  const filteredTotal = roundMoney(payments.reduce((sum, { payment }) => sum + payment.amount, 0))
  const totalWeek = roundMoney(weekPayments.reduce((sum, { payment }) => sum + payment.amount, 0))
  const responsibleTotals = [...payments.reduce((totals, { order, payment }) => {
    const responsible = order.repairBy?.trim() || 'Sin asignar'
    totals.set(responsible, (totals.get(responsible) ?? 0) + payment.amount)
    return totals
  }, new Map<string, number>()).entries()].sort(([first], [second]) => first.localeCompare(second, 'es-AR'))
  return <>
    <PageHeader eyebrow="CONTROL DE COBRANZAS" title="Ingresos mensuales" description="Consultá lo cobrado por mes o por semana, según la fecha real de cada pago." />
    <div className="mb-5 flex flex-wrap items-end gap-3">
      <div><span className="mb-2 block text-sm text-zinc-300">Período</span><div className="flex rounded-lg border border-zinc-700 bg-zinc-900 p-1"><button type="button" aria-pressed={period === 'month'} onClick={() => { setPeriod('month'); setDate('') }} className={`rounded-md px-3 py-2 text-sm ${period === 'month' ? 'bg-red-600 font-semibold text-white' : 'text-zinc-300 hover:bg-zinc-800'}`}>Mensual</button><button type="button" aria-pressed={period === 'week'} onClick={() => { setPeriod('week'); setDate('') }} className={`rounded-md px-3 py-2 text-sm ${period === 'week' ? 'bg-red-600 font-semibold text-white' : 'text-zinc-300 hover:bg-zinc-800'}`}>Semanal</button></div></div>
      {period === 'month' ? <label className="text-sm text-zinc-300">Mes<input aria-label="Mes de ingresos" type="month" value={month} onChange={(event) => { setMonth(event.target.value); setDate('') }} className={inputClass} /></label> : <label className="text-sm text-zinc-300">Semana<input aria-label="Semana de ingresos" type="week" value={week} onChange={(event) => { setWeek(event.target.value); setDate('') }} className={inputClass} /><span className="mt-1 block text-xs text-zinc-500">Lunes {formatDate(weekRange.start)} a sábado {formatDate(weekRange.end)}. No incluye domingos.</span></label>}
      <label className="text-sm text-zinc-300">Día específico<input aria-label="Día de pago" type="date" value={date} onChange={(event) => setDate(event.target.value)} className={inputClass} /></label>
      <label className="text-sm text-zinc-300">Medio de pago<select aria-label="Filtrar medio de pago" value={method} onChange={(event) => setMethod(event.target.value)} className={inputClass}><option value="">Todos</option>{paymentMethods.map((item) => <option key={item}>{item}</option>)}</select></label>
    </div>
    <div className="mb-6 grid gap-4 sm:grid-cols-3">
      <Stat icon={Wallet} label={period === 'month' ? 'Total del mes' : 'Total de la semana'} value={formatMoney(period === 'month' ? totalMonth : totalWeek)} note={period === 'month' ? 'Todos los medios de pago' : `Lunes ${formatDate(weekRange.start)} a sábado ${formatDate(weekRange.end)}`} />
      <Stat icon={CreditCard} label="Total filtrado" value={formatMoney(filteredTotal)} note={`${payments.length} pagos encontrados`} />
      <Stat icon={CheckCircle2} label={period === 'month' ? 'Entregados este mes' : 'Pagos registrados en la semana'} value={String(period === 'month' ? paidThisMonth : weekPayments.length)} note={period === 'month' ? 'Según fecha de entrega' : 'Cobros registrados en la app'} />
    </div>
    {responsibleTotals.length > 0 && <section className="mb-6 rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
      <h2 className="text-base font-semibold">Cobrado por responsable</h2>
      <p className="mt-1 text-xs text-zinc-400">Importes del período y filtros seleccionados, agrupados por responsable de la reparación. Cambiar el responsable actualiza también los cobros anteriores.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{responsibleTotals.map(([responsible, amount]) => <div key={responsible} className="flex items-center justify-between gap-3 rounded-lg border border-zinc-700 bg-zinc-950 p-4"><span className="rounded-md bg-red-600/15 px-2.5 py-1.5 text-sm font-semibold text-red-300">{responsible}</span><span className="font-mono text-sm font-bold tabular-nums">{formatMoney(roundMoney(amount))}</span></div>)}</div>
    </section>}
    <div className="space-y-3">
      {payments.map(({ order, payment }) => <article key={`${order.id}-${payment.id}`} className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2"><span className="inline-flex rounded-md bg-red-600/15 px-2.5 py-1 text-xs font-semibold text-red-300">Reparación: {order.repairBy || 'Sin asignar'}</span><button type="button" onClick={() => onAssign(order)} className="text-xs text-zinc-300 underline">Asignar responsable</button></div>
            <div className="font-semibold">{order.customer} · {order.brand} {order.model}</div>
            <div className="mt-1 text-xs text-zinc-400">{formatDate(payment.date)} · {payment.method || 'Medio sin registrar'} · {order.plate || 'Sin patente'}</div>
            <div className="mt-1 text-xs text-zinc-400">Cargado por: {order.enteredBy || 'Sin registrar'}</div>
          </div>
          <div className="font-mono font-semibold">{formatMoney(payment.amount)}</div>
        </div>
      </article>)}
      {payments.length === 0 && <p className="rounded-lg border border-zinc-800 p-6 text-center text-sm text-zinc-400">No hay pagos para los filtros seleccionados.</p>}
    </div>
    {orders.some((order) => order.legacyPaid > 0) && <p className="mt-4 text-sm text-amber-300">Los pagos antiguos sin fecha no se incluyen en los ingresos por período.</p>}
  </>
}

export default App
