// JS string iteration creates temporary arrays for large baked fields.
export function unpackBase64(value) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(value);
  const input = atob(value), bytes = new Uint8Array(input.length);
  for (let i = 0; i < input.length; i++) bytes[i] = input.charCodeAt(i);
  return bytes;
}
