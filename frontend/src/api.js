export const API_URL = import.meta.env.VITE_API_URL || '';

export async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, options);
  const type = response.headers.get('content-type') || '';
  const body = type.includes('application/json') ? await response.json() : await response.blob();
  if (!response.ok) {
    const detail = body?.detail ?? body?.error;
    const message = typeof detail === 'string' ? detail
      : Array.isArray(detail) ? detail.map(item => `${item.loc?.join('.')}: ${item.msg}`).join('; ')
      : detail?.message ? `${detail.message} ${(detail.errors || []).map(item => typeof item === 'string' ? item : `Row ${item.row}: ${item.error}`).join('; ')}`
      : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return body;
}
