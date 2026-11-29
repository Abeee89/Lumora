import { describe, expect, it } from "vitest";

import { config } from "@/kernel/config";
import { AppError } from "@/kernel/errors";
import { decodeCursor, encodeCursor, renderNoteMarkdown } from "@/modules/notes/public";

/**
 * M11 unit scope: the NOTE-05 renderer (ADR-007, NFR-015) and the NOTE-01 keyset cursor.
 * The service's storage rules need a database and live in tests/integration/notes.test.ts.
 */
describe("note renderer (NOTE-05)", () => {
  const hostile = [
    "<script>alert(1)</script>",
    '<img src="x" onerror="alert(1)">',
    '<svg onload="alert(1)"></svg>',
    '<iframe src="https://example.com"></iframe>',
    '<a href="javascript:alert(1)">click</a>',
    '<a href="vbscript:x">vb</a>',
    '<div style="color:red">styled</div>',
    "<p onclick=\"alert(1)\">raw</p>",
    "[md](javascript:alert(1))",
    "[data](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)",
    "![pic](https://example.com/x.png)",
  ];

  it("strips scripts, handlers, frames, styles and hostile URLs from every payload (NFR-015)", () => {
    for (const payload of hostile) {
      const { html } = renderNoteMarkdown(payload, false);
      expect(html, payload).not.toContain("<script");
      expect(html, payload).not.toContain("<iframe");
      expect(html, payload).not.toContain("<svg");
      expect(html, payload).not.toMatch(/\son[a-z]+=/i);
      expect(html, payload).not.toContain("javascript:");
      expect(html, payload).not.toContain("vbscript:");
      expect(html, payload).not.toContain("data:text/html");
      expect(html, payload).not.toContain("style=");
    }
  });

  it("reports blocked content without losing the safe part of the note", () => {
    const { html, blocked } = renderNoteMarkdown("# Kept\n\n<script>x</script>\n\n**bold**", false);
    expect(blocked).toBe(true);
    expect(html).toContain("<h1>Kept</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("blocked for safety");
  });

  it("leaves a clean note unmarked", () => {
    const { html, blocked } = renderNoteMarkdown("# Title\n\n- one\n- two\n\n> quote\n\n`code`", false);
    expect(blocked).toBe(false);
    expect(html).not.toContain("blocked for safety");
    expect(html).toContain("<ul>");
    expect(html).toContain("<blockquote>");
    expect(html).toContain("<code>code</code>");
  });

  it("allows only http, https and mailto links and marks them noopener", () => {
    const { html, blocked } = renderNoteMarkdown(
      "[ok](https://example.com/a?b=c)\n\n[mail](mailto:a@example.com)\n\n[rel](/notes)\n\n[hash](#top)",
      false,
    );
    expect(html).toContain('href="https://example.com/a?b=c"');
    expect(html).toContain('href="mailto:a@example.com"');
    expect(html).toContain('href="/notes"');
    expect(html).toContain('href="#top"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(blocked).toBe(false);
  });

  it("reports a link whose scheme is refused instead of dropping it silently", () => {
    for (const url of ["ftp://example.com", "file:///etc/passwd", "tel:+1000"]) {
      const { html, blocked } = renderNoteMarkdown(`[x](${url})`, false);
      expect(html, url).not.toContain(url);
      expect(blocked, url).toBe(true);
    }
  });

  it("drops images unless allowImages is on", () => {
    const off = renderNoteMarkdown("![alt](https://example.com/p.png)", false);
    expect(off.html).not.toContain("<img");
    expect(off.blocked).toBe(true);

    const on = renderNoteMarkdown("![alt](https://example.com/p.png)", true);
    expect(on.html).toContain("<img");
    expect(on.html).toContain('src="https://example.com/p.png"');
    expect(on.html).toContain('alt="alt"');
    expect(on.blocked).toBe(false);
  });

  it("strips a source that is not http(s) even when images are on", () => {
    for (const source of ["javascript:alert(1)", "data:image/svg+xml;base64,PHN2Zz4="]) {
      const { html, blocked } = renderNoteMarkdown(`![x](${source})`, true);
      expect(html, source).not.toContain("javascript:");
      expect(html, source).not.toContain("data:");
      expect(html, source).not.toContain("src=");
      expect(blocked, source).toBe(true);
    }
  });

  it("renders the markdown the formatting help lists", () => {
    const { html } = renderNoteMarkdown(
      "## Heading\n\n1. first\n2. second\n\n---\n\n**strong** _em_ [link](https://example.com)",
      false,
    );
    expect(html).toContain("<h2>Heading</h2>");
    expect(html).toContain("<ol>");
    expect(html).toContain("<hr>");
    expect(html).toContain("<strong>strong</strong>");
    expect(html).toContain("<em>em</em>");
    expect(html).toContain('<a href="https://example.com" rel="noopener noreferrer">link</a>');
  });

  it("renders an empty note as empty html and never throws", () => {
    expect(renderNoteMarkdown("", false)).toEqual({ html: "", blocked: false });
  });
});

describe("note cursor (NOTE-01)", () => {
  const updatedAt = "2026-11-29T08:15:42.123456Z";
  const id = "0192f0a0-0000-7000-8000-000000000001";

  function cursorErrorCode(cursor: string): string {
    try {
      decodeCursor(cursor);
      return "decoded";
    } catch (error) {
      return error instanceof AppError ? error.code : "not-an-app-error";
    }
  }

  it("round-trips the microsecond timestamp and the id", () => {
    expect(decodeCursor(encodeCursor(updatedAt, id))).toEqual({ updatedAt, id });
  });

  it("keeps the microseconds a JS Date would truncate", () => {
    const encoded = encodeCursor("2026-11-29T08:15:42.000001Z", id);
    expect(decodeCursor(encoded).updatedAt).toBe("2026-11-29T08:15:42.000001Z");
  });

  it("rejects anything it did not issue", () => {
    const cases = [
      "",
      "not-base64!",
      Buffer.from("note").toString("base64url"),
      Buffer.from("note|2026-11-29T08:15:42.123456Z").toString("base64url"),
      Buffer.from("other|2026-11-29T08:15:42.123456Z|" + id).toString("base64url"),
      Buffer.from("note|2026-11-29T08:15:42Z|" + id).toString("base64url"),
      Buffer.from("note|2026-11-29T08:15:42.123456Z|not-a-uuid").toString("base64url"),
      // A well-formed payload whose encoding was edited after the fact.
      encodeCursor(updatedAt, id).slice(0, -2) + "AA",
    ];
    for (const cursor of cases) {
      expect(() => decodeCursor(cursor), cursor).toThrow(AppError);
      expect(cursorErrorCode(cursor), cursor).toBe("invalid_cursor");
    }
  });

  it("uses the note marker so a cursor from another list is refused", () => {
    const foreign = Buffer.from("todo|2026-11-29T08:15:42.123456Z|" + id).toString("base64url");
    expect(() => decodeCursor(foreign)).toThrow(AppError);
  });
});

describe("note limits are configured once (NFR-062)", () => {
  it("matches the bounds in the data dictionary and API-SCHEMAS 12", () => {
    expect(config.notes.titleMaxLength).toBe(200);
    expect(config.notes.bodyMaxLength).toBe(100_000);
    expect(config.notes.previewLength).toBe(200);
    expect(config.notes.autosaveDelayMs).toBe(5_000);
    expect(config.notes.pageSize).toBeLessThanOrEqual(config.notes.maxPageSize);
  });
});