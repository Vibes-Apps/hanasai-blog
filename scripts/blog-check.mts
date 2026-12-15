// Blog sayfalarının gerçek tarayıcı kontrolü (headless Chrome): 390 ve 1280 px'te yatay taşma, CSP ihlali, konsol/ağ hatası,
// stil ve fontun yüklenmesi; çerez bandı ve GA4 (VIB-157, çekirdek TECH_PLAN §31). Yerelde: `npm run build:drafts` +
// `npm run dev` açıkken
//   npx tsx scripts/blog-check.mts [--base http://127.0.0.1:8790] [--shots .wrangler/shots]
// Canlıda: npx tsx scripts/blog-check.mts --base https://gethanas.com --paths /blog/,/blog/<slug>
// Accept adımı gerçek gtm.js'i yükler: GA4'e (yerelde 127.0.0.1 adresiyle) bir test ziyareti yazar. Canlıda ayrıca site ile
// blogun ortak seçimi denenir (/about'ta Accept → blogda bant yok; blogda Reject → /about'ta bant yok).
import { mkdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { Browser, checker, type Page } from "./lib/cdp.mjs";

const { values } = parseArgs({
  options: {
    base: { type: "string", default: "http://127.0.0.1:8790" },
    shots: { type: "string", default: ".wrangler/shots" },
    paths: { type: "string", default: "/blog/,/blog/example-post,/blog/tag/example,/blog/does-not-exist" },
  },
});
const B = values.base!.replace(/\/$/, "");
const SHOTS = values.shots!;
mkdirSync(SHOTS, { recursive: true });
const PATHS = values.paths!.split(",").filter(Boolean);
const WIDTHS = [390, 1280];
const { check, failures } = checker();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Canlıda Cloudflare Web Analytics her HTML sayfasına beacon ekliyor; CSP engelliyor, veri gitmiyor (çekirdek TECH_PLAN §19).
const live = !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(B);
const known = (line: string): boolean => live && /cloudflareinsights\.com/.test(line);

// Çerez onayı (çekirdek site/client/consent.ts): onay yokken Google'a tek istek bile gitmez.
const GOOGLE = /^https:\/\/([\w-]+\.)*(googletagmanager\.com|google-analytics\.com|analytics\.google\.com)\//;
const googleReqs = (page: Page): string[] => page.requests().filter((u) => GOOGLE.test(u));
const BANNER = `!!document.getElementById("cookie-banner")`;
const GTM_TAGS = `document.querySelectorAll('script[src*="googletagmanager.com/gtm.js"]').length`;
const GTM_LOADED = `performance.getEntriesByType("resource").some((e) => e.name.startsWith("https://www.googletagmanager.com/gtm.js?id=GTM-"))`;
const CONSENT_DEFAULT = `(window.dataLayer || []).some((a) => a[0] === "consent" && a[1] === "default" && a[2].analytics_storage === "granted" && a[2].ad_storage === "denied" && a[2].ad_user_data === "denied" && a[2].ad_personalization === "denied")`;
const gaCookies = async (page: Page): Promise<string[]> =>
  (await page.cookies()).map((c) => c.name).filter((n) => n === "_ga" || n.startsWith("_ga_") || n === "_gid" || n.startsWith("_gat"));

async function waitFor(cond: () => Promise<boolean>, ms = 10000): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await cond()) return true;
    await sleep(250);
  }
  return cond();
}

