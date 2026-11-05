/**
 * Extracts a candidate phone number from compound IDs (e.g. BotSailor "919967337892-484383",
 * WhatsApp JID "919967337892@s.whatsapp.net", or "whatsapp:+919967337892").
 */
export function extractPhoneCandidate(raw: string): string {
  let cleaned = raw.trim();

  // Strip prefix like whatsapp: or tel:
  cleaned = cleaned.replace(/^(whatsapp|tel):/i, "");

  // Strip WhatsApp domain suffix (e.g. @s.whatsapp.net, @c.us, @g.us)
  if (cleaned.includes("@")) {
    cleaned = cleaned.split("@")[0];
  }

  // If the string contains a hyphen, underscore, or colon, check if it's a compound ID
  // e.g. "919967337892-484383" where total digits exceed standard 15 E.164 max
  const digitsOnly = cleaned.replace(/\D/g, "");
  if (digitsOnly.length > 15 && /[-_:]/.test(cleaned)) {
    const parts = cleaned.split(/[-_:]/);
    // Find the part that looks like an international/national phone number (10 to 15 digits)
    const phonePart = parts.find((p) => {
      const d = p.replace(/\D/g, "");
      return d.length >= 10 && d.length <= 15;
    });
    if (phonePart) {
      cleaned = phonePart;
    }
  }

  return cleaned;
}

/**
 * Normalizes a phone number to standard international E.164 format.
 * Defaults to country code +91 (India) for 10-digit local inputs.
 */
export function normalizePhoneE164(
  raw: string,
  defaultCountryCode = "91"
): string {
  if (!raw || typeof raw !== "string") {
    throw new Error("Invalid phone input: phone number is required.");
  }

  const candidate = extractPhoneCandidate(raw);
  let cleaned = candidate.trim().replace(/[\s\-\(\)\.]/g, "");

  if (cleaned.startsWith("00")) {
    cleaned = "+" + cleaned.slice(2);
  } else if (cleaned.startsWith("+")) {
    // Already has plus, strip any internal non-digits
    cleaned = "+" + cleaned.slice(1).replace(/\D/g, "");
  } else {
    // No plus
    const digitsOnly = cleaned.replace(/\D/g, "");
    if (digitsOnly.length === 10) {
      cleaned = `+${defaultCountryCode}${digitsOnly}`;
    } else if (digitsOnly.length === 11 && digitsOnly.startsWith("0")) {
      cleaned = `+${defaultCountryCode}${digitsOnly.slice(1)}`;
    } else if (digitsOnly.length >= 11 && digitsOnly.length <= 15) {
      cleaned = `+${digitsOnly}`;
    } else {
      cleaned = `+${digitsOnly}`;
    }
  }

  if (!isValidPhoneE164(cleaned)) {
    throw new Error(
      `Invalid international phone number "${raw}". Must be valid E.164 format.`
    );
  }

  return cleaned;
}

export function isValidPhoneE164(phone: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(phone);
}
