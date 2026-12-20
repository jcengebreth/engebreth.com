# TODO

Follow-ups for engebreth.com.

## Maintenance

- [ ] Regenerate `website/public/resume.pdf` whenever `resume.astro` changes (it's a
      prebuilt static file). From a local build served on a port:
      `chrome --headless=new --no-pdf-header-footer --print-to-pdf=website/public/resume.pdf http://localhost:PORT/resume/`

## Nice-to-have (design)

- [ ] Make project cards fully clickable (larger hit area) rather than only the "View on GitHub" link.
- [ ] Give the home "about" sentence (the value prop) more typographic weight — it's the pitch.
- [ ] Consider tightening the resume to 2 pages (print-density pass) — currently 3 in the PDF.

## Done

- [x] Content-Security-Policy header added to the CloudFront ResponseHeadersPolicy (`lib/constructs/site.ts`).
- [x] Prebuilt `/resume.pdf` linked from the resume page; fixed pre-existing print bugs
      (nav/footer not hidden, scroll-fade content invisible, dark background bleed).
