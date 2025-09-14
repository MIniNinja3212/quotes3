import type { VercelRequest, VercelResponse } from '@vercel/node'
import sgMail from '@sendgrid/mail'

// Environment-driven config so you can reuse this app for different companies
const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY || ''
const COMPANY_FROM_EMAIL = process.env.COMPANY_FROM_EMAIL || 'quotes@example.com'
const COMPANY_TO_EMAIL = process.env.COMPANY_TO_EMAIL || '' // optional CC to team inbox
const COMPANY_NAME = process.env.COMPANY_NAME || 'Your Company'

sgMail.setApiKey(SENDGRID_API_KEY)

function currency(n: number) {
  try { return 'R' + n.toLocaleString('en-ZA') } catch { return `R${n}` }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' })
  if (!SENDGRID_API_KEY) return res.status(500).json({ error: 'SENDGRID_API_KEY not set' })

  try {
    const body = req.body as {
      to: string
      subject: string
      text: string
      brochures?: string[]
      summary: Array<{ key: string; category: string; name: string; total: number }>
      gapCover?: number
      total?: number
      person?: {
        name?: string
        email?: string
        phone?: string
        age?: string
        adults?: number
        children?: number
        contactPreference?: 'email' | 'phone' | null
      }
      reference?: string
      date?: string
    }

    if (!body || !body.to || !body.subject || !body.text) {
      return res.status(400).json({ error: 'Invalid payload' })
    }

    // Download brochures and attach as base64 PDFs
    const attachments: Array<{ content: string; filename: string; type: string; disposition: string }> = []
    if (Array.isArray(body.brochures)) {
      for (const url of body.brochures) {
        try {
          const r = await fetch(url)
          if (!r.ok) continue
          const buf = Buffer.from(await r.arrayBuffer())
          attachments.push({
            content: buf.toString('base64'),
            filename: url.split('/').pop() || 'brochure.pdf',
            type: 'application/pdf',
            disposition: 'attachment',
          })
        } catch {
          // ignore single brochure failure and continue
        }
      }
    }

    const htmlParts: string[] = []
    htmlParts.push(`<p>Hi ${body.person?.name || ''},</p>`)
    htmlParts.push(`<p>Here is your medical cover quote summary from ${COMPANY_NAME}.</p>`)
    if (body.reference || body.date) {
      htmlParts.push(`<p><strong>Reference:</strong> ${body.reference || ''} &nbsp; <strong>Date:</strong> ${body.date || ''}</p>`)
    }
    htmlParts.push('<ul>')
    for (const item of body.summary) {
      htmlParts.push(`<li>${item.name} (${item.category}): <strong>${currency(item.total)}</strong>/pm</li>')
    }
    if (body.gapCover) htmlParts.push(`<li>Gap Cover: <strong>${currency(body.gapCover)}</strong>/pm</li>')
    htmlParts.push('</ul>')
    if (body.total) htmlParts.push(`<p><strong>Total (selected items):</strong> ${currency(body.total)}/pm</p>`)
    if (attachments.length > 0) htmlParts.push('<p>Attached are your brochures for convenience.</p>')
    if (body.person?.contactPreference) {
      htmlParts.push(`<p>Contact preference: <strong>${body.person.contactPreference}</strong>${body.person.contactPreference === 'phone' && body.person?.phone ? ` — ${body.person.phone}` : ''}</p>`)
    }
    htmlParts.push(`<p>Kind regards,<br />${COMPANY_NAME}</p>`)

    const msg: any = {
      to: body.to,
      from: { email: COMPANY_FROM_EMAIL, name: COMPANY_NAME },
      subject: body.subject,
      text: body.text,
      html: htmlParts.join(''),
      attachments,
    }
    if (COMPANY_TO_EMAIL) {
      msg.cc = [{ email: COMPANY_TO_EMAIL }]
    }

    await sgMail.send(msg)
    return res.status(200).json({ ok: true })
  } catch (e) {
    console.error(e)
    return res.status(500).json({ error: 'Failed to send email' })
  }
}
