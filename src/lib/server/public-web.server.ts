import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

export function publicAddress(address: string) {
  if (isIP(address) === 4) {
    const [a = 0, b = 0, c = 0] = address.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (isIP(address) === 6) {
    const parts = address.toLowerCase().split(":");
    const first = parseInt(parts[0] ?? "0", 16),
      second = parseInt(parts[1] || "0", 16);
    return (
      first >= 0x2000 &&
      first < 0x4000 &&
      first !== 0x2002 &&
      first !== 0x3fff &&
      !(first === 0x2001 && (second < 0x200 || second === 0xdb8))
    );
  }
  return false;
}

export function publicURL(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    url.href.length > 4096
  )
    throw new Error("Only public HTTPS websites on port 443 are allowed.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    /\.(localhost|local|internal|test|invalid)$/.test(host) ||
    (isIP(host) && !publicAddress(host))
  )
    throw new Error("Private network targets are not allowed.");
  return url;
}

type Page = { status: number; location?: string | undefined; html: string };
// DNS lookup has no AbortSignal option. Stop awaiting it when the request expires;
// attach both handlers so a late resolver failure cannot become unhandled.
function awaitResolution<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    pending.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
    if (signal.aborted) abort();
  });
}

function download(url: URL, address: string, signal: AbortSignal): Promise<Page> {
  return new Promise((resolve, reject) => {
    // Connect to the checked IP, while retaining the original host for TLS identity.
    // No second DNS resolution, cookies, authorization headers or automatic redirects.
    const request = httpsRequest(
      {
        hostname: address,
        servername: url.hostname,
        port: 443,
        method: "GET",
        path: url.pathname + url.search,
        agent: false,
        signal,
        headers: {
          Host: url.host,
          "User-Agent": "KernelAxiom/1.0",
          Accept: "text/html,text/plain",
          "Accept-Encoding": "identity",
        },
      },
      (response) => {
        const status = response.statusCode ?? 502;
        if ([301, 302, 303, 307, 308].includes(status)) {
          response.resume();
          resolve({ status, location: response.headers.location, html: "" });
          return;
        }
        if (
          !/^text\/(html|plain)(;|$)/i.test(response.headers["content-type"] ?? "") ||
          (response.headers["content-encoding"] &&
            response.headers["content-encoding"] !== "identity")
        ) {
          response.destroy();
          reject(new Error("The website did not return readable HTML or text."));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 1048576) response.destroy(new Error("Website exceeds the reading limit."));
          else chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("end", () => resolve({ status, html: Buffer.concat(chunks).toString("utf8") }));
      },
    );
    request.on("error", reject);
    request.end();
  });
}

export async function readPublicPage(
  value: string,
  signal: AbortSignal,
  resolveHost: (host: string) => Promise<{ address: string; family: number }[]> = (host) =>
    lookup(host, { all: true }),
  transport = download,
) {
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
  let url = publicURL(value);
  for (let redirects = 0; redirects <= 3; redirects++) {
    bounded.throwIfAborted();
    const addresses = await awaitResolution(
      resolveHost(url.hostname.replace(/^\[|\]$/g, "")),
      bounded,
    );
    bounded.throwIfAborted();
    if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
      throw new Error("Website resolves to a private or reserved address.");
    const page = await transport(url, addresses[0]!.address, bounded);
    if (page.location) {
      url = publicURL(new URL(page.location, url).href);
      continue;
    }
    if (page.status < 200 || page.status >= 300)
      throw new Error(`Website returned ${page.status}.`);
    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(page.html)?.[1]?.trim() ?? "";
    const text = page.html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 12000);
    return { status: page.status, url: url.href, title, text };
  }
  throw new Error("Website redirected too many times.");
}
