/**
 * FR-101, ADR-007, NFR-015: markdown rendered on the server through an allow-list
 * pipeline. The stored source is never trusted and never changed; sanitization happens
 * here, at display time, in every surface that shows a note (NOTE-05).
 *
 * Raw HTML nodes are dropped by `remark-rehype` (they never become elements), unsafe URL
 * schemes are removed by `rehype-sanitize`, and everything outside the allow-list is
 * stripped. The caller gets a flag so the page can say that some content was blocked
 * (FR-101 errors and edge cases).
 */
import type { Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

export interface RenderResult {
  html: string;
  /** True when raw HTML, an unsafe link scheme or a stripped image was found. */
  blocked: boolean;
}

const BASE_TAGS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "br",
  "hr",
  "strong",
  "em",
  "code",
  "pre",
  "blockquote",
  "ul",
  "ol",
  "li",
  "a",
];

/** ADR-007 decision 3: headings, emphasis, lists, code, links; images only on request. */
function schemaFor(allowImages: boolean) {
  return {
    ...defaultSchema,
    tagNames: allowImages ? [...BASE_TAGS, "img"] : BASE_TAGS,
    attributes: {
      a: ["href", "title"],
      code: [["className", /^language-[a-z0-9-]+$/]],
      pre: [],
      ...(allowImages ? { img: ["src", "alt", "title", "width", "height"] } : {}),
    },
    protocols: {
      href: ["http", "https", "mailto"],
      ...(allowImages ? { src: ["http", "https"] } : {}),
    },
  } as typeof defaultSchema;
}

const parser = unified().use(remarkParse);

function makeRenderer(allowImages: boolean) {
  return unified()
    .use(remarkRehype)
    .use(rehypeSanitize, schemaFor(allowImages))
    .use(() => (tree: HastRoot) => {
      walkHast(tree, (node) => {
        if (node.tagName === "a") {
          node.properties = { ...node.properties, rel: "noopener noreferrer" };
        }
      });
    })
    .use(rehypeStringify);
}

type WalkNode = {
  type: string;
  value?: string;
  url?: string;
  children?: WalkNode[];
  tagName?: string;
  properties?: Record<string, unknown>;
};

function walkMdast(node: WalkNode, visit: (node: WalkNode) => void): void {
  visit(node);
  for (const child of node.children ?? []) walkMdast(child, visit);
}

function walkHast(node: WalkNode, visit: (node: WalkNode) => void): void {
  if (node.type === "element") visit(node);
  for (const child of node.children ?? []) walkHast(child, visit);
}

/** ADR-007: links may use http, https or mailto; images only http or https. */
function schemeAllowed(scheme: string, image: boolean): boolean {
  return scheme === "http" || scheme === "https" || (!image && scheme === "mailto");
}

/** The scheme of an absolute URL, or null for a relative one (`/a`, `#b`, `./c`). */
function schemeOf(url: string): string | null {
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(url.trim());
  return match?.[1]?.toLowerCase() ?? null;
}

/**
 * Anything the pipeline would silently drop: a raw HTML node, an image when images are
 * off, or a link/image whose scheme the allow-list refuses. Code spans and fenced code
 * are not scanned, so a note that teaches HTML does not report a block.
 */
function detectBlocked(tree: MdastRoot, allowImages: boolean): boolean {
  let blocked = false;
  walkMdast(tree as unknown as WalkNode, (node) => {
    if (node.type === "html") blocked = true;
    if (node.type === "image" && !allowImages) blocked = true;
    if ((node.type === "link" || node.type === "image") && typeof node.url === "string") {
      const scheme = schemeOf(node.url);
      if (scheme !== null && !schemeAllowed(scheme, node.type === "image")) blocked = true;
    }
  });
  return blocked;
}

/** FR-101: markdown to sanitized HTML; the caller prints a notice when `blocked`. */
export function renderNoteMarkdown(markdown: string, allowImages = false): RenderResult {
  const tree = parser.parse(markdown);
  const blocked = detectBlocked(tree, allowImages);
  const processor = makeRenderer(allowImages);
  const rendered = processor.runSync(tree);
  const html = processor.stringify(rendered);
  return {
    html: blocked
      ? `${html}<p class="note-blocked" role="note">Some content was blocked for safety.</p>`
      : html,
    blocked,
  };
}