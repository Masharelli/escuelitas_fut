/**
 * Envío de correo BEST-EFFORT y local-first. Usa Resend si están configurados
 * `RESEND_API_KEY` y `EMAIL_FROM`; de lo contrario NO hace nada (solo registra
 * en consola) para que todo funcione local sin cuenta de correo.
 *
 * Regla de oro: nunca lanza. El correo es un canal extra; un fallo aquí jamás
 * debe tumbar un cobro, un registro ni la generación de cuotas. El aviso in-app
 * (tabla `notifications`) es la fuente de verdad.
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/** ¿Hay credenciales para enviar correo de verdad? */
export function emailEnabled(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

/** Base pública de la app, para armar enlaces absolutos en los correos. */
function appBaseUrl(): string {
  const base =
    process.env.APP_URL ??
    process.env.AUTH_URL ??
    process.env.NEXTAUTH_URL ??
    "http://localhost:3000";
  return base.replace(/\/$/, "");
}

/** Convierte una ruta relativa ("/padres/pagos") en URL absoluta para correo. */
function absoluteLink(link?: string | null): string | undefined {
  if (!link) return undefined;
  if (/^https?:\/\//.test(link)) return link;
  return `${appBaseUrl()}${link.startsWith("/") ? "" : "/"}${link}`;
}

export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
}): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) {
    console.log(`[email:omitido] → ${opts.to}: ${opts.subject}`);
    return false;
  }
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      signal: opts.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
      }),
    });
    if (!res.ok) {
      console.error("[email:error]", res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[email:error]", err);
    return false;
  }
}

type BulkEmail = { to: string; subject: string; html: string };

const BATCH_SIZE = 100;

async function postBatch(key: string, from: string, emails: BulkEmail[]) {
  try {
    const res = await fetch(`${RESEND_ENDPOINT}/batch`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(emails.map((email) => ({ from, ...email }))),
    });
    if (!res.ok) console.error("[email:error] lote", res.status);
    return res.status;
  } catch (err) {
    console.error("[email:error] lote", err);
    return 0;
  }
}

/** Envía un correo por destinatario en lotes, para respetar el límite de Resend. */
export async function sendEmails(emails: BulkEmail[]): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return;
  for (let i = 0; i < emails.length; i += BATCH_SIZE) {
    const batch = emails.slice(i, i + BATCH_SIZE);
    let status = await postBatch(key, from, batch);
    if (status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      status = await postBatch(key, from, batch);
    }
    // Una dirección inválida rechaza el lote completo: se intenta una por una.
    if (status === 400 || status === 422) {
      for (const email of batch) await sendEmail(email);
    }
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Plantilla mínima con el branding "Día de partido". */
export function renderEmail(
  title: string,
  body: string,
  link?: string | null,
  linkLabel = "Ver en el portal"
): string {
  const href = absoluteLink(link);
  const button = href
    ? `<a href="${escapeHtml(href)}" style="display:inline-block;margin-top:18px;background:#0E6E37;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:9999px;font-weight:600;font-size:14px;">${escapeHtml(linkLabel)}</a>`
    : "";
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:28px 24px;color:#15201A;">
  <h1 style="font-size:18px;line-height:1.3;margin:0 0 12px;">${escapeHtml(title)}</h1>
  <p style="font-size:15px;line-height:1.55;margin:0;color:#3d4a43;">${escapeHtml(body)}</p>
  ${button}
  <hr style="border:none;border-top:1px solid #e6e9e7;margin:26px 0 12px;" />
  <p style="font-size:12px;color:#9aa3a0;margin:0;">Escuelitas Fut · Aviso automático, no respondas a este correo.</p>
</div>`;
}
