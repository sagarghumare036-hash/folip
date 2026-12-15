import DOMPurify from 'dompurify'

// Links may be web, mail or in-document; images may only be embedded (data:) or ones we created (blob:).
// Everything else, javascript: included, is dropped.
const ALLOWED_URI = /^(?:blob:|data:image\/(?:png|jpe?g|gif|webp|svg\+xml);|https?:|mailto:|#|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i

/** Reduces untrusted document HTML to plain reading markup: no scripts, styles, forms or embeds. */
export function sanitizeHtml(dirty: string): string {
  return DOMPurify.sanitize(dirty, {
    USE_PROFILES: { html: true },
    ALLOWED_URI_REGEXP: ALLOWED_URI,
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'audio', 'video'],
    FORBID_ATTR: ['style']
  })
}
