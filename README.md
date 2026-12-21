# Amica Café – demo website

A static **preview** website for Amica Café: plain HTML, CSS and a little vanilla JavaScript.
It is not a live booking, ordering or enquiry system, and it is marked `noindex`.

## Run it

Requires Node.js 20 or newer (built with 24). No framework; the only dependency is `sharp`, used
solely to regenerate image derivatives.

```
npm install        # only needed for `npm run images`
npm run dev        # build, then preview at http://localhost:4173/
```

| Command | What it does |
| --- | --- |
| `npm run build` | Generates the site into `dist/` (demo mode) |
| `npm run serve` | Serves `dist/` locally, including the 404 page |
| `npm test` | Runs the focused tests (build first) |
| `npm run validate` | Checks the content files and reports pending fields |
| `npm run validate:live` | Shows everything still blocking a live launch |
| `npm run images` | Regenerates `src/img/` from the originals in `images/` |
| `npm run checklist` | Regenerates `docs/CLIENT_CONTENT_CHECKLIST.md` from the data |

`dist/` is ordinary static files and can be uploaded to any static host. Links are root-relative
(`/menu/`), so serve it from the root of a domain or subdomain rather than opening files directly.
Use host-level password protection for a private review link; `noindex` is not access control.

## How it is organised

```
images/, *.pdf        Original supplied assets – never modified, never published as-is
src/data/             business.json, hire.json, menu.json, assets.json  <- all facts live here
src/lib/              content.mjs (loading + validation), render.mjs (escaping, placeholders)
src/styles/           tokens.css (design variables), global.css
src/js/               navigation.js, enquiry.js, enquiry-validate.js
src/img/, src/fonts/  Optimised image derivatives, self-hosted fonts (Bree Serif, Source Sans 3 – SIL OFL)
scripts/build.mjs     Page templates + generator
tests/                Node test runner tests
docs/                 Client checklist, asset inventory, menu notes, QA report, screenshots
```

### Updating content

Every fact is a field in `src/data/`:

```json
{ "value": null, "status": "pending", "placeholder": "[Maximum seated guest count]", "source": null }
```

To fill one in, set `value`, change `status` to `"confirmed"` and record the `source`
(for example `"Client questionnaire, 2 Dec 2026"`), then run `npm run build`. Pending fields render
as dashed placeholders. Facilities use `true` / `false` / `null`; `null` shows "To be confirmed",
never "No".

To add the owner photo: put it in `images/`, add an entry to `assets.json`, run `npm run images`,
then set `identity.ownerPhoto.value` to the asset id and its status to `"confirmed"`.

## Demo and live modes

Two explicit settings (flags, or the `SITE_MODE` / `FORM_DELIVERY` environment variables):

| `--mode` | `--form` | Result |
| --- | --- | --- |
| `demo` (default) | `preview` | Preview site, demo form that sends nothing (default while no Formspree endpoint is set) |
| any | `formspree` | Real enquiries sent to Formspree (default once an endpoint is set) |
| `live` | `disabled` | Form replaced by contact details |
| `live` | `preview` | Rejected |

### Enquiries through Formspree

1. In Formspree, create a form and copy its endpoint from the Integration tab (it looks like `https://formspree.io/f/abcd1234`).
2. Paste it into `src/data/site.json` as `enquiries.formspreeEndpoint`, then build and push.
3. Leave Formspree's CAPTCHA on its default setting. The form is a normal HTML submission, so Formspree shows its own
   "I'm not a robot" page after Send and then its thank-you page. Nothing else is needed in the site code, and the site
   itself still loads no Google scripts and sets no cookies.
4. Do not switch Formspree to "Custom reCAPTCHA" unless you also add Google's reCAPTCHA script and site key to the form
   and update the cookies and privacy pages, because that script runs on this site.
5. Send a test enquiry from the live site and check it arrives.

The form also includes Formspree's `_gotcha` honeypot field and a `_subject` line such as
"New enquiry: Children's birthday party, 20 guests, Sunday, 14 March 2027". The visitor's email field is named
`email`, so replying to Formspree's notification email goes straight to them.

## Deployment

Two GitHub Actions workflows run on every push to `main`:

| Workflow | Builds | Goes to |
| --- | --- | --- |
| `.github/workflows/hostinger.yml` | **Live** site (`--mode=live`): indexable, canonical links, sitemap advertised, `.htaccess` | The `hostinger` branch, which Hostinger pulls into `public_html` |
| `.github/workflows/pages.yml` | **Demo** copy (`noindex`) in the `/Amica-Cafe-Demo` sub-folder | GitHub Pages |

The live address is `site.url` in `src/data/site.json` (`https://www.amicacafe.co.uk`). The live build
writes an `.htaccess` that redirects `http://` and the bare domain to that address, serves `404.html`,
turns off folder listings, hides Hostinger's `.git` folder, and sets caching and basic security headers.

### One-time Hostinger setup

1. **Domain and SSL:** in hPanel, add `amicacafe.co.uk` as a website, point the domain at Hostinger, and
   turn on the free SSL certificate (Security → SSL). The `.htaccess` sends everyone to `https://www.`, so
   SSL must cover both `amicacafe.co.uk` and `www.amicacafe.co.uk`.
2. **Empty `public_html`:** Hostinger only deploys from Git into an empty folder. Delete its default files
   (File Manager → `public_html`, e.g. `default.php`).
3. **Connect the repository:** hPanel → Websites → *Manage* → Advanced → **GIT**.
   - Repository: `https://github.com/Martinez-2305/Amica-Cafe-Demo.git`
   - Branch: `hostinger`
   - Directory: leave empty (deploys to `public_html`)
   - Press *Create*, then *Deploy* once.
   The `hostinger` branch appears after the first push to `main` with this workflow in place.
   A private repository also needs Hostinger's SSH key added to GitHub as a read-only *deploy key*.
4. **Automatic deployment:** on the same GIT page, choose *Auto deployment* and copy the webhook URL. In
   GitHub: repository *Settings → Webhooks → Add webhook*, paste it as the Payload URL, content type
   `application/json`, "Just the push event", then *Add webhook*. Each new build now goes live within a minute.
5. **Formspree:** in the form's settings, restrict submissions to `www.amicacafe.co.uk` (and keep the
   GitHub Pages address if the demo copy should still be able to send enquiries).
6. **Search engines:** add the site to Google Search Console and submit `https://www.amicacafe.co.uk/sitemap.xml`.

If a push to `main` breaks a launch check (for example a required field set back to pending), the
Hostinger workflow fails before publishing and the live site stays as it was.

## Before going live

See `docs/QA_REPORT.md` for the full list. Still open: the enquiry retention period in the privacy
notice, a year-round owners photo after the Christmas period, and an updated menu PDF.
