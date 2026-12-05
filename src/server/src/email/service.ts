import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export interface EmailRecipient {
  email: string;
  name?: string;
}

export interface EmailMessage {
  to: EmailRecipient[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

export interface EmailResult {
  sent: boolean;
  messageId: string | null;
  reason?: string;
}

export interface AccessCodeEmailInput {
  name: string;
  employeeId: string;
  accessCode: string;
  dueDate?: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2933;">
    <div style="max-width:600px;margin:0 auto;padding:28px 18px;">
      <div style="background:#0f4c5c;color:#ffffff;padding:20px 24px;border-radius:14px 14px 0 0;">
        <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;opacity:0.85;">Keystone Home Care</div>
        <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;">${escapeHtml(title)}</h1>
      </div>
      <div style="background:#ffffff;padding:24px;border-radius:0 0 14px 14px;border:1px solid #dde3e8;border-top:0;font-size:15px;line-height:1.6;">
        ${body}
      </div>
      <p style="font-size:12px;color:#66788a;text-align:center;margin:18px 0 0;">
        Keystone Home Care · Annual Caregiver Training
      </p>
    </div>
  </body>
</html>`;
}

function button(label: string, url: string): string {
  return `<p style="margin:24px 0;"><a href="${escapeHtml(url)}" style="display:inline-block;background:#0f4c5c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;">${escapeHtml(label)}</a></p>`;
}

export class EmailService {
  get configured(): boolean {
    return Boolean(env.BREVO_API_KEY && env.EMAIL_FROM_ADDRESS);
  }

  get appUrl(): string {
    return env.APP_BASE_URL.replace(/\/$/, '');
  }

  private assertConfigured(): void {
    if (!this.configured) {
      throw new AppError(
        409,
        'EMAIL_NOT_CONFIGURED',
        'Email is not configured. Set BREVO_API_KEY and EMAIL_FROM_ADDRESS in the server environment.',
      );
    }
  }

  async send(message: EmailMessage): Promise<EmailResult> {
    this.assertConfigured();
    const recipients = message.to.filter((recipient) => recipient.email.includes('@'));
    if (recipients.length === 0) {
      return { sent: false, messageId: null, reason: 'No valid recipient email address.' };
    }

    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY!,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: env.EMAIL_FROM_NAME, email: env.EMAIL_FROM_ADDRESS },
        to: recipients.map((recipient) => ({
          email: recipient.email,
          ...(recipient.name ? { name: recipient.name } : {}),
        })),
        subject: message.subject,
        htmlContent: message.html,
        ...(message.text ? { textContent: message.text } : {}),
        ...(message.replyTo || env.EMAIL_REPLY_TO
          ? { replyTo: { email: message.replyTo ?? env.EMAIL_REPLY_TO } }
          : {}),
      }),
    });

    const text = await response.text();
    if (!response.ok) {
      logger.error({ status: response.status }, 'Brevo rejected an email request');
      throw new AppError(
        502,
        'EMAIL_SEND_FAILED',
        'The email service rejected the message. Check the Brevo configuration and sender verification.',
      );
    }

    let messageId: string | null = null;
    try {
      const body = JSON.parse(text) as { messageId?: string };
      messageId = body.messageId ?? null;
    } catch {
      messageId = null;
    }
    return { sent: true, messageId };
  }

  accessCode(input: AccessCodeEmailInput): EmailMessage {
    const name = input.name || 'Caregiver';
    const due = input.dueDate ? ` Your training is due by ${input.dueDate}.` : '';
    const html = layout(
      'Your annual training access code',
      `<p>Hello ${escapeHtml(name)},</p>
       <p>Your 2026 Keystone Home Care annual training is ready. Use the details below to sign in.</p>
       <table style="width:100%;border-collapse:collapse;margin:18px 0;">
         <tr><td style="padding:8px 0;color:#66788a;">Employee ID</td><td style="padding:8px 0;font-weight:bold;">${escapeHtml(input.employeeId)}</td></tr>
         <tr><td style="padding:8px 0;color:#66788a;">Access code</td><td style="padding:8px 0;font-family:monospace;font-size:20px;letter-spacing:0.18em;font-weight:bold;">${escapeHtml(input.accessCode)}</td></tr>
       </table>
       <p>Sign in with your Employee ID, last name, and this access code.${escapeHtml(due)}</p>
       ${button('Open annual training', this.appUrl)}
       <p style="color:#66788a;font-size:13px;">Do not share this code with another caregiver. If you did not expect this email, contact the Keystone office.</p>`,
    );
    return {
      to: [],
      subject: 'Your Keystone annual training access code',
      html,
      text: `Hello ${name}, your Employee ID is ${input.employeeId} and your access code is ${input.accessCode}. Sign in at ${this.appUrl}.${due}`,
    };
  }

  assignment(input: { name: string; employeeId: string; accessCode?: string | null; dueDate?: string | null }): EmailMessage {
    const due = input.dueDate ? `Due by ${input.dueDate}.` : 'Please complete it as soon as possible.';
    const codeBlock = input.accessCode
      ? `<p>Your access code is <strong style="font-family:monospace;font-size:18px;letter-spacing:0.16em;">${escapeHtml(input.accessCode)}</strong>.</p>`
      : '<p>Use the access code from your assignment email or contact the Keystone office.</p>';
    return {
      to: [],
      subject: 'Keystone annual training has been assigned to you',
      html: layout(
        'Annual training assigned',
        `<p>Hello ${escapeHtml(input.name)},</p>
         <p>Your 2026 Keystone Home Care annual training has been assigned. ${escapeHtml(due)}</p>
         ${codeBlock}
         ${button('Start training', this.appUrl)}
         <p style="color:#66788a;font-size:13px;">Employee ID: ${escapeHtml(input.employeeId)}</p>`,
      ),
      text: `Hello ${input.name}, your annual training has been assigned. ${due} Sign in at ${this.appUrl}.`,
    };
  }

  reminder(input: { name: string; dueDate?: string | null; nextStep?: string | null }): EmailMessage {
    const due = input.dueDate ? ` Your training is due by ${input.dueDate}.` : '';
    const next = input.nextStep ? ` Next step: ${input.nextStep}.` : '';
    return {
      to: [],
      subject: 'Reminder: Keystone annual training is not complete',
      html: layout(
        'Annual training reminder',
        `<p>Hello ${escapeHtml(input.name)},</p>
         <p>Our records show that your 2026 annual training is not complete yet.${escapeHtml(due)}${escapeHtml(next)}</p>
         ${button('Continue training', this.appUrl)}`,
      ),
      text: `Hello ${input.name}, your annual training is not complete.${due}${next} Sign in at ${this.appUrl}.`,
    };
  }

  completion(input: { name: string; certificateUrl: string }): EmailMessage {
    return {
      to: [],
      subject: 'Keystone annual training complete — certificate ready',
      html: layout(
        'Annual training complete',
        `<p>Hello ${escapeHtml(input.name)},</p>
         <p>You completed every required step of the 2026 Keystone Home Care annual training. Your certificate is ready.</p>
         ${button('Open your certificate', input.certificateUrl)}
         <p style="color:#66788a;font-size:13px;">Keep this email for your records. The certificate can be printed or saved as a PDF.</p>`,
      ),
      text: `Hello ${input.name}, your annual training is complete. Open your certificate at ${input.certificateUrl}.`,
    };
  }

  rejection(input: { name: string; formName: string; reason: string }): EmailMessage {
    return {
      to: [],
      subject: `Keystone annual training: ${input.formName} needs correction`,
      html: layout(
        'A form needs your attention',
        `<p>Hello ${escapeHtml(input.name)},</p>
         <p>The Keystone training team reviewed your <strong>${escapeHtml(input.formName)}</strong> and asked for a correction.</p>
         <p style="background:#fff7e6;border-left:4px solid #d99a00;padding:12px 14px;">${escapeHtml(input.reason)}</p>
         ${button('Open the form', this.appUrl)}
         <p style="color:#66788a;font-size:13px;">Your previous response is kept for audit. Submitting a correction creates a new version.</p>`,
      ),
      text: `Hello ${input.name}, your ${input.formName} needs a correction: ${input.reason}. Sign in at ${this.appUrl}.`,
    };
  }

  test(): EmailMessage {
    return {
      to: [],
      subject: 'Keystone training email test',
      html: layout(
        'Email is working',
        `<p>This is a test message from the Keystone annual training application.</p>
         <p>Brevo is configured and the sender address is accepted.</p>`,
      ),
      text: 'This is a test message from the Keystone annual training application.',
    };
  }
}
