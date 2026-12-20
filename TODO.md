# TODO

Follow-ups for engebreth.com.

## Maintenance

- [ ] Regenerate `website/public/resume.pdf` whenever `resume.astro` changes (it's a
      prebuilt static file). From a local build served on a port:
      `chrome --headless=new --no-pdf-header-footer --print-to-pdf=website/public/resume.pdf http://localhost:PORT/resume/`

## Done

- [x] Content-Security-Policy header added to the CloudFront ResponseHeadersPolicy (`lib/constructs/site.ts`).
- [x] Prebuilt `/resume.pdf` linked from the resume page; fixed pre-existing print bugs
      (nav/footer not hidden, scroll-fade content invisible, dark background bleed).
- [x] Project cards fully clickable via an accessible stretched-link pattern.
- [x] Home "about" value-prop given more typographic weight.
- [x] Resume tightened to 2 pages with a print-density pass.
