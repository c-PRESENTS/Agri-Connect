import type { Express } from "express";
import { randomBytes } from "crypto";
import { lookup } from "dns/promises";
import { isIP } from "net";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;

function isPrivateAddress(address: string): boolean {
  const normalized = address.toLowerCase().split("%")[0];
  if (normalized.startsWith("::ffff:")) return isPrivateAddress(normalized.slice(7));

  if (isIP(normalized) === 4) {
    const [a, b] = normalized.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }

  if (isIP(normalized) === 6) {
    return (
      normalized === "::" ||
      normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      /^fe[89ab]/.test(normalized)
    );
  }

  return true;
}

async function assertPublicHttpUrl(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only public HTTP and HTTPS websites can be embedded.");
  }
  if (url.username || url.password) {
    throw new Error("Website URLs containing credentials are not allowed.");
  }

  const hostname = url.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error("Private network websites cannot be embedded.");
  }

  const addresses = isIP(hostname)
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true, verbatim: true });
  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error("Private network websites cannot be embedded.");
  }
}

async function fetchPublicWebsite(initialUrl: URL) {
  let currentUrl = initialUrl;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    await assertPublicHttpUrl(currentUrl);
    const response = await fetch(currentUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-GB,en;q=0.9",
        "Accept-Encoding": "identity",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });

    if (!REDIRECT_STATUSES.has(response.status)) {
      return { upstream: response, targetUrl: currentUrl.toString() };
    }

    const location = response.headers.get("location");
    if (!location) return { upstream: response, targetUrl: currentUrl.toString() };
    if (redirects === MAX_REDIRECTS) throw new Error("The website redirected too many times.");
    currentUrl = new URL(location, currentUrl);
  }

  throw new Error("The website redirected too many times.");
}

export function registerProxyRoutes(app: Express): void {
  // ── Server-side web proxy ──────────────────────────────────────────────────
  // Fetches any URL from the server side (no X-Frame-Options / CSP restrictions
  // from the target host apply here), strips framing-blocker headers, injects
  // a <base> tag so relative resources resolve correctly, and rewrites internal
  // links so further navigation stays inside the proxy tunnel.
  app.get("/api/proxy", async (req, res) => {
    const raw = req.query.url as string;
    if (!raw) return res.status(400).send("Missing ?url= parameter");

    let requestedUrl: URL;
    try {
      requestedUrl = new URL(raw.startsWith("http") ? raw : "https://" + raw);
    } catch {
      return res.status(400).send("Invalid URL");
    }

    try {
      const { upstream, targetUrl } = await fetchPublicWebsite(requestedUrl);

      const contentType = upstream.headers.get("content-type") || "text/html";

      // Forward safe headers, drop the framing blockers
      const SKIP = new Set([
        "x-frame-options",
        "content-security-policy",
        "content-security-policy-report-only",
        "feature-policy",
        "permissions-policy",
        "origin-agent-cluster",
        "cross-origin-opener-policy",
        "cross-origin-embedder-policy",
        "cross-origin-resource-policy",
        "x-content-type-options",
        "strict-transport-security",
        "transfer-encoding",
        "content-length",
        "content-encoding",
        "content-location",
        "connection",
        "etag",
        "last-modified",
        "set-cookie",
      ]);
      upstream.headers.forEach((val, key) => {
        if (!SKIP.has(key.toLowerCase())) res.setHeader(key, val);
      });
      // Ensure the browser never blocks our re-served page
      res.removeHeader("X-Frame-Options");
      res.removeHeader("Content-Security-Policy");

      if (contentType.includes("text/html")) {
        let html = await upstream.text();
        const origin = new URL(targetUrl).origin;
        const scriptNonce = randomBytes(18).toString("base64");

        // Re-serving a third-party application under our origin would allow
        // its scripts to run with localhost credentials and causes unavoidable
        // CORS failures for APIs such as BBC IDCTA. The proxy is a safe reading
        // view: remove upstream executable content and keep only our navigation
        // bridge.
        html = html
          .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
          .replace(/<script\b[^>]*\/?>/gi, "")
          .replace(/\s+on[a-z]+\s*=\s*(["'])[\s\S]*?\1/gi, "");

        // 1. Inject or replace <base> so relative URLs resolve to original host
        if (/<base\s/i.test(html)) {
          html = html.replace(/<base[^>]*>/i, `<base href="${origin}/">`);
        } else {
          html = html.replace(/(<head[^>]*>)/i, `$1<base href="${origin}/">`);
          if (!html.includes("<base")) {
            html = `<base href="${origin}/">` + html;
          }
        }

        // 2. Inject nav-rewriter script so internal links stay in the proxy
        const navScript = `
<script nonce="${scriptNonce}">
(function(){
  var PROXY = '/api/proxy?url=';
  function rewrite(href){
    if(!href) return href;
    // Already a proxy URL — leave it
    if(href.indexOf('/api/proxy') === 0) return href;
    // Fragment-only or JS — leave it
    if(href.startsWith('#') || href.startsWith('javascript:')) return href;
    return PROXY + encodeURIComponent(href);
  }
  // Intercept link clicks
  document.addEventListener('click', function(e){
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if(a && a.href && a.href.startsWith('http')){
      e.preventDefault();
      window.location.href = rewrite(a.href);
    }
  }, true);
  // Intercept form submissions
  document.addEventListener('submit', function(e){
    var f = e.target;
    if(f && f.action && f.action.startsWith('http')){
      e.preventDefault();
      f.action = rewrite(f.action);
      f.submit();
    }
  }, true);
})();
</script>`;
        html = html.replace(/<\/body>/i, navScript + "</body>");
        if (!html.includes("</body>")) html += navScript;

        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader(
          "Content-Security-Policy",
          `default-src 'self' https: data: blob:; script-src 'nonce-${scriptNonce}'; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri https:; form-action 'self' https:`,
        );
        res.send(html);
      } else {
        // Non-HTML assets: stream through as-is
        const buf = await upstream.arrayBuffer();
        res.setHeader("Content-Type", contentType);
        res.send(Buffer.from(buf));
      }
    } catch (err: any) {
      res.status(502).send(
        `<html><body style="font-family:sans-serif;padding:40px;color:#333">
          <h2>Could not reach this site</h2>
          <p>${err.message}</p>
           <p>Return to AgriConnect and edit this site from the Add site menu.</p>
        </body></html>`
      );
    }
  });
}
