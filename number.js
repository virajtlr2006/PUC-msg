export function formatPhoneNumber(value) {
  if (value === null || value === undefined) return "";

  const str = String(value).trim();

  // Take only the first part before -, comma, /, ;
  const firstPart = str.split(/[-,;/]/)[0];

  // Remove all non-digits (spaces, brackets, etc.)
  return firstPart.replace(/\D/g, "");
}