// Correo y WhatsApp. Cada mensaje queda en una bandeja de salida y se envía solo cuando hay un servicio configurado:
// así ninguno se pierde ni se da por enviado sin estarlo.
import type { Db } from './store.ts'

export type Channel = 'email' | 'whatsapp'
type Message = { id: number; channel: Channel; to_address: string; name: string; subject: string; body: string; link: string }
export type Senders = Partial<Record<Channel, (m: Message) => Promise<void>>>

/** `name`: de quién es el envío; `link`: ruta dentro de la app donde se responde. */
export function queueMessages(db: Db, user: number, m: { name: string; subject: string; body: string; link: string }, only?: Channel) {
  const u = db.get('SELECT email, phone FROM users WHERE id = ?', user)!
  for (const [channel, to] of [['email', u.email], ['whatsapp', u.phone]] as const) if (to && (!only || channel === only))
    db.run('INSERT INTO outbox (user_id, channel, to_address, name, subject, body, link, created_at) VALUES (?,?,?,?,?,?,?,?)', user, channel, to, m.name, m.subject, m.body, m.link, Date.now())
}

/** Envía lo pendiente. Tras 5 intentos fallidos queda con error. */
export async function flush(db: Db, senders: Senders) {
  for (const channel of Object.keys(senders) as Channel[])
    for (const m of db.all<Message>(`SELECT * FROM outbox WHERE channel = ? AND status = 'pendiente' ORDER BY id LIMIT 20`, channel)) {
      try {
        await senders[channel]!(m)
        db.run(`UPDATE outbox SET status = 'enviado', sent_at = ?, error = '' WHERE id = ?`, Date.now(), m.id)
      } catch (e) {
        db.run(`UPDATE outbox SET attempts = attempts + 1, error = ?, status = CASE WHEN attempts >= 4 THEN 'error' ELSE status END WHERE id = ?`, String((e as Error).message).slice(0, 200), m.id)
      }
    }
}

async function post(send: typeof fetch, url: string, token: string, body: object) {
  const r = await send(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) })
  if (!r.ok) throw new Error(`El servicio respondió ${r.status}`)
}
/**
 * Correo por Resend (RESEND_API_KEY, MAIL_FROM) y WhatsApp por la API de Meta (WHATSAPP_TOKEN, WHATSAPP_PHONE_ID,
 * WHATSAPP_TEMPLATE: plantilla aprobada con dos variables, nombre y enlace). APP_URL es la dirección de la web.
 */
export function sendersFrom(env: Record<string, string | undefined>, send: typeof fetch = fetch): Senders {
  const senders: Senders = {}, base = env.APP_URL?.replace(/\/$/, '')
  if (!base) return senders
  if (env.RESEND_API_KEY && env.MAIL_FROM) senders.email = m => post(send, 'https://api.resend.com/emails', env.RESEND_API_KEY!,
    { from: env.MAIL_FROM, to: [m.to_address], subject: m.subject, text: `${m.body}\n\n${base}${m.link}` })
  if (env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID && env.WHATSAPP_TEMPLATE) senders.whatsapp = m => post(send,
    `https://graph.facebook.com/${env.WHATSAPP_API_VERSION || 'v23.0'}/${env.WHATSAPP_PHONE_ID}/messages`, env.WHATSAPP_TOKEN!, {
      messaging_product: 'whatsapp', to: m.to_address.replace(/\D/g, ''), type: 'template',
      template: { name: env.WHATSAPP_TEMPLATE, language: { code: env.WHATSAPP_LANG || 'es' }, components: [{ type: 'body', parameters: [{ type: 'text', text: m.name }, { type: 'text', text: `${base}${m.link}` }] }] },
    })
  return senders
}

export type Sms = (to: string, text: string) => Promise<void>
/** Mensajes de texto por Twilio (TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM): códigos y avisos de seguridad. No pasan por la bandeja. */
export function smsFrom(env: Record<string, string | undefined>, send: typeof fetch = fetch): Sms | undefined {
  if (!env.TWILIO_SID || !env.TWILIO_TOKEN || !env.TWILIO_FROM) return undefined
  return async (to, text) => {
    const r = await send(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_SID}/Messages.json`, { method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Basic ${btoa(`${env.TWILIO_SID}:${env.TWILIO_TOKEN}`)}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: env.TWILIO_FROM!, Body: text }).toString() })
    if (!r.ok) throw new Error(`El servicio respondió ${r.status}`)
  }
}
