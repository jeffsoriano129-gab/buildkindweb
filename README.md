# BuildKind Web — website

Static HTML site. All pages live in `public/`.

- Edit header, footer & icons: `public/assets/layout.js`
- Styles: `public/assets/styles.css` · Behaviour: `public/assets/main.js`
- Homepage: `public/assets/home.css` (homepage-only design, scoped to `#main`; it imports styles.css in a lower cascade layer so the shared header/footer still apply). Images: `public/assets/img/`.
- Preview locally: `npx serve public` then open http://localhost:3000
- Deploy: push to GitHub (auto-deploys if connected in Cloudflare) or run `npx wrangler deploy`

## Blog

- Every post lives at `public/blog/<post-slug>/index.html` and is served at `/blog/<post-slug>/`.
- **Every post uses the same template:** copy `public/blog/wordpress-site-too-slow/index.html` and change only the content, meta tags, structured data and images. Blog styles: `public/assets/blog.css`.
- Post pages use `<body class="blog-post">` and a dark `.post-hero`; set the hero photo with `style="--hero-image:url(...)"`.
- Post images go in `public/assets/blog/<post-slug>.webp` (plus a `.jpg` copy for `og:image`).
- For each new post: add a card at the top of `public/blog/index.html` (newest first, plus a category chip if it is new),
  add it to the `blogPost` list in that page's structured data, and add its URL to `public/sitemap.xml`.
- Read counts: `public/assets/blog.js` calls the Worker at `/api/views` (`src/index.js`), which stores counts in the `VIEWS` KV namespace
  (binding in `wrangler.jsonc`). Each post's meta line and each blog card carry a hidden `.post-views` element that the script fills in.
