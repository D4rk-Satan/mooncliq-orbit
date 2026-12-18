/**
 * Enterprise-standard input sanitization driven by Blueprint Field definitions.
 * Preserves user casing for names/text while normalizing emails, line-breaks, and stripping unsafe tags.
 *
 * @param {Array} fields - Blueprint Field records
 * @param {Object} data - Flat record payload
 * @returns {Object} Sanitized copy of data
 */
export function sanitizeRecordFields(fields = [], data = {}) {
  const sanitized = { ...data };
  if (!Array.isArray(fields) || fields.length === 0) return sanitized;

  for (const field of fields) {
    if (!field?.name) continue;
    const val = sanitized[field.name];
    if (typeof val !== 'string') continue;

    const type = String(field.type || 'text').toLowerCase();
    let clean = val
      .replace(/\0/g, '')
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .trim();

    if (type === 'textarea') {
      clean = clean.replace(/\r\n/g, '\n');
    } else if (['text', 'email', 'phone', 'url'].includes(type)) {
      clean = clean.replace(/[\r\n]+/g, ' ');
      if (type === 'email') clean = clean.toLowerCase();
    }

    sanitized[field.name] = clean;
  }

  return sanitized;
}

/**
 * Centralized field validation driven by Blueprint Field definitions.
 * Works identically on both Frontend forms and Backend API routes.
 *
 * @param {Array} fields - Blueprint Field records
 * @param {Object} data - Flat record payload (system fields + customData merged)
 * @returns {{ valid: boolean, errors: Record<string, string>, firstError: string | null }}
 */
export function validateRecordFields(fields = [], data = {}) {
  const errors = {};
  if (!Array.isArray(fields) || fields.length === 0) {
    return { valid: true, errors, firstError: null };
  }

  for (const field of fields) {
    if (!field?.name || field.isHidden) continue;

    const val = data[field.name];
    const strVal = val === undefined || val === null ? '' : String(val).trim();
    const label = field.label || field.name;
    const type = String(field.type || 'text').toLowerCase();

    if (field.isRequired) {
      const isEmpty =
        val === undefined ||
        val === null ||
        (typeof val === 'string' && strVal === '') ||
        (Array.isArray(val) && val.length === 0);
      if (isEmpty) {
        errors[field.name] = `${label} is required`;
        continue;
      }
    }

    if (strVal === '') continue;

    if (type === 'textarea' && strVal.length > 5000) {
      errors[field.name] = `${label} must be 5000 characters or less`;
      continue;
    } else if (['text', 'email', 'phone', 'url'].includes(type) && strVal.length > 255) {
      errors[field.name] = `${label} must be 255 characters or less`;
      continue;
    }

    if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(strVal)) {
      errors[field.name] = `${label} must be a valid email address`;

    } else if (type === 'phone') {
      const digits = strVal.replace(/\D/g, '');
      if (strVal.startsWith('+91') ? digits.slice(2).length !== 10 : (digits.length < 10 || digits.length > 15)) {
        errors[field.name] = `${label} must be a valid phone number`;
      }

    } else if (['number', 'decimal', 'currency'].includes(type) && Number.isNaN(Number(strVal))) {
      errors[field.name] = `${label} must be a valid number`;

    } else if (type === 'url' && !/^https?:\/\/.+/i.test(strVal)) {
      errors[field.name] = `${label} must be a valid URL (http:// or https://)`;

    } else if (['select', 'radio', 'dropdown', 'picklist'].includes(type) && Array.isArray(field.options) && field.options.length > 0) {
      if (!field.options.includes(strVal)) {
        errors[field.name] = `${label} has an invalid option`;
      }
    }
  }

  const keys = Object.keys(errors);
  return {
    valid: keys.length === 0,
    errors,
    firstError: keys.length > 0 ? errors[keys[0]] : null,
  };
}

/**
 * React Hook Form resolver backed by validateRecordFields + sanitizeRecordFields.
 * Use with `mode: 'onBlur'` for instant centralized field-level validation.
 */
export function createFieldResolver(fields = []) {
  return async (values) => {
    const sanitized = sanitizeRecordFields(fields, values);
    const { valid, errors } = validateRecordFields(fields, sanitized);
    if (valid) {
      return { values: sanitized, errors: {} };
    }
    const rhfErrors = {};
    for (const [key, message] of Object.entries(errors)) {
      rhfErrors[key] = { type: 'validation', message };
    }
    return { values: {}, errors: rhfErrors };
  };
}
