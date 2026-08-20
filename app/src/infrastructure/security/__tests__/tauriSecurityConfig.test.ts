import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

interface TauriConfiguration {
  readonly app?: {
    readonly security?: {
      readonly csp?: string | null;
      readonly devCsp?: string | null;
    };
  };
  readonly bundle?: {
    readonly macOS?: {
      readonly minimumSystemVersion?: string | null;
    };
  };
}

interface CapabilityConfiguration {
  readonly permissions?: readonly unknown[];
}

const readJson = <T>(relativePath: string): T =>
  JSON.parse(
    readFileSync(resolve(process.cwd(), relativePath), "utf8"),
  ) as T;

describe("Tauri webview security configuration", () => {
  it("uses Amadeus metadata instead of scaffold branding", () => {
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");

    expect(html).toContain('<html lang="zh-CN">');
    expect(html).toContain('<title>Amadeus</title>');
    expect(html).toContain('href="/src/assets/amadeus-icon.png"');
    expect(html).not.toContain("vite.svg");
    expect(html).not.toContain("Tauri + React");
  });

  it("enables an explicit production CSP without remote scripts", () => {
    const config = readJson<TauriConfiguration>("src-tauri/tauri.conf.json");
    const csp = config.app?.security?.csp;

    expect(csp).toEqual(expect.any(String));
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("connect-src ipc: http://ipc.localhost");
    expect(csp).toContain("media-src 'self' http://127.0.0.1:*");
    expect(csp).not.toMatch(/media-src[^;]*https:/);
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toMatch(/script-src[^;]*https?:/);
  });

  it("keeps development-only origins out of the production CSP", () => {
    const config = readJson<TauriConfiguration>("src-tauri/tauri.conf.json");

    expect(config.app?.security?.csp).not.toContain("localhost:1420");
    expect(config.app?.security?.devCsp).toContain("localhost:1420");
  });

  it("allows the opener only for the two Bilibili browser routes", () => {
    const capability = readJson<CapabilityConfiguration>(
      "src-tauri/capabilities/default.json",
    );
    const openerPermission = capability.permissions?.find(
      (permission): permission is {
        readonly identifier: string;
        readonly allow: readonly { readonly url: string }[];
      } =>
        typeof permission === "object" &&
        permission !== null &&
        "identifier" in permission &&
        permission.identifier === "opener:allow-open-url" &&
        "allow" in permission &&
        Array.isArray(permission.allow),
    );

    expect(openerPermission?.allow).toEqual([
      { url: "https://www.bilibili.com/video/*" },
      { url: "https://space.bilibili.com/*" },
    ]);
    expect(capability.permissions).not.toContain("opener:default");
  });

  it("does not advertise support below the compiled macOS deployment target", () => {
    const config = readJson<TauriConfiguration>("src-tauri/tauri.conf.json");

    expect(config.bundle?.macOS?.minimumSystemVersion).toBe("11.0");
  });
});
