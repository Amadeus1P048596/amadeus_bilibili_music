const trustedBilibiliImageRootDomains = ["hdslb.com", "biliimg.com"] as const;

/**
 * Accepts only direct HTTPS image URLs hosted by Bilibili's declared image
 * domains. A null result is the rendering contract for the local placeholder.
 */
export function trustedBilibiliImageUrl(rawUrl: string): string | null {
  const trimmedUrl = rawUrl.trim();
  if (trimmedUrl.length === 0) return null;

  try {
    const parsed = new URL(trimmedUrl.startsWith("//") ? `https:${trimmedUrl}` : trimmedUrl);
    if (
      parsed.protocol !== "https:" ||
      parsed.username.length > 0 ||
      parsed.password.length > 0 ||
      parsed.port.length > 0
    ) {
      return null;
    }

    const hostname = parsed.hostname.toLowerCase();
    const trusted = trustedBilibiliImageRootDomains.some(
      (rootDomain) =>
        hostname === rootDomain || hostname.endsWith(`.${rootDomain}`),
    );
    return trusted ? parsed.href : null;
  } catch {
    return null;
  }
}
