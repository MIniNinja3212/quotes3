import { useMemo, useState } from 'react'
import { getSupabase, getSupabaseTable } from './lib/supabaseClient'

type BasicInfo = {
  initials: string
  surname: string
  email: string
  phone: string
  budget?: string
}

type Dependants = {
  adults: number
  children: number
}

type Comms = {
  wantsFollowUp: boolean | null
  method: 'email' | 'phone' | null
  callTime: string // HH:MM
}

type Coverage = {
  age: string
  yearsCovered: string
  adultDependants: Array<{ age: string; yearsCovered: string }>
}

type Selection = {
  gapCover: boolean
  traditionalPlans: Array<'standard' | 'standard-select' | 'primary' | 'primary-select'>
  edgePlans: Array<'bonstart' | 'bonstart-plus'>
  savingsPlans: Array<'bonsave' | 'bonfit-select' | 'boncomprehensive' | 'boncomplete' | 'bonclassic'>
  hospitalPlans: Array<'bonessential' | 'bonessential-select' | 'hospital-standard'>
  incomePlans: Array<'boncap-0-11250' | 'boncap-11251-18250' | 'boncap-18251-23740' | 'boncap-23741-plus'>
}

type Intake = BasicInfo & Dependants & Comms & Coverage & Selection

const initialData: Intake = {
  initials: '',
  surname: '',
  email: '',
  phone: '',
  budget: '',
  adults: 0,
  children: 0,
  wantsFollowUp: null,
  method: null,
  callTime: '',
  age: '',
  yearsCovered: '',
  adultDependants: [],
  gapCover: false,
  traditionalPlans: [],
  edgePlans: [],
  savingsPlans: [],
  hospitalPlans: [],
  incomePlans: []
}

