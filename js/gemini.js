// Calls Google Gemini from the browser with the visitor's own key.
// No key is ever stored in this code; it comes from the visitor's localStorage.

import { aiFetch } from './freetries.js';
import { buildReceiptRequest, extractGeminiText, geminiErrorMessage, parseReceiptJson, cleanModelId, DEFAULT_MODEL } from './logic.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
const TIMEOUT_MS = 60_000;

/**
 * Read a receipt photo. Returns { vendor, date, totalCents, taxCents, category, notes }.
 * `categories` is the visitor's own category list (names only), offered to the model as choices.
 * Throws an Error with a plain message on any problem.
 */
export async function readReceipt({ apiKey, model, base64Jpeg, categories = [] }) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('Add your Gemini key in Settings first.');
  const modelId = cleanModelId(model) || DEFAULT_MODEL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await aiFetch(`${BASE}${encodeURIComponent(modelId)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
      },
      body: JSON.stringify(buildReceiptRequest(base64Jpeg, categories)),
      signal: controller.signal,
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('Google took too long to answer. Try again.');
    throw new Error('Could not reach Google. Check your internet connection.');
  } finally {
    clearTimeout(timer);
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = new Error(geminiErrorMessage(res.status, body));
    err.code = `http-${res.status}`; // only the category of this is used for stats, never the message
    throw err;
  }
  return parseReceiptJson(extractGeminiText(body), categories);
}
