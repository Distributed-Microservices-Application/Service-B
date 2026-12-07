const BIGINT_MIN = -(2n ** 63n);
const BIGINT_MAX = 2n ** 63n - 1n;

const INTEGER_PATTERN = /^[+-]?\d+$/;

/**
 * Validate one value taken from the request body and return it as a decimal
 * string suitable for PostgreSQL's `bigint`.
 *
 * Accepts a JSON number (must be a safe integer) or a decimal string so
 * callers can send values beyond JavaScript's ±2^53 range. Returns `null`
 * when the input is not a valid 64-bit integer.
 */
export function parseAmount(input) {
  let value;

  if (typeof input === 'number') {
    if (!Number.isSafeInteger(input)) return null;
    value = BigInt(input);
  } else if (typeof input === 'string' && INTEGER_PATTERN.test(input.trim())) {
    value = BigInt(input.trim());
  } else {
    return null;
  }

  if (value < BIGINT_MIN || value > BIGINT_MAX) return null;

  return value.toString();
}

/**
 * PostgreSQL returns `bigint` as a string to avoid precision loss. Reply with a
 * JSON number while it is exactly representable, otherwise keep the string.
 */
export function serializeTotal(value) {
  const asNumber = Number(value);
  return Number.isSafeInteger(asNumber) ? asNumber : String(value);
}