export default function App() {
  const [step, setStep] = useState(0)
  const [data, setData] = useState<Intake>(initialData)
  const [ccMe] = useState(false)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [touched, setTouched] = useState({ initials: false, surname: false, email: false, method: false, age: false, yearsCovered: false })
  const [tDepAge, setTDepAge] = useState<boolean[]>([])
  const [tDepYears, setTDepYears] = useState<boolean[]>([])
  const [openAcc, setOpenAcc] = useState<Record<string, boolean>>({})
  function toggleAccordion(key: string) {
    setOpenAcc(prev => {
      const willOpen = !prev[key]
      if (!willOpen) return {}
      return { [key]: true }
    })
  }

  // Download PDF feature removed for this build

  async function uploadToCompany() {
    const endpoint = import.meta.env.VITE_UPLOAD_ENDPOINT as string | undefined
    if (!endpoint) {
      alert('Upload endpoint not configured. Please set VITE_UPLOAD_ENDPOINT.')
      return
    }
    const payload = {
      summary: buildSummaryItems(),
      gapCover: data.gapCover ? computeGapPrice() : 0,
      total: buildSummaryItems().reduce((s, i) => s + i.total, 0) + (data.gapCover ? computeGapPrice() : 0),
      person: {
        name: `${data.initials} ${data.surname}`.trim(),
        email: data.email,
        phone: data.phone,
        age: data.age,
        adults: data.adults,
        children: data.children,
      },
      followUp: data.wantsFollowUp ? { method: data.method, callTime: data.callTime || null } : null,
      timestamp: new Date().toISOString()
    }
    try {
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      if (!res.ok) throw new Error('Failed to upload')
      alert('Details sent to the company successfully.')
      try { await saveToSupabase('upload') } catch {}
    } catch (e) {
      alert('Failed to upload to the company. Please try again later.')
    }
  }

  // Email helpers removed for this build

  // Map selected plans to brochure URLs in /public/brochures
  function brochureUrlsForSelection(): string[] {
    const base = window.location.origin
    const urls: string[] = []
    const tradMap: Record<string, string> = {
      'standard': `${base}/brochures/traditional-standard.pdf`,
      'standard-select': `${base}/brochures/traditional-standard-select.pdf`,
      'primary': `${base}/brochures/traditional-primary.pdf`,
      'primary-select': `${base}/brochures/traditional-primary-select.pdf`,
    }
    data.traditionalPlans.forEach(k => tradMap[k] && urls.push(tradMap[k]))

    const edgeMap: Record<string, string> = {
      'bonstart': `${base}/brochures/edge-bonstart.pdf`,
      'bonstart-plus': `${base}/brochures/edge-bonstart-plus.pdf`,
    }
    data.edgePlans.forEach(k => edgeMap[k] && urls.push(edgeMap[k]))

    const savingsMap: Record<string, string> = {
      'bonsave': `${base}/brochures/savings-bonsave.pdf`,
      'bonfit-select': `${base}/brochures/savings-bonfit-select.pdf`,
      'boncomprehensive': `${base}/brochures/savings-boncomprehensive.pdf`,
      'boncomplete': `${base}/brochures/savings-boncomplete.pdf`,
      'bonclassic': `${base}/brochures/savings-bonclassic.pdf`,
    }
    data.savingsPlans.forEach(k => savingsMap[k] && urls.push(savingsMap[k]))

    const hospitalMap: Record<string, string> = {
      'bonessential': `${base}/brochures/hospital-bonessential.pdf`,
      'bonessential-select': `${base}/brochures/hospital-bonessential-select.pdf`,
      'hospital-standard': `${base}/brochures/hospital-standard.pdf`,
    }
    data.hospitalPlans.forEach(k => hospitalMap[k] && urls.push(hospitalMap[k]))

    const incomeMap: Record<string, string> = {
      'boncap-0-11250': `${base}/brochures/income-boncap-0-11250.pdf`,
      'boncap-11251-18250': `${base}/brochures/income-boncap-11251-18250.pdf`,
      'boncap-18251-23740': `${base}/brochures/income-boncap-18251-23740.pdf`,
      'boncap-23741-plus': `${base}/brochures/income-boncap-23741-plus.pdf`,
    }
    data.incomePlans.forEach(k => incomeMap[k] && urls.push(incomeMap[k]))

    return urls
  }

  // Email feature removed for this build

  // Save full submission to Supabase
  async function saveToSupabase(reason: 'email' | 'upload' | 'manual' | 'upload_after_email' = 'manual') {
    const supabase = getSupabase()
    if (!supabase) {
      setToast({ type: 'error', message: 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' })
      return
    }
    const table = getSupabaseTable()
    const summaryItems = buildSummaryItems()
    const gapPrice = data.gapCover ? computeGapPrice() : 0
    const total = summaryItems.reduce((s, i) => s + i.total, 0) + gapPrice
    const brochures = brochureUrlsForSelection()
    const fullName = `${data.initials} ${data.surname}`.trim()
    const row = {
      reference: refId,
      email: data.email || null,
      full_name: fullName || null,
      initials: data.initials || null,
      surname: data.surname || null,
      phone: data.phone || null,
      age: data.age || null,
      years_covered_main: (data as any).yearsCovered || null,
      adults_count: data.adults,
      children_count: data.children,
      budget: data.budget || null,
      wants_follow_up: data.wantsFollowUp,
      contact_method: data.wantsFollowUp ? data.method : null,
      call_time: data.method === 'phone' ? (data.callTime || null) : null,
      gap_cover: data.gapCover,
      gap_cover_price: gapPrice,
      total,
      reason,
      date: refDate,
      timestamp: new Date().toISOString(),
      traditional_plans: data.traditionalPlans,
      edge_plans: data.edgePlans,
      savings_plans: data.savingsPlans,
      hospital_plans: data.hospitalPlans,
      income_plans: data.incomePlans,
      brochures,
      adult_dependants: data.adultDependants,
      summary: summaryItems,
      cc_me: ccMe,
    }
    const { error } = await supabase.from(table).insert([row])
    if (error) throw error
    setToast({ type: 'success', message: 'Saved to Supabase.' })
  }

  // Compute detailed breakdown from a simple rate
  function breakdownFromRate(rate: { main: number; adult: number; child: number }) {
    const ljpPercent = (age: number, yearsCovered: number): number => {
      if (age < 35) return 0
      const yearsSince35 = Math.max(0, age - 35)
      const yearsUncovered = Math.max(0, yearsSince35 - Math.max(0, yearsCovered))
      if (yearsUncovered >= 25) return 0.75
      if (yearsUncovered >= 15) return 0.50
      if (yearsUncovered >= 5) return 0.25
      if (yearsUncovered >= 1) return 0.05
      return 0
    }
    const mainAdj = Math.round(rate.main * (1 + ljpPercent(Number(data.age || 0), Number(data.yearsCovered || 0))))
    const adultsTotal = data.adultDependants.reduce((sum, dep) => sum + Math.round(rate.adult * (1 + ljpPercent(Number(dep.age || 0), Number(dep.yearsCovered || 0)))), 0)
    const childrenTotal = data.children * rate.child
    const total = mainAdj + adultsTotal + childrenTotal
    return { mainAdj, adultsTotal, childrenTotal, childUnit: rate.child, total }
  }

  // Build selected plans summary entries
  function buildSummaryItems() {
    const items: Array<{ key: string; category: string; name: string; total: number; detail: { mainAdj: number; adultsTotal: number; childrenTotal: number; childUnit: number } }> = []
    const tradMap: Record<string, { name: string }> = {
      'standard': { name: 'Standard' },
      'standard-select': { name: 'Standard Select' },
      'primary': { name: 'Primary' },
      'primary-select': { name: 'Primary Select' },
    }
    data.traditionalPlans.forEach(id => {
      const rates = {
        standard: { main: 5439, adult: 4715, child: 1596 },
        'standard-select': { main: 4915, adult: 4253, child: 1439 },
        primary: { main: 3307, adult: 2587, child: 1052 },
        'primary-select': { main: 2946, adult: 2304, child: 936 },
      } as const
      const r = rates[id as keyof typeof rates]
      const det = breakdownFromRate(r)
      items.push({ key: `traditional:${id}`, category: 'Traditional Options', name: tradMap[id].name, total: det.total, detail: det })
    })

    const edge = [
      { id: 'bonstart', name: 'BonStart', rate: { main:1498, adult:1498, child:1498 } },
      { id: 'bonstart-plus', name: 'BonStart Plus', rate: { main:1907, adult:1813, child:840 } },
    ] as const
    data.edgePlans.forEach(id => {
      const plan = edge.find(p => p.id === id)
      if (plan) {
        const det = breakdownFromRate(plan.rate)
        items.push({ key: `edge:${id}`, category: 'Edge Options', name: plan.name, total: det.total, detail: det })
      }
    })

    const savings = [
      { id: 'bonsave', name: 'BonSave', rate: { main:3782, adult:2859, child:1132 } },
      { id: 'bonfit-select', name: 'BonFit Select', rate: { main:2524, adult:1890, child:849 } },
      { id: 'boncomprehensive', name: 'BonComprehensive', rate: { main:11321, adult:10676, child:2306 } },
      { id: 'boncomplete', name: 'BonComplete', rate: { main:6040, adult:4838, child:1639 } },
      { id: 'bonclassic', name: 'BonClassic', rate: { main:7453, adult:6398, child:1840 } },
    ] as const
    data.savingsPlans.forEach(id => {
      const plan = savings.find(p => p.id === id)
      if (plan) {
        const det = breakdownFromRate(plan.rate)
        items.push({ key: `savings:${id}`, category: 'Savings Options', name: plan.name, total: det.total, detail: det })
      }
    })

    const hospital = [
      { id: 'bonessential', name: 'BonEssential', rate: { main:2509, adult:1854, child:811 } },
      { id: 'bonessential-select', name: 'BonEssential Select', rate: { main:2192, adult:1606, child:723 } },
      { id: 'hospital-standard', name: 'Hospital Standard', rate: { main:3252, adult:2739, child:1236 } },
    ] as const
    data.hospitalPlans.forEach(id => {
      const plan = hospital.find(p => p.id === id)
      if (plan) {
        const det = breakdownFromRate(plan.rate)
        items.push({ key: `hospital:${id}`, category: 'Hospital Options', name: plan.name, total: det.total, detail: det })
      }
    })

    const income = [
      { id: 'boncap-0-11250', name: 'BonCap (R0–R11 250)', rate: { main:1554, adult:1554, child:732 } },
      { id: 'boncap-11251-18250', name: 'BonCap (R11 251–R18 250)', rate: { main:1897, adult:1897, child:872 } },
      { id: 'boncap-18251-23740', name: 'BonCap (R18 251–R23 740)', rate: { main:3058, adult:3058, child:1157 } },
      { id: 'boncap-23741-plus', name: 'BonCap (R23 741+)', rate: { main:3753, adult:3753, child:1424 } },
    ] as const
    data.incomePlans.forEach(id => {
      const plan = income.find(p => p.id === id)
      if (plan) {
        const det = breakdownFromRate(plan.rate)
        items.push({ key: `income:${id}`, category: 'Income Based Options', name: plan.name, total: det.total, detail: det })
      }
    })

    return items
  }

  function chipsForSummary(key: string): string[] {
    const [cat, id] = key.split(':')
    if (cat === 'traditional') {
      const map: Record<string, string[]> = {
        'standard': ['Comprehensive Hospital Cover', 'GP Consultations', 'Dental & Optical'],
        'standard-select': ['Network Hospital Cover', 'Limited GP Benefits', 'Dental & Optical'],
        'primary': ['Day-to-day Benefits', 'Savings Component', 'Emergency Services'],
        'primary-select': ['Network Hospital Cover', 'Limited GP Benefits', 'Emergency Services'],
      }
      return map[id] || []
    }
    if (cat === 'edge') {
      const map: Record<string, string[]> = {
        'bonstart': ['Entry-level cover'],
        'bonstart-plus': ['Enhanced entry-level'],
      }
      return map[id] || []
    }
    if (cat === 'savings') {
      return ['Savings-based cover']
    }
    if (cat === 'hospital') {
      return ['Hospital cover']
    }
    if (cat === 'income') {
      return ['Income-based option']
    }
    return []
  }
  function anyEligibleCategories() {
    return (
      hasEligibleForCategory('traditional') ||
      hasEligibleForCategory('edge') ||
      hasEligibleForCategory('savings') ||
      hasEligibleForCategory('hospital') ||
      hasEligibleForCategory('income')
    )
  }

  // Budget filter: show plans within budget or up to 10% above
  function withinBudget(total: number) {
    const b = Number(data.budget || '')
    if (!b) return true
    const limit = b * 1.15
    return total <= limit
  }
  function hasEligibleForCategory(key: 'traditional' | 'edge' | 'savings' | 'hospital' | 'income') {
    if (!data.budget) return true
    if (key === 'traditional') {
      const ids = ['standard','standard-select','primary','primary-select'] as const
      return ids.some(id => withinBudget(computeTraditionalTotal(id).total))
    }
    if (key === 'edge') {
      const items = [
        { rate: { main:1498, adult:1498, child:1498 } },
        { rate: { main:1907, adult:1813, child:840 } },
      ]
      return items.some(p => withinBudget(computeFromRate(p.rate).total))
    }
    if (key === 'savings') {
      const items = [
        { rate: { main:3782, adult:2859, child:1132 } },
        { rate: { main:2524, adult:1890, child:849 } },
        { rate: { main:11321, adult:10676, child:2306 } },
        { rate: { main:6040, adult:4838, child:1639 } },
        { rate: { main:7453, adult:6398, child:1840 } },
      ]
      return items.some(p => withinBudget(computeFromRate(p.rate).total))
    }
    if (key === 'hospital') {
      const items = [
        { rate: { main:2509, adult:1854, child:811 } },
        { rate: { main:2192, adult:1606, child:723 } },
        { rate: { main:3252, adult:2739, child:1236 } },
      ]
      return items.some(p => withinBudget(computeFromRate(p.rate).total))
    }
    const items = [
      { rate: { main:1554, adult:1554, child:732 } },
      { rate: { main:1897, adult:1897, child:872 } },
      { rate: { main:3058, adult:3058, child:1157 } },
      { rate: { main:3753, adult:3753, child:1424 } },
    ]
    return items.some(p => withinBudget(computeFromRate(p.rate).total))
  }
  function toggleSelect<K extends keyof Selection>(key: K, id: string) {
    setData(prev => {
      const list = new Set<string>(prev[key] as unknown as string[])
      if (list.has(id)) list.delete(id)
      else list.add(id)
      return { ...prev, [key]: Array.from(list) } as Intake
    })
  }
  const steps = [
    { label: 'Personal Details' },
    { label: 'Coverage History' },
    { label: 'Coverage Selection' },
    { label: 'Your Quote' }
  ]

  const refId = useMemo(() => {
    const base = Math.floor(Date.now() / 1000).toString(36).toUpperCase()
    return `Q-${base}`
  }, [])
  const refDate = useMemo(() => new Date().toLocaleDateString(), [])

  const canNext = useMemo(() => {
    if (step === 0) {
      return (
        data.initials.trim().length > 0 &&
        data.surname.trim().length > 0 &&
        /^\S+@\S+\.\S+$/.test(data.email.trim()) &&
        (
          data.wantsFollowUp ? data.method !== null : true
        )
      )
    }

    if (step === 1) {
      // Require main age
      const mainAgeOk = String(data.age || '').trim() !== '' && Number(data.age) > 0 && Number(data.age) <= 120
      const mainYearsOk = Number(data.age) >= 35 ? String(data.yearsCovered || '').trim() !== '' : true
      // Require each adult dependant age; if age >=35 then yearsCovered required
      const depsOk = data.adultDependants.length === data.adults && data.adultDependants.every(d => {
        const ageOk = String(d.age || '').trim() !== '' && Number(d.age) > 0 && Number(d.age) <= 120
        const yrsOk = Number(d.age) >= 35 ? String(d.yearsCovered || '').trim() !== '' : true
        return ageOk && yrsOk
      })
      return mainAgeOk && mainYearsOk && depsOk
    }
    if (step === 2) {
      // Require at least one plan selected before proceeding to Quote
      return (
        data.traditionalPlans.length > 0 ||
        data.edgePlans.length > 0 ||
        data.savingsPlans.length > 0 ||
        data.hospitalPlans.length > 0 ||
        data.incomePlans.length > 0
      )
    }
    return true
  }, [step, data])

  // Generic calculator using a rate object
  function computeFromRate(rate: { main: number; adult: number; child: number }) {
    const ljpPercent = (age: number, yearsCovered: number): number => {
      if (age < 35) return 0
      const yearsSince35 = Math.max(0, age - 35)
      const yearsUncovered = Math.max(0, yearsSince35 - Math.max(0, yearsCovered))
      if (yearsUncovered >= 25) return 0.75
      if (yearsUncovered >= 15) return 0.50
      if (yearsUncovered >= 5) return 0.25
      if (yearsUncovered >= 1) return 0.05
      return 0
    }
    const baseMain = rate.main
    const mainPenalty = ljpPercent(Number(data.age || 0), Number(data.yearsCovered || 0))
    const main = Math.round(baseMain * (1 + mainPenalty))
    const adults = data.adultDependants.reduce((sum, dep) => {
      const p = ljpPercent(Number(dep.age || 0), Number(dep.yearsCovered || 0))
      return sum + Math.round(rate.adult * (1 + p))
    }, 0)
    const children = data.children * rate.child
    const total = main + adults + children
    return { total, breakdown: { baseMain, adults: rate.adult, children: rate.child } }
  }

  // Gap Cover pricing rules (display-only on step 3; added to totals on summary later)
  function computeGapPrice() {
    const members = 1 + data.adults + data.children
    const mainAge = Number(data.age || 0)
    const depAdultAges = data.adultDependants.map(d => Number(d.age || 0))
    const over65Count = [mainAge, ...depAdultAges].filter(a => a >= 65).length

    if (members === 1) {
      if (mainAge >= 65) return 753
      if (mainAge < 30) return 266
      return 343
    }

    // Family rate base + add-on for each 65+ member
    return 394 + over65Count * 753
  }

  // Helper: currency format and total pricing with placeholders for future LJP
  function formatR(value: number) {
    return 'R' + value.toLocaleString('en-ZA')
  }

  function computeTraditionalTotal(plan: 'standard' | 'standard-select' | 'primary' | 'primary-select') {
    const rates = {
      standard: { main: 5439, adult: 4715, child: 1596 },
      'standard-select': { main: 4915, adult: 4253, child: 1439 },
      primary: { main: 3307, adult: 2587, child: 1052 },
      'primary-select': { main: 2946, adult: 2304, child: 936 },
    } as const
    const r = rates[plan]
    // South African LJP calculation per adult: based on years without cover since 35
    const ljpPercent = (age: number, yearsCovered: number): number => {
      if (age < 35) return 0
      const yearsSince35 = Math.max(0, age - 35)
      const yearsUncovered = Math.max(0, yearsSince35 - Math.max(0, yearsCovered))
      if (yearsUncovered >= 25) return 0.75
      if (yearsUncovered >= 15) return 0.50
      if (yearsUncovered >= 5) return 0.25
      if (yearsUncovered >= 1) return 0.05
      return 0
    }

    const mainPenalty = ljpPercent(Number(data.age || 0), Number(data.yearsCovered || 0))
    const baseMain = r.main
    const main = Math.round(baseMain * (1 + mainPenalty))

    // Adult dependants calculated individually
    const adults = data.adultDependants.reduce((sum, dep) => {
      const p = ljpPercent(Number(dep.age || 0), Number(dep.yearsCovered || 0))
      return sum + Math.round(r.adult * (1 + p))
    }, 0)
    const children = data.children * r.child
    const total = main + adults + children
    return { total, breakdown: { main, baseMain, adults: r.adult, children: r.child } }
  }

  const errors = useMemo(() => {
    const emailValid = /^\S+@\S+\.\S+$/.test(data.email.trim())
    return {
      initials: data.initials.trim() === '' ? 'Please enter your initials' : '',
      surname: data.surname.trim() === '' ? 'Please enter your surname' : '',
      email: emailValid ? '' : 'Please enter a valid email address',
      method: data.wantsFollowUp && !data.method ? 'Please choose Email or Phone' : '',
      age: (() => {
        const v = (data as any).age
        if (step === 1 && (v === undefined || String(v).trim() === '')) return 'Please enter your age'
        if (v !== undefined && String(v).trim() !== '' && (Number(v) <= 0 || Number(v) > 120)) return 'Please enter a valid age'
        return ''
      })(),
      yearsCovered: (() => {
        if (step !== 1) return ''
        if (Number(data.age) >= 35 && String(data.yearsCovered || '').trim() === '') return 'Please enter approximate years with coverage'
        return ''
      })()
    }
  }, [data, step])

  // Ensure dependant arrays match adults count
  function syncDependants() {
    const count = data.adults
    if (data.adultDependants.length !== count) {
      const next = [...data.adultDependants]
      while (next.length < count) next.push({ age: '', yearsCovered: '' })
      while (next.length > count) next.pop()
      setData(prev => ({ ...prev, adultDependants: next }))
    }
    if (tDepAge.length !== count) {
      const na = [...tDepAge]
      while (na.length < count) na.push(false)
      while (na.length > count) na.pop()
      setTDepAge(na)
    }
    if (tDepYears.length !== count) {
      const ny = [...tDepYears]
      while (ny.length < count) ny.push(false)
      while (ny.length > count) ny.pop()
      setTDepYears(ny)
    }
  }

  function update<K extends keyof Intake>(key: K, value: Intake[K]) {
    setData(prev => ({ ...prev, [key]: value }))
  }

  function resetComms() {
    setData(prev => ({ ...prev, method: null, callTime: '' }))
    setTouched(prev => ({ ...prev, method: true }))
  }

  function handleContinue() {
    if (!canNext) {
      setTouched({
        initials: true,
        surname: true,
        email: true,
        method: true,
        age: true,
        yearsCovered: true,
      })
      setTDepAge(arr => arr.map(() => true))
      setTDepYears(arr => arr.map(() => true))
      return
    }
    setStep(s => Math.min(3, s + 1))
  }

  return (
    <div className="container">
      {/* Top stepper */}
      <div className="stepper" role="navigation" aria-label="Progress">
        {steps.map((s, i) => (
          <div key={i} className="step">
            <div className={`step-index ${i === step ? 'active' : i < step ? 'done' : ''}`}>{i + 1}</div>
            <div className={`step-label ${i === step ? 'active' : ''}`}>{s.label}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-header">
          {step === 0 && (
            <>
              <div className="icon-badge" aria-hidden>👤</div>
              <h1 className="title">Personal Information</h1>
              <p className="subtitle">Please provide your details to get started with your medical cover quote</p>
            </>
          )}
          {step === 1 && (
            <>
              <div className="icon-badge" aria-hidden>⚠️</div>
              <h1 className="title">Coverage History</h1>
              <p className="subtitle">Help us determine if any late joiner penalties apply to your coverage</p>
            </>
          )}
          {step === 2 && (
            <>
              <div className="icon-badge" aria-hidden>🛡️</div>
              <h1 className="title">Choose Your Medical Cover</h1>
              <p className="subtitle">Select all the options you are interested in to compare them.</p>
            </>
          )}
          {step === 3 && (
            <>
              <div className="icon-badge" aria-hidden>🧾</div>
              <h1 className="title">Your Quote is Ready!</h1>
              <p className="subtitle">Review your personalized medical cover quote comparison below</p>
              <div className="muted" style={{marginTop: 6}}>Reference: <strong>{refId}</strong> • Date: <strong>{refDate}</strong></div>
            </>
          )}
        </div>

        {step === 0 && (
          <div className="form">
            {/* Personal info grid */}
            <div className="grid-2">
              <div className="field">
                <label className="label" htmlFor="initials">Initials <span className="required">*</span></label>
                <input id="initials" required className={`input ${touched.initials && errors.initials ? 'error' : ''} ${touched.initials && !errors.initials ? 'success' : ''}`} placeholder="e.g. J.D." value={data.initials} onChange={e => update('initials', e.target.value)} onBlur={() => setTouched(p => ({ ...p, initials: true }))} />
                {touched.initials && errors.initials && <div className="error-text">{errors.initials}</div>}
              </div>
              <div className="field">
                <label className="label" htmlFor="surname">Surname <span className="required">*</span></label>
                <input id="surname" required className={`input ${touched.surname && errors.surname ? 'error' : ''} ${touched.surname && !errors.surname ? 'success' : ''}`} placeholder="e.g. Smith" value={data.surname} onChange={e => update('surname', e.target.value)} onBlur={() => setTouched(p => ({ ...p, surname: true }))} />
                {touched.surname && errors.surname && <div className="error-text">{errors.surname}</div>}
              </div>
            </div>

            <div className="field">
              <label className="label" htmlFor="email">Email Address <span className="required">*</span></label>
              <input id="email" required type="email" className={`input ${touched.email && errors.email ? 'error' : ''} ${touched.email && !errors.email ? 'success' : ''}`} placeholder="your.email@example.com" value={data.email} onChange={e => update('email', e.target.value)} onBlur={() => setTouched(p => ({ ...p, email: true }))} />
              {touched.email && errors.email && <div className="error-text">{errors.email}</div>}
            </div>
            <div className="field">
              <label className="label" htmlFor="phone">Phone Number</label>
              <input id="phone" className="input" placeholder="e.g. +27 82 123 4567" value={data.phone} onChange={e => update('phone', e.target.value)} />
            </div>

            <div className="field">
              <label className="label" htmlFor="budget">Monthly Budget for Medical Cover (Optional)</label>
              <input id="budget" className="input" placeholder="e.g. R5000" value={data.budget} onChange={e => update('budget', e.target.value.replace(/[^0-9]/g, ''))} />
              <div className="helper">Enter your maximum monthly budget in Rands</div>
            </div>

            {/* Dependants section */}
            <div className="section">
              <div className="section-title">Dependants Information</div>
              <div className="section-sub">Let us know how many dependants you'd like to include in your cover</div>
              <div className="grid-2">
                <div className="field">
                  <label className="label" htmlFor="adults">Adult Dependants</label>
                  <input id="adults" className="input" inputMode="numeric" pattern="[0-9]*" value={String(data.adults)} onChange={e => update('adults', Math.max(0, Number(e.target.value.replace(/\D/g, '') || 0)))} />
                </div>
                <div className="field">
                  <label className="label" htmlFor="children">Child Dependants</label>
                  <input id="children" className="input" inputMode="numeric" pattern="[0-9]*" value={String(data.children)} onChange={e => update('children', Math.max(0, Number(e.target.value.replace(/\D/g, '') || 0)))} />
                </div>
              </div>
            </div>

            {/* Follow-up section */}
            <div className="section">
              <div className="section-title">Follow-up Communication</div>
              <div className="section-row">
                <span>Would you like one of our consultants to contact you about joining?</span>
                <button
                  type="button"
                  className={`toggle ${data.wantsFollowUp ? 'on' : ''}`}
                  onClick={() => {
                    const next = !data.wantsFollowUp
                    update('wantsFollowUp', next)
                    if (!next) resetComms()
                  }}
                  aria-pressed={!!data.wantsFollowUp}
                  aria-label="Toggle follow up"
                >
                  <span className="knob" />
                </button>
              </div>
              <hr className="divider" />

              {data.wantsFollowUp && (
                <div className="field">
                  <div className="label">How should we contact you?</div>
                  <div className="radios">
                    <label className={`radio ${data.method === 'email' ? 'active' : ''}`}>
                      <input type="radio" name="method" value="email" checked={data.method === 'email'} onChange={() => { update('method', 'email'); setTouched(p => ({ ...p, method: true })) }} />
                      <span>Email</span>
                    </label>
                    <label className={`radio ${data.method === 'phone' ? 'active' : ''}`}>
                      <input type="radio" name="method" value="phone" checked={data.method === 'phone'} onChange={() => { update('method', 'phone'); setTouched(p => ({ ...p, method: true })) }} />
                      <span>Phone</span>
                    </label>
                  </div>
                  {touched.method && errors.method && <div className="error-text">{errors.method}</div>}
                </div>
              )}

              {data.wantsFollowUp && data.method === 'phone' && (
                <div className="field">
                  <label className="label" htmlFor="callTime">Preferred time to call</label>
                  <input id="callTime" className="time-input" type="time" value={data.callTime} onChange={e => update('callTime', e.target.value)} />
                </div>
              )}
            </div>

            <div className="cta">
              <button className="button primary wide" disabled={!canNext} onClick={handleContinue}>
                Continue to Coverage Selection <span aria-hidden>→</span>
              </button>
            </div>
          </div>
        )}

        {step === 1 && (syncDependants(),
        (
          <div className="form">
            <div className="alert info">
              <span className="alert-icon">⚠️</span>
              <div>Late joiner penalties only apply to members aged 35 and over. If you're under 35, you can skip the coverage questions.</div>
            </div>

            <div className="section">
              <div className="section-title">Main Member</div>
              <div className="grid-2">
                <div className="field" style={{ maxWidth: 260 }}>
                  <label className="label" htmlFor="age">Age <span className="required">*</span></label>
                  <input
                    id="age"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={`input ${touched.age && errors.age ? 'error' : ''} ${touched.age && !errors.age ? 'success' : ''}`}
                    placeholder="e.g. 45"
                    value={String((data as any).age ?? '')}
                    onChange={e => update('age' as any, e.target.value.replace(/\D/g, ''))}
                    onBlur={() => setTouched(p => ({ ...p, age: true }))}
                  />
                  {touched.age && errors.age && <div className="error-text">{errors.age}</div>}
                </div>
                <div className="field" style={{ maxWidth: 260 }}>
                  <label className="label" htmlFor="yearsCovered">Approx. years with coverage {Number(data.age) >= 35 && <span className="required">*</span>}</label>
                  <input
                    id="yearsCovered"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={`input ${touched.yearsCovered && errors.yearsCovered ? 'error' : ''} ${touched.yearsCovered && !errors.yearsCovered ? 'success' : ''}`}
                    placeholder="e.g. 5"
                    value={data.yearsCovered}
                    onChange={e => update('yearsCovered', e.target.value.replace(/\D/g, ''))}
                    onBlur={() => setTouched(p => ({ ...p, yearsCovered: true }))}
                  />
                  {touched.yearsCovered && errors.yearsCovered && <div className="error-text">{errors.yearsCovered}</div>}
                </div>
              </div>
            </div>

            {String((data as any).age || '') !== '' && Number((data as any).age) < 35 && !errors.age && (
              <div className="alert success">
                <span className="alert-icon">✅</span>
                <div>Great news! No late joiner penalties apply as all members are under 35.</div>
              </div>
            )}

            {data.adults > 0 && (
              <div className="section">
                <div className="section-title">Adult Dependants</div>
                <div className="section-sub">Provide ages for your adult dependants. If a dependant is 35 or older, also provide their approximate years with coverage.</div>
                <div className="dep-list">
                  {data.adultDependants.map((dep, i) => {
                    const depAgeErr = String(dep.age || '').trim() === '' || Number(dep.age) <= 0 || Number(dep.age) > 120
                    const needYears = Number(dep.age) >= 35
                    const depYearsErr = needYears && String(dep.yearsCovered || '').trim() === ''
                    return (
                      <div key={i} className="dep-row">
                        <div className="dep-index">#{i + 1}</div>
                        <div className="grid-2">
                          <div className="field">
                            <label className="label">Age <span className="required">*</span></label>
                            <input
                              className={`input ${tDepAge[i] && depAgeErr ? 'error' : ''} ${tDepAge[i] && !depAgeErr ? 'success' : ''}`}
                              inputMode="numeric"
                              pattern="[0-9]*"
                              placeholder="e.g. 42"
                              value={dep.age}
                              onChange={e => {
                                const v = e.target.value.replace(/\D/g, '')
                                const list = data.adultDependants.slice()
                                list[i] = { ...list[i], age: v }
                                setData(prev => ({ ...prev, adultDependants: list }))
                              }}
                              onBlur={() => setTDepAge(prev => { const n = prev.slice(); n[i] = true; return n })}
                            />
                            {tDepAge[i] && depAgeErr && <div className="error-text">Please enter a valid age</div>}
                          </div>
                          <div className="field">
                            <label className="label">Approx. years with coverage {needYears && <span className="required">*</span>}</label>
                            <input
                              className={`input ${tDepYears[i] && depYearsErr ? 'error' : ''} ${tDepYears[i] && !depYearsErr ? 'success' : ''}`}
                              inputMode="numeric"
                              pattern="[0-9]*"
                              placeholder="e.g. 7"
                              value={dep.yearsCovered}
                              onChange={e => {
                                const v = e.target.value.replace(/\D/g, '')
                                const list = data.adultDependants.slice()
                                list[i] = { ...list[i], yearsCovered: v }
                                setData(prev => ({ ...prev, adultDependants: list }))
                              }}
                              onBlur={() => setTDepYears(prev => { const n = prev.slice(); n[i] = true; return n })}
                            />
                            {tDepYears[i] && depYearsErr && <div className="error-text">Please enter approx. years with coverage</div>}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="footer-actions">
              <button className="button" onClick={() => setStep(s => Math.max(0, s - 1))}>Back</button>
              <button className="button primary" disabled={!canNext} onClick={handleContinue}>Continue to Coverage Selection →</button>
            </div>
          </div>
        ))}

        {step === 2 && (
          <div className="form">
            {!anyEligibleCategories() ? (
              <>
                <div className="no-budget">
                  <div className="no-budget-icon">⚠️</div>
                  <div>
                    <div className="no-budget-title">We apologize but we have no options within your given budget</div>
                    <div className="no-budget-sub">Please go back and adjust your details or budget to see available plans.</div>
                  </div>
                </div>
                <div className="footer-actions">
                  <button className="button" onClick={() => setStep(s => Math.max(0, s - 1))}>Back</button>
                </div>
              </>
            ) : (
              <>
            <div className="gap-card">
              <label className="gap-row">
                <div className="gap-left">
                  <input type="checkbox" checked={data.gapCover} onChange={(e) => setData(prev => ({...prev, gapCover: e.target.checked}))} />
                  <div>
                    <div className="gap-title">Add Gap Cover</div>
                    <div className="gap-sub">We suggest to add gap cover due to assisting with large in-hospital bills.</div>
                    {data.gapCover && (
                      <div className="helper">Displayed price is added in the final summary only.</div>
                    )}
                  </div>
                </div>
                {data.gapCover && (
                  <div className="gap-price">{formatR(computeGapPrice())}</div>
                )}
              </label>
            </div>

            {[
              { key: 'traditional', title: 'Traditional Options', sub: 'Comprehensive medical cover with traditional benefits.'},
              { key: 'savings', title: 'Savings Options', sub: 'Flexible savings-based cover that grows with your needs.'},
              { key: 'edge', title: 'Edge Options', sub: 'Cutting-edge cover with innovative benefits.'},
              { key: 'hospital', title: 'Hospital Options', sub: 'Focused hospital coverage for essential procedures.'},
              { key: 'income', title: 'Income Based Options', sub: 'Affordable coverage tailored to your income bracket.'},
            ].map(item => {
              if (!hasEligibleForCategory(item.key as any)) return null
              return (
              <div key={item.key} className={`acc ${openAcc[item.key] ? 'open' : ''}`}>
                <button type="button" className="acc-head" onClick={() => toggleAccordion(item.key)}>
                  <div>
                    <div className="acc-title">{item.title}</div>
                    <div className="acc-sub">{item.sub}</div>
                  </div>
                  <div className="acc-icons">{openAcc[item.key] ? '▴' : '▾'}</div>
                </button>
                {openAcc[item.key] && (
                  <div className="acc-body">
                    {item.key === 'traditional' && (
                      <div className="plans">
                        {(() => {
                          const items = ([
                            { id: 'standard', name: 'Standard', chips: ['Comprehensive Cover', 'GP Benefits', 'Emergency Services'] },
                            { id: 'standard-select', name: 'Standard Select', chips: ['Network Hospital Cover', 'Limited GP Benefits', 'Emergency Services'] },
                            { id: 'primary', name: 'Primary', chips: ['Day-to-day Benefits', 'Savings Component', 'Emergency Services'] },
                            { id: 'primary-select', name: 'Primary Select', chips: ['Network Hospital Cover', 'Limited GP Benefits', 'Emergency Services'] },
                          ] as const)
                          const eligible = items.filter(p => withinBudget(computeTraditionalTotal(p.id).total))
                          return eligible.map(p => {
                            const { total, breakdown } = computeTraditionalTotal(p.id)
                            const selected = data.traditionalPlans.includes(p.id)
                            const budgetVal = Number(data.budget || '')
                            const above = !!budgetVal && total > budgetVal
                            const pct = above ? Math.round(((total - budgetVal) / budgetVal) * 100) : 0
                            return (
                              <div key={p.id} className={`plan-wrap ${selected ? 'selected' : ''} ${above ? 'above-budget' : ''}`}>
                                <label className={`plan-row`}>
                                  <input type="checkbox" checked={selected} onChange={() => toggleSelect('traditionalPlans', p.id)} />
                                  <div className="plan-main">
                                    {above && <div className="above-note">This plan is {pct}% above your budget</div>}
                                    <div className="plan-title">{p.name}</div>
                                    <div className="chip-row">
                                      {p.chips.map((c, idx) => (
                                        <span className="chip" key={idx}>{c}</span>
                                      ))}
                                    </div>
                                  </div>
                                  {(data.adults + data.children) > 0 && (
                                    <div className="plan-mid">
                                      <div className="plan-from">From {formatR(breakdown.baseMain)}</div>
                                      <div className="plan-from-sub">for main member</div>
                                    </div>
                                  )}
                                  <div className="plan-total">
                                    <div className="total-label">Total</div>
                                    <div className="plan-price">{formatR(total)}/pm</div>
                                  </div>
                                </label>
                                {/* breakdown removed for step 3; will show on summary */}
                              </div>
                            )
                          })
                        })()}
                      </div>
                    )}

                    {item.key === 'edge' && (
                      <div className="plans">
                        {(() => {
                          const items = ([
                            { id: 'bonstart', name: 'BonStart', chips: ['Entry-level cover'] , rate: { main:1498, adult:1498, child:1498 } },
                            { id: 'bonstart-plus', name: 'BonStart Plus', chips: ['Enhanced entry-level'], rate: { main:1907, adult:1813, child:840 } },
                          ] as const)
                          const eligible = items.filter(p => withinBudget(computeFromRate(p.rate).total))
                          return eligible.map(p => {
                            const { total, breakdown } = computeFromRate(p.rate)
                            const selected = data.edgePlans.includes(p.id)
                            const budgetVal = Number(data.budget || '')
                            const above = !!budgetVal && total > budgetVal
                            const pct = above ? Math.round(((total - budgetVal) / budgetVal) * 100) : 0
                            return (
                              <div key={p.id} className={`plan-wrap ${selected ? 'selected' : ''} ${above ? 'above-budget' : ''}`}>
                                <label className="plan-row">
                                  <input type="checkbox" checked={selected} onChange={() => toggleSelect('edgePlans', p.id)} />
                                  <div className="plan-main">
                                    {above && <div className="above-note">This plan is {pct}% above your budget</div>}
                                    <div className="plan-title">{p.name}</div>
                                    <div className="chip-row">{p.chips.map((c,i)=>(<span key={i} className="chip">{c}</span>))}</div>
                                  </div>
                                  {(data.adults + data.children) > 0 && (
                                    <div className="plan-mid">
                                      <div className="plan-from">From {formatR(breakdown.baseMain)}</div>
                                      <div className="plan-from-sub">for main member</div>
                                    </div>
                                  )}
                                  <div className="plan-total"><div className="total-label">Total</div><div className="plan-price">{formatR(total)}/pm</div></div>
                                </label>
                                {/* breakdown removed for step 3; will show on summary */}
                              </div>
                            )
                          })
                        })()}
                      </div>
                    )}

                    {item.key === 'savings' && (
                      <div className="plans">
                        {(() => {
                          const items = ([
                            { id: 'bonsave', name: 'BonSave', rate: { main:3782, adult:2859, child:1132 }, chips:['Savings-based cover'] },
                            { id: 'bonfit-select', name: 'BonFit Select', rate: { main:2524, adult:1890, child:849 }, chips:['Network savings option'] },
                            { id: 'boncomprehensive', name: 'BonComprehensive', rate: { main:11321, adult:10676, child:2306 }, chips:['Top-tier savings'] },
                            { id: 'boncomplete', name: 'BonComplete', rate: { main:6040, adult:4838, child:1639 }, chips:['Complete savings'] },
                            { id: 'bonclassic', name: 'BonClassic', rate: { main:7453, adult:6398, child:1840 }, chips:['Classic savings'] },
                          ] as const)
                          const eligible = items.filter(p => withinBudget(computeFromRate(p.rate).total))
                          if (eligible.length === 0) return <div className="helper">There are no options within your monthly budget for this category.</div>
                          return eligible.map(p => {
                            const { total, breakdown } = computeFromRate(p.rate)
                            const selected = data.savingsPlans.includes(p.id)
                            const budgetVal = Number(data.budget || '')
                            const above = !!budgetVal && total > budgetVal
                            const pct = above ? Math.round(((total - budgetVal) / budgetVal) * 100) : 0
                            return (
                              <div key={p.id} className={`plan-wrap ${selected ? 'selected' : ''} ${above ? 'above-budget' : ''}`}>
                                <label className="plan-row">
                                  <input type="checkbox" checked={selected} onChange={() => toggleSelect('savingsPlans', p.id)} />
                                  <div className="plan-main">
                                    {above && <div className="above-note">This plan is {pct}% above your budget</div>}
                                    <div className="plan-title">{p.name}</div>
                                    <div className="chip-row">{p.chips.map((c,i)=>(<span key={i} className="chip">{c}</span>))}</div>
                                  </div>
                                  {(data.adults + data.children) > 0 && (
                                    <div className="plan-mid">
                                      <div className="plan-from">From {formatR(breakdown.baseMain)}</div>
                                      <div className="plan-from-sub">for main member</div>
                                    </div>
                                  )}
                                  <div className="plan-total"><div className="total-label">Total</div><div className="plan-price">{formatR(total)}/pm</div></div>
                                </label>
                                {/* breakdown removed for step 3; will show on summary */}
                              </div>
                            )
                          })
                        })()}
                      </div>
                    )}

                    {item.key === 'hospital' && (
                      <div className="plans">
                        {(() => {
                          const items = ([
                            { id: 'bonessential', name: 'BonEssential', rate: { main:2509, adult:1854, child:811 }, chips:['Hospital cover'] },
                            { id: 'bonessential-select', name: 'BonEssential Select', rate: { main:2192, adult:1606, child:723 }, chips:['Network hospital'] },
                            { id: 'hospital-standard', name: 'Hospital Standard', rate: { main:3252, adult:2739, child:1236 }, chips:['Standard hospital'] },
                          ] as const)
                          const eligible = items.filter(p => withinBudget(computeFromRate(p.rate).total))
                          if (eligible.length === 0) return <div className="helper">There are no options within your monthly budget for this category.</div>
                          return eligible.map(p => {
                            const { total, breakdown } = computeFromRate(p.rate)
                            const selected = data.hospitalPlans.includes(p.id)
                            const budgetVal = Number(data.budget || '')
                            const above = !!budgetVal && total > budgetVal
                            const pct = above ? Math.round(((total - budgetVal) / budgetVal) * 100) : 0
                            return (
                              <div key={p.id} className={`plan-wrap ${selected ? 'selected' : ''} ${above ? 'above-budget' : ''}`}>
                                <label className="plan-row">
                                  <input type="checkbox" checked={selected} onChange={() => toggleSelect('hospitalPlans', p.id)} />
                                  <div className="plan-main">
                                    {above && <div className="above-note">This plan is {pct}% above your budget</div>}
                                    <div className="plan-title">{p.name}</div>
                                    <div className="chip-row">{p.chips.map((c,i)=>(<span key={i} className="chip">{c}</span>))}</div>
                                  </div>
                                  {(data.adults + data.children) > 0 && (
                                    <div className="plan-mid">
                                      <div className="plan-from">From {formatR(breakdown.baseMain)}</div>
                                      <div className="plan-from-sub">for main member</div>
                                    </div>
                                  )}
                                  <div className="plan-total"><div className="total-label">Total</div><div className="plan-price">{formatR(total)}/pm</div></div>
                                </label>
                                {/* breakdown removed for step 3; will show on summary */}
                              </div>
                            )
                          })
                        })()}
                      </div>
                    )}

                    {item.key === 'income' && (
                      <div className="plans">
                        {(() => {
                          const items = ([
                            { id: 'boncap-0-11250', name: 'BonCap (R0–R11 250)', rate: { main:1554, adult:1554, child:732 }, chips:['Income-based'] },
                            { id: 'boncap-11251-18250', name: 'BonCap (R11 251–R18 250)', rate: { main:1897, adult:1897, child:872 }, chips:['Income-based'] },
                            { id: 'boncap-18251-23740', name: 'BonCap (R18 251–R23 740)', rate: { main:3058, adult:3058, child:1157 }, chips:['Income-based'] },
                            { id: 'boncap-23741-plus', name: 'BonCap (R23 741+)', rate: { main:3753, adult:3753, child:1424 }, chips:['Income-based'] },
                          ] as const)
                          const eligible = items.filter(p => withinBudget(computeFromRate(p.rate).total))
                          if (eligible.length === 0) return <div className="helper">There are no options within your monthly budget for this category.</div>
                          return eligible.map(p => {
                            const { total, breakdown } = computeFromRate(p.rate)
                            const selected = data.incomePlans.includes(p.id)
                            const budgetVal = Number(data.budget || '')
                            const above = !!budgetVal && total > budgetVal
                            const pct = above ? Math.round(((total - budgetVal) / budgetVal) * 100) : 0
                            return (
                              <div key={p.id} className={`plan-wrap ${selected ? 'selected' : ''} ${above ? 'above-budget' : ''}`}>
                                <label className="plan-row">
                                  <input type="checkbox" checked={selected} onChange={() => toggleSelect('incomePlans', p.id)} />
                                  <div className="plan-main">
                                    {above && <div className="above-note">This plan is {pct}% above your budget</div>}
                                    <div className="plan-title">{p.name}</div>
                                    <div className="chip-row">{p.chips.map((c,i)=>(<span key={i} className="chip">{c}</span>))}</div>
                                  </div>
                                  {(data.adults + data.children) > 0 && (
                                    <div className="plan-mid">
                                      <div className="plan-from">From {formatR(breakdown.baseMain)}</div>
                                      <div className="plan-from-sub">for main member</div>
                                    </div>
                                  )}
                                  <div className="plan-total"><div className="total-label">Total</div><div className="plan-price">{formatR(total)}/pm</div></div>
                                </label>
                              </div>
                            )
                          })
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )})}

            <div className="footer-actions">
              <button className="button" onClick={() => setStep(s => Math.max(0, s - 1))}>Back</button>
              <button className="button primary" disabled={!canNext} onClick={handleContinue}>View Your Quote →</button>
            </div>
            </>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="form summary-view">
            {toast && (
              <div className={`toast ${toast.type}`} role="status" aria-live="polite">{toast.message}</div>
            )}
            {/* Personal information block */}
            <div className="summary-personal">
              <div className="summary-grid">
                <div><span className="muted">Name:</span> <strong>{`${data.initials} ${data.surname}`.trim()}</strong></div>
                <div><span className="muted">Email:</span> <strong>{data.email || '—'}</strong></div>
                <div><span className="muted">Phone:</span> <strong>{data.phone || '—'}</strong></div>
                <div><span className="muted">Age:</span> <strong>{data.age ? `${data.age} years` : '—'}</strong></div>
                <div><span className="muted">{` ${data.adults} Adults`}</span></div>
                <div><span className="muted">{` ${data.children} Children`}</span></div>
              </div>
              <hr className="summary-divider" />
              {data.wantsFollowUp && data.method && (
                <div className="summary-pref"><span className="pref-icon">📩</span> Contact preference: <strong style={{marginLeft: 4}}>{data.method === 'email' ? 'Email' : 'Phone'}</strong></div>
              )}
            </div>

            {/* Selected plan cards */}
            <div className="summary-cards">
              {buildSummaryItems().map(item => (
                <div key={item.key} className="quote-card">
                  <div className="quote-card-head">
                    <div className="quote-title">{item.name}</div>
                    <span className="badge-selected">Selected</span>
                  </div>
                  <div className="quote-sub">{item.category}</div>
                  <div className="summary-chip-row">
                    {chipsForSummary(item.key).map((c, i) => <span key={i} className="chip">{c}</span>)}
                  </div>
                  <div className="quote-breakdown">
                    <div className="quote-breakdown-title">Monthly Premium Breakdown</div>
                    <div className="quote-line"><span>Main member</span><span>{formatR(item.detail.mainAdj)}</span></div>
                    {data.adults > 0 && (
                      <div className="quote-line"><span>Adult dependants ({data.adults})</span><span>{formatR(item.detail.adultsTotal)}</span></div>
                    )}
                    {data.children > 0 && (
                      <div className="quote-line">
                        <span>Child dependants ({data.children})</span>
                        <span>{formatR(item.detail.childrenTotal)}</span>
                      </div>
                    )}
                    <div className="quote-line">
                      <span>Monthly Premium</span>
                      <span>{formatR(item.total)}</span>
                    </div>
                    <div className="quote-total">
                      <span>Total Monthly Premium</span>
                      <span className="quote-total-amount">{formatR(item.total)}</span>
                    </div>
                  </div>
                </div>
              ))}

              {data.gapCover && (
                <div className="quote-card">
                  <div className="quote-card-head">
                    <div className="quote-title">Gap Cover</div>
                    <span className="badge-selected">Selected</span>
                  </div>
                  <div className="quote-sub">Add-on</div>
                  <div className="quote-breakdown">
                    <div className="quote-breakdown-title">Monthly Premium Breakdown</div>
                    <div className="quote-line">
                      <span>Monthly Premium</span>
                      <span>{formatR(computeGapPrice())}</span>
                    </div>
                    <div className="quote-total">
                      <span>Total Monthly Premium</span>
                      <span className="quote-total-amount">{formatR(computeGapPrice())}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="footer-actions">
              <button className="button" onClick={() => setStep(2)}>Back</button>
              <div style={{display:'flex', gap: '8px'}}>
                {data.wantsFollowUp && (
                  <button className="button primary" onClick={uploadToCompany}>Send to Company</button>
                )}
                <button className="button" onClick={() => saveToSupabase('manual')}>Save to Supabase</button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
