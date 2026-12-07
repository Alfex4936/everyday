# Everyday 개발 로그
A static GitHub Pages archive. Serve locally with `python3 -m http.server 8000`. Reading progress and completion live only in localStorage per browser; no trackers or account system.

## Publish
Enable GitHub Pages with **Deploy from a branch**, main, /(root). `.nojekyll` lets GitHub serve the repository files as-is. Append a validated original issue to `data/YYYY-MM.json` for its KST month; register that month in `data/catalog.json` once. Set `id` to a stable lowercase ASCII slug, `date` to YYYY-MM-DD, `time` to HH:MM (KST), `title` and `summary` to plain text, `tags` to Go and Kubernetes, and `body` to the article's Markdown. The viewer supports paragraphs, strong section titles, fenced code and HTTPS links. Keep private workplace and personal material out of the public archive.
