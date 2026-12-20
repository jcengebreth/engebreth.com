# TODO

Tracked follow-ups from the Dec 2026 UX/accessibility pass. Low-priority / larger-scope items intentionally deferred.

## Security headers

- [ ] Add a `Content-Security-Policy` header to the CloudFront `ResponseHeadersPolicy` in `lib/constructs/site.ts`.
  - On-brand for a security engineer's site; the one conspicuous header still missing (HSTS, frame, referrer, content-type are already set).
  - Requires accommodating the inline JSON-LD (`Base.astro`) and the inline `onclick="window.print()"` (`resume.astro`) — use a hash/nonce or move the handler into the module script so `script-src` can stay strict.

## Resume

- [ ] Provide a prebuilt `/resume.pdf` (in `website/public/`) linked from the resume page, in addition to the existing Print / Save as PDF button.
  - More predictable for recruiter / ATS workflows than client-side print.

## Nice-to-have (design)

- [ ] Make project cards fully clickable (larger hit area) rather than only the "View on GitHub" link.
- [ ] Give the home "about" sentence (the value prop) more typographic weight — it's the pitch.
