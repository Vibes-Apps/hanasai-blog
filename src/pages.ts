import { BASE, BLOG_DESCRIPTION, BLOG_TITLE, BLOG_URL, BRAND, CTA_URL, FEED_TITLE, LANG, SITE_URL } from "./config.js";
import type { Post } from "./posts.js";
import { coverPath } from "./schema.js";
import { blogPosting, breadcrumb, itemList, jsonLdScript, type LdNode } from "./seo.js";
import type { Shell } from "./shell.js";
import { tagLabel, TAGS } from "./tags.js";

type Tag = (typeof TAGS)[number];

// Blog sayfalarının HTML'i. CSP (public/_headers): tek script çekirdeğin çerez onayı betiği (assets/consent-*.js; GA4'ü
// yalnızca "Accept"ten sonra o yükler, VIB-157), satır içi script ve stil yok; her görünüm assets'teki CSS'te.
// Görünüm çekirdekteki alt sayfalarla aynı iskelet: üst çubuk + <main class="doc"> + footer (Ink & Lagoon).

export const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface Assets {
  css: string; // ör. assets/blog-ABC123.css (BASE'e göre)
  font?: string;
  favicon: string;
  consentJs: string; // ör. assets/consent-ABC123.js: çerez bandı ve GA4 (vendor/site/consent.js)
}

export interface Ctx {
  assets: Assets;
  shell: Shell;
}

interface Meta {
  title: string;
  description: string;
  path: string; // ör. /blog/x
  type?: "website" | "article";
  published?: string;
  modified?: string;
  tags?: string[];
  noindex?: boolean;
  // Varsayılan: sayfanın kendi adresi. Yazıda bilgi bloğundaki canonical ile değişebilir.
  canonical?: string;
  // Paylaşım kartı görseli (kapak); varsa büyük kart (summary_large_image).
  image?: { url: string; alt: string };
  // Yapılandırılmış veri (VIB-72): src/seo.ts. noindex sayfada yazılmaz.
  jsonLd?: LdNode[];
}

export const tagPath = (tag: string): string => `${BASE}/tag/${tag}`;
const abs = (path: string): string => `${SITE_URL}${path}`;

// Kapak görseli: önerilen 1200×630 (paylaşım kartı oranı). Sayfada aynı oranda kırpılır (object-fit), düzen kaymaz.
const COVER_W = 1200;
const COVER_H = 630;
const coverImg = (p: Post, cls: string, eager = false): string =>
  p.cover && p.coverAlt
    ? `<img class="${cls}" src="${esc(coverPath(p.cover))}" alt="${esc(p.coverAlt)}" width="${COVER_W}" height="${COVER_H}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`
    : "";

const DATE_FMT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const formatDate = (iso: string): string => DATE_FMT.format(new Date(`${iso}T00:00:00Z`));
const time = (iso: string): string => `<time datetime="${iso}">${formatDate(iso)}</time>`;

