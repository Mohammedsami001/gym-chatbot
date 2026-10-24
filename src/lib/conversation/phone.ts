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

  let cleaned = raw.trim().replace(/[\s\-\(\)\.]/g, "");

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
