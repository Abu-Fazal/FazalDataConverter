import { logger } from '../logger/logger.service.js';

/**
 * Minimal transactional email adapter (PRD §3.5 admin recovery). Uses the
 * platform `fetch` so no SDK dependency is required. Providers are selected
 * through EMAIL_PROVIDER: `resend`, `sendgrid`, or `log` (development/test).
 * In `log` mode messages are recorded in a bounded in-memory outbox instead of
 * being sent, which keeps local recovery flows and tests working offline.
 */

const MAX_OUTBOX = 25;
const DEFAULT_FROM = 'FazalDataConverter <no-reply@fazaldataconverter.com>';
const outbox = [];

export function getEmailOutbox() {
  return [...outbox];
}

export function clearEmailOutbox() {
  outbox.length = 0;
}

function record({ to, subject, text, provider }) {
  outbox.push({ to, subject, text, provider, sentAt: new Date().toISOString() });
  if (outbox.length > MAX_OUTBOX) outbox.splice(0, outbox.length - MAX_OUTBOX);
}

function resolveConfig() {
  return {
    provider: String(process.env.EMAIL_PROVIDER || 'log').trim().toLowerCase(),
    apiKey: process.env.EMAIL_API_KEY || '',
    from: process.env.EMAIL_FROM || DEFAULT_FROM,
  };
}

export async function sendEmail({ to, subject, text, html = null }) {
  const { provider, apiKey, from } = resolveConfig();

  if ((provider === 'resend' || provider === 'sendgrid') && !apiKey) {
    logger.warn('Email provider set without EMAIL_API_KEY; falling back to log provider', { provider });
  }

  if (provider === 'resend' && apiKey) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text, ...(html ? { html } : {}) }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(`Resend responded with ${response.status}`);
      record({ to, subject, text, provider: 'resend' });
      return { delivered: true, provider: 'resend' };
    } catch (error) {
      logger.error('Email delivery failed', { provider: 'resend', error: error.message });
      return { delivered: false, provider: 'resend', error: error.message };
    }
  }

  if (provider === 'sendgrid' && apiKey) {
    try {
      const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: to }] }],
          from: { email: from.replace(/^.*<(.+)>$/, '$1') },
          subject,
          content: [
            { type: 'text/plain', value: text },
            ...(html ? [{ type: 'text/html', value: html }] : []),
          ],
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(`SendGrid responded with ${response.status}`);
      record({ to, subject, text, provider: 'sendgrid' });
      return { delivered: true, provider: 'sendgrid' };
    } catch (error) {
      logger.error('Email delivery failed', { provider: 'sendgrid', error: error.message });
      return { delivered: false, provider: 'sendgrid', error: error.message };
    }
  }

  logger.info('Email recorded with log provider', {
    recipientEmail: to,
    subject,
    preview: text.slice(0, 120),
  });
  record({ to, subject, text, provider: 'log' });
  return { delivered: false, provider: 'log' };
}