function head(m: Meta, a: Assets): string {
  const url = m.canonical ?? abs(m.path);
  const lines = [
    `<meta charset="utf-8">`,
    // Çekirdekteki gibi head'de modül (ertelenir; footer'daki "Cookie settings"i betik görünür yapar). Başka Google etiketi yok.
    `<script type="module" src="${BASE}/${a.consentJs}"></script>`,
    `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`,
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}">`,
    m.noindex ? `<meta name="robots" content="noindex">` : `<link rel="canonical" href="${esc(url)}">`,
    `<meta name="theme-color" content="#FBFAF7">`,
    `<link rel="icon" href="${BASE}/${a.favicon}" type="image/svg+xml">`,
    ...(a.font ? [`<link rel="preload" href="${BASE}/${a.font}" as="font" type="font/woff2" crossorigin>`] : []),
    `<link rel="stylesheet" href="${BASE}/${a.css}">`,
    `<link rel="alternate" type="application/rss+xml" title="${esc(FEED_TITLE)}" href="${BLOG_URL}feed.xml">`,
    `<meta property="og:site_name" content="${BRAND}">`,
    `<meta property="og:locale" content="en_GB">`,
    `<meta property="og:type" content="${m.type ?? "website"}">`,
    `<meta property="og:title" content="${esc(m.title)}">`,
    `<meta property="og:description" content="${esc(m.description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    ...(m.image
      ? [`<meta property="og:image" content="${esc(m.image.url)}">`, `<meta property="og:image:alt" content="${esc(m.image.alt)}">`]
      : []),
    ...(m.published ? [`<meta property="article:published_time" content="${m.published}">`] : []),
    ...(m.modified ? [`<meta property="article:modified_time" content="${m.modified}">`] : []),
    ...(m.tags ?? []).map((t) => `<meta property="article:tag" content="${esc(t)}">`),
    `<meta name="twitter:card" content="${m.image ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${esc(m.title)}">`,
    `<meta name="twitter:description" content="${esc(m.description)}">`,
    ...(m.image
      ? [`<meta name="twitter:image" content="${esc(m.image.url)}">`, `<meta name="twitter:image:alt" content="${esc(m.image.alt)}">`]
      : []),
    ...(m.jsonLd?.length && !m.noindex ? [jsonLdScript(m.jsonLd)] : []),
  ];
  return lines.join("\n");
}

function layout(m: Meta, ctx: Ctx, main: string): string {
  return `<!doctype html>
<html lang="${LANG}">
<head>
${head(m, ctx.assets)}
</head>
<body>
${ctx.shell.header}
<main class="doc blog">
${main}
</main>
${ctx.shell.footer}
</body>
</html>
`;
}

// Kartlardaki küçük etiketler (görünen ad, etiket sayfasına link).
const tagList = (tags: string[]): string =>
  tags.length ? `<ul class="post-tags" aria-label="Topics">${tags.map((t) => `<li><a class="tag" href="${tagPath(t)}">${esc(tagLabel(t))}</a></li>`).join("")}</ul>` : "";

// Yazı başlığının üstündeki etiket kutucukları (yazının bütün etiketleri).
const topicPills = (tags: string[]): string =>
  tags.length
    ? `<ul class="post-topics" aria-label="Topics">${tags.map((t) => `<li><a class="topic-pill" href="${tagPath(t)}">${esc(tagLabel(t))}</a></li>`).join("")}</ul>`
    : "";

// Liste ve etiket sayfalarındaki büyük konu butonları: "All" + sabit listenin bütün etiketleri (yazısı olmasa da), Ahmet'in sırasıyla.
// JavaScript yok: her buton kendi sayfasına giden bir link, etkin olan aria-current ile işaretli.
function topicBar(active: string | null): string {
  const item = (href: string, label: string, on: boolean) =>
    `<li><a class="topic${on ? " topic--active" : ""}" href="${href}"${on ? ' aria-current="page"' : ""}>${esc(label)}</a></li>`;
  return `<nav class="topics" aria-label="Topics">
<ul>
${item(`${BASE}/`, "All", active === null)}
${TAGS.map((t) => item(tagPath(t.slug), t.label, active === t.slug)).join("\n")}
</ul>
</nav>`;
}

const minutes = (p: Post): string => `${p.readingMinutes} min read`;

// Liste kartı: (varsa kapak), başlık, tarih, okuma süresi, açıklama, etiketler.
function card(p: Post, h: "h2" | "h3"): string {
  const cover = p.cover ? `<a class="post-card__cover" href="${p.path}" tabindex="-1" aria-hidden="true">${coverImg(p, "cover")}</a>\n` : "";
  return `<li class="post-card${p.cover ? " post-card--cover" : ""}">
${cover}<${h} class="post-card__title"><a href="${p.path}">${esc(p.title)}</a></${h}>
<p class="post-meta">${time(p.date)}<span aria-hidden="true"> · </span>${minutes(p)}</p>
<p class="post-card__desc">${esc(p.description)}</p>
${tagList(p.tags)}
</li>`;
}

const postList = (posts: Post[], h: "h2" | "h3" = "h2"): string => `<ul class="post-list">\n${posts.map((p) => card(p, h)).join("\n")}\n</ul>`;

export function indexPage(posts: Post[], ctx: Ctx): string {
  const body = posts.length
    ? postList(posts)
    : `<p class="blog-empty">There are no posts yet. Please check back soon.</p>`;
  return layout(
    {
      title: `${BLOG_TITLE} · ${BRAND}`,
      description: BLOG_DESCRIPTION,
      path: `${BASE}/`,
      noindex: posts.length === 0,
      jsonLd: [breadcrumb([["Blog", BLOG_URL]]), itemList(BLOG_URL, posts)],
    },
    ctx,
    `<header class="blog-head">
<h1>${esc(BLOG_TITLE)}</h1>
<p class="lead">${esc(BLOG_DESCRIPTION)}</p>
</header>
${topicBar(null)}
${body}`,
  );
}

// Etiket sayfası: sabit listenin her etiketi için üretilir. Yazısı yoksa "henüz yazı yok" ve noindex (sitemap'e de girmez).
export function tagPage(tag: Tag, posts: Post[], ctx: Ctx): string {
  const body = posts.length
    ? postList(posts)
    : `<p class="blog-empty">No posts in this topic yet. <a href="${BASE}/">See all posts</a>.</p>`;
  return layout(
    {
      title: `${tag.label} · ${BRAND} blog`,
      description: tag.description,
      path: tagPath(tag.slug),
      noindex: posts.length === 0,
      jsonLd: [breadcrumb([["Blog", BLOG_URL], [tag.label, abs(tagPath(tag.slug))]]), itemList(abs(tagPath(tag.slug)), posts)],
    },
    ctx,
    `<header class="blog-head">
<p class="label"><a href="${BASE}/">Blog</a></p>
<h1>${esc(tag.label)}</h1>
<p class="lead">${esc(tag.description)}</p>
</header>
${topicBar(tag.slug)}
${body}`,
  );
}

// İçindekiler (VIB-153): gövdedeki h2'ler, yazının başında; JavaScript yok, her satır başlığın kimliğine link.
// Numarasız liste: kimi başlık zaten numaralı ("1. Hanas: ..."), <ol> "4. 1. Hanas" gösterirdi.
// Kısa yazıda gürültü olmasın diye en az TOC_MIN_SECTIONS bölüm varsa çıkar. Sabit üst çubuğun altında kalmayı
// sitenin `scroll-padding-top`'ı sağlar (vendor/site/site.css).
export const TOC_MIN_SECTIONS = 3;

// Yazar gövdeye kendi içindekiler listesini koyduysa (ör. "## Contents") otomatik kutu çıkmaz: aynı liste iki kez görünmesin.
// O listenin #linkleri başlık kimlikleriyle çalışır (src/markdown.ts headingSlug).
const OWN_TOC_RE = /^(contents|table of contents|in this article|on this page)$/i;

export function tocHtml(p: Post): string {
  const sections = p.headings.filter((h) => h.level === 2);
  if (sections.length < TOC_MIN_SECTIONS || sections.some((h) => OWN_TOC_RE.test(h.text))) return "";
  return `<nav class="toc" aria-labelledby="toc-h">
<h2 id="toc-h">In this article</h2>
<ul>
${sections.map((h) => `<li><a href="#${esc(h.id)}">${esc(h.text)}</a></li>`).join("\n")}
</ul>
</nav>
`;
}

export function postPage(p: Post, related: Post[], ctx: Ctx): string {
  // "Last updated" yalnızca yayın tarihinden farklıysa; kaynağı JSON-LD'deki dateModified ile aynı (`updated`).
  const updated = p.updated && p.updated !== p.date ? `<span aria-hidden="true"> · </span>Last updated ${time(p.updated)}` : "";
  const rel = related.length
    ? `<nav class="related doc-sec" aria-labelledby="related-h">
<h2 id="related-h">Related posts</h2>
${postList(related, "h3")}
</nav>`
    : "";
  return layout(
    {
      title: `${p.title} · ${BRAND}`,
      description: p.description,
      path: p.path,
      type: "article",
      published: p.date,
      ...(p.updated ? { modified: p.updated } : {}),
      tags: p.tags.map(tagLabel),
      canonical: p.canonicalUrl,
      ...(p.cover && p.coverAlt ? { image: { url: abs(coverPath(p.cover)), alt: p.coverAlt } } : {}),
      jsonLd: [blogPosting(p), breadcrumb([["Blog", BLOG_URL], [p.title, p.url]])],
    },
    ctx,
    `<article class="post">
<header class="post-head">
<p class="label"><a href="${BASE}/">Blog</a></p>
${topicPills(p.tags)}
<h1>${esc(p.title)}</h1>
<p class="post-meta">${time(p.date)}${updated}<span aria-hidden="true"> · </span>By ${esc(p.author)}<span aria-hidden="true"> · </span>${minutes(p)}</p>
</header>
${p.cover ? `<figure class="post-cover">${coverImg(p, "cover", true)}</figure>\n` : ""}${tocHtml(p)}<div class="prose">
${p.html}</div>
</article>
<aside class="post-cta" aria-labelledby="cta-h">
<h2 id="cta-h">Set up your receptionist</h2>
<p>Tell us your website. We set up a receptionist you can try from your browser, and nothing goes to guests until you ask us to switch it on. No card and no sales call needed.</p>
<div class="doc-actions"><a class="btn btn--primary" href="${CTA_URL}">Start free trial</a></div>
</aside>
${rel}`,
  );
}

export function notFoundPage(ctx: Ctx): string {
  return layout(
    { title: `Page not found · ${BRAND}`, description: "This blog page does not exist.", path: `${BASE}/404`, noindex: true },
    ctx,
    `<header class="blog-head">
<h1>Page not found</h1>
<p class="lead">This page does not exist or has moved.</p>
</header>
<div class="doc-actions"><a class="btn btn--primary" href="${BASE}/">See all posts</a><a class="btn btn--secondary" href="/">Go to the ${BRAND} home page</a></div>`,
  );
}

// RSS 2.0 (en-GB). pubDate RFC 822, tarih UTC gece yarısı.
export function rssXml(posts: Post[]): string {
  const x = (s: string) => esc(s);
  const rfc822 = (iso: string) => new Date(`${iso}T00:00:00Z`).toUTCString();
  const items = posts
    .map(
      (p) => `    <item>
      <title>${x(p.title)}</title>
      <link>${p.url}</link>
      <guid isPermaLink="true">${p.url}</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
      <description>${x(p.description)}</description>
${p.tags.map((t) => `      <category>${x(tagLabel(t))}</category>`).join("\n")}
    </item>`.replace(/\n\n/g, "\n"),
    )
    .join("\n");
  const last = posts[0] ? `\n    <lastBuildDate>${rfc822(posts.map((p) => p.updated ?? p.date).sort().at(-1)!)}</lastBuildDate>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${x(FEED_TITLE)}</title>
    <link>${BLOG_URL}</link>
    <description>${x(BLOG_DESCRIPTION)}</description>
    <language>${LANG.toLowerCase()}</language>
    <atom:link href="${BLOG_URL}feed.xml" rel="self" type="application/rss+xml"/>${last}
${items}
  </channel>
</rss>
`;
}

// Blogun kendi sitemap'i (çekirdekteki robots.txt buna ayrı bir Sitemap: satırıyla işaret eder).
export function sitemapXml(entries: { path: string; lastmod?: string }[]): string {
  const urls = entries
    .map((e) => `  <url><loc>${abs(e.path)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}</url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}
