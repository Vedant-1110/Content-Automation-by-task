export interface SendEmailResult {
  delivered: boolean;
  provider: 'brevo' | 'none';
  messageId?: string;
  reason?: string;
  missingEnv?: string[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<SendEmailResult> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const fromEmail = process.env.MAIL_FROM_EMAIL?.trim();
  const fromName = process.env.MAIL_FROM_NAME?.trim() || 'Rewamp';

  const missingEnv: string[] = [];
  if (!apiKey) missingEnv.push('BREVO_API_KEY');
  if (!fromEmail) missingEnv.push('MAIL_FROM_EMAIL');

  if (missingEnv.length > 0) {
    const reason = `Brevo email delivery not configured (${missingEnv.join(', ')} missing)`;
    console.warn(`[Mailer] ${reason} — skipped email to ${params.to}: ${params.subject}`);
    return { delivered: false, provider: 'none', reason, missingEnv };
  }

  let lastError = 'Unknown email delivery failure';
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      let res: Response;
      try {
        res = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'api-key': apiKey!,
          },
          body: JSON.stringify({
            sender: { name: fromName, email: fromEmail },
            to: [{ email: params.to }],
            subject: params.subject,
            htmlContent: params.html,
            ...(params.text ? { textContent: params.text } : {}),
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      if (res.ok) {
        const body = (await res.json().catch(() => ({}))) as { messageId?: string };
        return {
          delivered: true,
          provider: 'brevo',
          messageId: body.messageId,
        };
      }

      const text = await res.text().catch(() => '');
      lastError = `Brevo API error (${res.status}): ${text.slice(0, 220)}`;

      if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
        await sleep(350 * Math.pow(2, attempt - 1));
        continue;
      }
      break;
    } catch (err) {
      lastError = (err as Error).message || 'Network error calling Brevo';
      if (attempt < maxAttempts) {
        await sleep(350 * Math.pow(2, attempt - 1));
        continue;
      }
    }
  }

  console.error(`[Mailer] Failed to send email to ${params.to}: ${lastError}`);
  return { delivered: false, provider: 'brevo', reason: lastError };
}
