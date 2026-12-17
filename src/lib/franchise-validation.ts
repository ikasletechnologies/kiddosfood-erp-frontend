// Super Admin Add / Edit Franchise form rules. Mirrors the backend's
// src/modules/franchise/franchise.validation.ts — keep the two in sync.
// Not used by Headquarters Setup (/setup).

export const EMAIL_REGEX =
  /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PINCODE_REGEX = /^[1-9]\d{5}$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;

export type FranchiseFieldErrors = Partial<
  Record<
    "aadhaarNumber" | "panNumber" | "gstNumber" | "address" | "pincode" | "email" | "password" | "contactNum" | "photo",
    string
  >
>;

export function validateEmail(raw: string): string | undefined {
  const email = raw.trim();
  if (!email) return "Email ID is required";
  if (email.length > 254 || !EMAIL_REGEX.test(email)) return "Enter a valid email address (e.g. admin@example.com)";
}

export function validatePassword(password: string): string | undefined {
  if (!password) return "Password is required";
  if (password.length < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters`;
  if (password.length > PASSWORD_MAX) return `Password must be at most ${PASSWORD_MAX} characters`;
}

// Optional fields: only validated when a value is entered.
export function validateAadhaar(raw: string): string | undefined {
  const v = raw.replace(/\s/g, "");
  if (v && !/^\d{12}$/.test(v)) return "Aadhaar number must be exactly 12 digits";
}

export function validatePan(raw: string): string | undefined {
  const v = raw.trim().toUpperCase();
  if (v && !PAN_REGEX.test(v)) return "Enter a valid PAN (format: AAAAA9999A)";
}

export function validateGstin(raw: string): string | undefined {
  const v = raw.trim().toUpperCase();
  if (v && !GSTIN_REGEX.test(v)) return "Enter a valid 15-character GSTIN (e.g. 27AAAAA0000A1Z5)";
}

export function validatePincode(raw: string): string | undefined {
  const v = raw.trim();
  if (v && !PINCODE_REGEX.test(v)) return "Enter a valid 6-digit PIN code";
}
