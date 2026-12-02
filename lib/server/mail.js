// Helpers de mail compartidos por los endpoints que usan Resend.
// JS (no TS) para poder testearlo con node sin type-stripping.

export const ADMIN_SALE_EMAIL = 'volt.streetcba@gmail.com';
export const MAIL_FROM = 'VOLT Store <noreply@voltculture.com.ar>';

export function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** Nombre a una sola línea, máx. 40 caracteres (igual criterio que welcome-email). */
export function normalizeName(name) {
    return String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
}

/**
 * Resend v3 NO lanza cuando rechaza un envío: devuelve { data, error }.
 * Acá lanzamos si vuelve `error`, y cortamos a los `timeoutMs` (el timer se limpia siempre).
 * Ojo: el timeout no cancela el envío en Resend; solo deja de esperarlo.
 */
export async function sendMail(resend, payload, timeoutMs = 5000) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timeout enviando mail (${timeoutMs} ms)`)), timeoutMs);
    });
    try {
        const result = await Promise.race([resend.emails.send(payload), timeout]);
        if (result?.error) throw new Error(result.error.message || 'resend error');
        return result;
    } finally {
        clearTimeout(timer);
    }
}

// Una sola dirección simple: sin espacios, comas, <>, comillas dobles, paréntesis ni saltos de línea.
// Se acepta el apóstrofo (d'angelo@...); el dominio no puede tener labels vacíos (a@b..com, juan@gmail.com.).
const LOCAL = '[^\\s@,;<>"()\\[\\]\\\\:]+';
const LABEL = '[^\\s@,;<>"\'()\\[\\]\\\\:.]+';
const SIMPLE_EMAIL = new RegExp(`^${LOCAL}@${LABEL}(\\.${LABEL})+$`);

/**
 * trim + lowercase (Firebase Auth normaliza a minúsculas) y exige UNA sola
 * dirección simple. Devuelve { email } o { error }.
 */
export function normalizeEmail(raw) {
    const email = String(raw ?? '').trim().toLowerCase();
    if (email.length > 254 || !SIMPLE_EMAIL.test(email)) {
        return { error: 'El email no es válido: ingresá una sola dirección, por ejemplo nombre@dominio.com.' };
    }
    return { email };
}