const browser = await Browser.launch();
try {
  for (const path of PATHS) {
    for (const w of WIDTHS) {
      const page = await browser.page({ isolated: true });
      await page.viewport(w);
      await page.goto(`${B}${path}`);
      const label = `${path} @${w}`;
      const status = page.documentStatuses().at(-1);
      check(`${label}: durum kodu`, path.includes("does-not-exist") ? status === 404 : status === 200, String(status));
      // 404 sayfasının kendisi Chrome'da ağ hatası olarak loglanır: beklenen durum, sayılmaz.
      const errs = page.errors().filter((e) => !known(e) && !(path.includes("does-not-exist") && e.startsWith("log.network") && e.includes(path)));
      check(`${label}: CSP ihlali / konsol hatası yok`, errs.length === 0, errs.join(" | "));
      // İlk ziyaret: bant açık (taşma kontrolü bantla birlikte yapılır), Google'a istek yok.
      check(`${label}: ilk ziyarette çerez bandı görünür`, await page.eval<boolean>(BANNER));
      const g = googleReqs(page);
      check(`${label}: onaysız GTM yok, Google'a istek yok`, g.length === 0 && (await page.eval<number>(GTM_TAGS)) === 0, g.join(" | "));
      check(`${label}: yatay taşma yok`, !(await page.overflowX()));
      const styled = await page.eval<boolean>(`getComputedStyle(document.body).backgroundColor === "rgb(251, 250, 247)"`);
      check(`${label}: site CSS'i yüklendi`, styled);
      await page.eval("document.fonts.ready");
      const font = await page.eval<boolean>(`document.fonts.check('16px "Hanken Grotesk"') && [...document.fonts].some((f) => f.family.includes("Hanken") && f.status === "loaded")`);
      check(`${label}: Hanken Grotesk yüklendi`, font);
      // Taşmanın kaynağını bulmak için: sayfadan ve banttan geniş öğeler.
      const wide = await page.eval<string[]>(
        `[...document.querySelectorAll("main *, #cookie-banner *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && !e.closest(".table-wrap, pre, .topics")).slice(0, 5).map((e) => e.tagName + "." + e.className)`,
      );
      check(`${label}: içerik ve bant ekrandan taşmıyor`, wide.length === 0, wide.join(", "));
      await page.screenshot(`${SHOTS}/blog-${path.replace(/[^a-z0-9]+/gi, "_")}-${w}.png`);
    }
  }

  // Çerez bandı: Reject hatırlanır, Cookie settings bandı geri açar, Accept GTM'i yükler ve seçim sonraki sayfada geçerli,
  // Accept'ten sonra Reject GA çerezlerini siler. Çekirdekteki scripts/site-check.mts senaryosunun blog karşılığı.
  {
    const ok = PATHS.filter((p) => !p.includes("does-not-exist"));
    const p1 = ok[0]!;
    const p2 = ok[1] ?? p1;
    const page = await browser.page({ isolated: true });
    await page.viewport(390);
    await page.goto(`${B}${p1}`);
    check("çerez: ilk ziyarette bant görünür", await page.eval<boolean>(BANNER));
    await page.click('#cookie-banner button[data-consent="reject"]', { navigates: false });
    check("çerez: Reject → bant kapanır, GTM yok", !(await page.eval<boolean>(BANNER)) && (await page.eval<number>(GTM_TAGS)) === 0);
    await page.goto(`${B}${p1}`);
    check("çerez: Reject yeniden yüklemede hatırlanır, bant yok", !(await page.eval<boolean>(BANNER)));
    check("çerez: footer'da Cookie settings görünür", await page.eval<boolean>(`!document.querySelector("[data-cookie-settings]").hidden`));
    await page.click("[data-cookie-settings]", { navigates: false });
    check("çerez: Cookie settings bandı açar, önceki seçimi söyler", (await page.eval<string>(`document.getElementById("cookie-banner")?.textContent ?? ""`)).includes("You have rejected"));
    check("çerez: odak banttaki ilk düğmede", await page.eval<boolean>(`document.activeElement?.dataset.consent === "reject"`));
    check("çerez: Accept'ten önce Google'a hiç istek gitmedi", googleReqs(page).length === 0, googleReqs(page).join(" | "));
    await page.click('#cookie-banner button[data-consent="accept"]', { navigates: false });
    check("çerez: Accept → gtm.js yüklenir", (await page.eval<number>(GTM_TAGS)) === 1 && (await waitFor(() => page.eval<boolean>(GTM_LOADED))));
    check("çerez: Consent Mode v2 varsayılanı (analitik izinli, reklam kapalı)", await page.eval<boolean>(CONSENT_DEFAULT));
    await page.goto(`${B}${p2}`);
    check("çerez: Accept sonraki sayfada geçerli, bant yok, GTM yüklü", !(await page.eval<boolean>(BANNER)) && (await page.eval<number>(GTM_TAGS)) === 1);
    check("çerez: Accept'ten sonra GA çerezi yazılır", await waitFor(async () => (await gaCookies(page)).length > 0), (await gaCookies(page)).join(", "));
    await page.click("[data-cookie-settings]", { navigates: false });
    // GTM bu sayfada yüklü olduğu için Reject sayfayı yeniler (consent.ts).
    await page.click('#cookie-banner button[data-consent="reject"]', { navigates: true });
    const left = await gaCookies(page);
    check(
      "çerez: Reject GA çerezlerini siler, GTM yüklenmez",
      left.length === 0 && (await page.eval<number>(GTM_TAGS)) === 0 && !(await page.eval<boolean>(BANNER)),
      left.join(", "),
    );
    const errs = page.errors().filter((l) => !known(l));
    check("çerez: konsol/CSP/ağ hatası yok", errs.length === 0, errs.join(" | "));
  }

  // Site ile blog aynı köken (gethanas.com) ve aynı localStorage anahtarı: seçim ikisinde de geçerli. Yerelde blog ayrı
  // köken (127.0.0.1:8790), bu yüzden yalnızca canlıda.
  if (live) {
    const blogUrl = `${B}${PATHS.find((p) => !p.includes("does-not-exist"))!}`;
    {
      const page = await browser.page({ isolated: true });
      await page.viewport(1280);
      await page.goto(`${B}/about`);
      check("ortak seçim: sitede bant görünür", await page.eval<boolean>(BANNER));
      check("ortak seçim: sitede onaysız Google isteği yok", googleReqs(page).length === 0, googleReqs(page).join(" | "));
      await page.click('#cookie-banner button[data-consent="accept"]', { navigates: false });
      await page.goto(blogUrl);
      check(
        "ortak seçim: sitede Accept → blogda bant yok, GTM yüklü",
        !(await page.eval<boolean>(BANNER)) && (await page.eval<number>(GTM_TAGS)) === 1 && (await waitFor(() => page.eval<boolean>(GTM_LOADED))),
      );
      // GA4 isteği (g/collect): dl = blog sayfasının adresi; tid = ölçüm kimliği (G-…).
      const collect = (): URL[] =>
        googleReqs(page)
          .map((u) => new URL(u))
          .filter((u) => u.pathname.endsWith("/g/collect") && (u.searchParams.get("dl") ?? "").startsWith(blogUrl));
      const sent = await waitFor(async () => collect().length > 0, 15000);
      const tids = [...new Set(collect().map((u) => u.searchParams.get("tid")))].join(", ");
      check("ortak seçim: GA4 isteği blog adresiyle gider (dl)", sent, sent ? `tid ${tids}` : googleReqs(page).slice(-5).join(" | "));
      const errs = page.errors().filter((l) => !known(l));
      check("ortak seçim: konsol/CSP/ağ hatası yok (site → blog)", errs.length === 0, errs.join(" | "));
    }
    {
      const page = await browser.page({ isolated: true });
      await page.viewport(1280);
      await page.goto(blogUrl);
      await page.click('#cookie-banner button[data-consent="reject"]', { navigates: false });
      await page.goto(`${B}/about`);
      const g = googleReqs(page);
      check("ortak seçim: blogda Reject → sitede bant yok, Google'a istek yok", !(await page.eval<boolean>(BANNER)) && g.length === 0, g.join(" | "));
    }
  }
} finally {
  browser.close();
}
const n = failures();
console.log(n ? `\n${n} HATA` : "\nHepsi tamam.");
process.exit(n ? 1 : 0);
