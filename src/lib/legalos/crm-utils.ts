export function normalizePhoneForDuplicateCheck(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  if (/^0061\d{9}$/.test(digits)) return digits.slice(2);
  if (/^61\d{9}$/.test(digits)) return digits;
  if (/^610\d{9}$/.test(digits)) return `61${digits.slice(3)}`;
  if (/^0\d{9}$/.test(digits)) return `61${digits.slice(1)}`;
  return digits;
}
