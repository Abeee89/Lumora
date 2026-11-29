"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { apiRequest, type ApiFailure } from "../api-client";
import {
  Button,
  Checkbox,
  FieldError,
  Hint,
  Label,
  Panel,
  SelectInput,
  TextInput,
  Textarea,
  formId,
} from "../control";
import { Dialog } from "../dialog";
import { formatEditedAt } from "../format";
import { failureBody } from "./feedback";
import type { NoteSubjectOption } from "./note-list";

/** NOTE-03 wire shape (API-SCHEMAS section 12). */
export interface NoteWire {
  id: string;
  subjectId: string;
  topicId: string | null;
  title: string;
  body: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** `details.current` is untyped on the wire; anything else is ignored and retried. */
function asNote(value: unknown): NoteWire | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const { id, subjectId, title, body, version, createdAt, updatedAt } = record;
  if (
    typeof id !== "string" ||
    typeof subjectId !== "string" ||
    typeof title !== "string" ||
    typeof body !== "string" ||
    typeof version !== "number" ||
    typeof createdAt !== "string" ||
    typeof updatedAt !== "string"
  ) {
    return null;
  }
  return {
    id,
    subjectId,
    topicId: typeof record["topicId"] === "string" ? record["topicId"] : null,
    title,
    body,
    version,
    createdAt,
    updatedAt,
  };
}

function draftKeyOf(id: string): string {
  return `lumora:note-draft:${id}`;
}

/** AC-FR-103-3: the copy keeps the typed title before "(copy)", within the limit. */
function copyTitle(title: string, max: number): string {
  const suffix = " (copy)";
  const base = title.trim().length === 0 ? "Note" : title.trim();
  return base.length + suffix.length <= max
    ? `${base}${suffix}`
    : `${base.slice(0, max - suffix.length).trimEnd()}${suffix}`;
}

/**
 * A-11 Note editor (FR-100..FR-104, NFR-054): autosave 5 s after typing, Cmd/Ctrl+S to
 * save now, local retention of unsent text, and the three-way conflict dialog. The
 * preview is the server's sanitized HTML (NOTE-05), never client-rendered markdown.
 */
export function NoteEditor({
  note,
  subjects,
  previewHtml,
  titleMaxLength,
  bodyMaxLength,
  autosaveDelayMs,
}: {
  note: NoteWire;
  subjects: readonly NoteSubjectOption[];
  previewHtml: string;
  titleMaxLength: number;
  bodyMaxLength: number;
  autosaveDelayMs: number;
}) {
  const router = useRouter();
  const draftKey = draftKeyOf(note.id);

  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [subjectId, setSubjectId] = useState(note.subjectId);
  const [topicId, setTopicId] = useState(note.topicId ?? "");
  const [version, setVersion] = useState(note.version);
  const [saved, setSaved] = useState({
    title: note.title,
    body: note.body,
    subjectId: note.subjectId,
    topicId: note.topicId ?? "",
  });
  const [updatedAt, setUpdatedAt] = useState(note.updatedAt);
  const [inFlight, setInFlight] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [conflict, setConflict] = useState<NoteWire | null>(null);
  const [conflictFailure, setConflictFailure] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [html, setHtml] = useState(previewHtml);
  const [allowImages, setAllowImages] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailure, setDeleteFailure] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  /** NFR-054: while the browser is offline the edits stay here and the status says so. */
  const [offline, setOffline] = useState(false);

  const dirty =
    title !== saved.title ||
    body !== saved.body ||
    subjectId !== saved.subjectId ||
    topicId !== saved.topicId;
  const titleInvalid = title.trim().length === 0 || title.trim().length > titleMaxLength;
  const status = offline
    ? "Offline. Changes are kept on this device."
    : failure !== null || (titleInvalid && dirty)
      ? "Not saved"
      : inFlight || dirty
        ? "Saving"
        : "Saved";

  const valuesRef = useRef({ title, body, subjectId, topicId, dirty, failure });
  valuesRef.current = { title, body, subjectId, topicId, dirty, failure };
  const inFlightRef = useRef(false);
  const saveRef = useRef<() => Promise<void>>(async () => {});
  const previewSeq = useRef(0);
  /** The restore effect owns the first read; the write effect must not clear it first. */
  const draftFirstPass = useRef(true);

  const topicsOf = (id: string) =>
    subjects.find((subject) => subject.id === id)?.topics ?? [];

  const patch = (expectedVersion: number, fields: Record<string, unknown>) =>
    apiRequest<NoteWire>(`/api/app/notes/${note.id}`, {
      method: "PATCH",
      headers: { "if-match": `"${expectedVersion}"` },
      body: fields,
    });

  const adopt = (
    next: NoteWire,
    sent: { title: string; body: string; subjectId: string; topicId: string },
  ) => {
    const latest = valuesRef.current;
    // A keystroke during the request wins over the response's copy of that field.
    if (latest.title === sent.title) setTitle(next.title);
    if (latest.body === sent.body) setBody(next.body);
    if (latest.subjectId === sent.subjectId) setSubjectId(next.subjectId);
    if (latest.topicId === sent.topicId) setTopicId(next.topicId ?? "");
    setSaved({
      title: next.title,
      body: next.body,
      subjectId: next.subjectId,
      topicId: next.topicId ?? "",
    });
    setVersion(next.version);
    setUpdatedAt(next.updatedAt);
    setFailure(null);
    setConflict(null);
    setConflictFailure(null);
    setRestored(false);
    setAnnouncement("Saved.");
  };

  const save = async () => {
    const values = valuesRef.current;
    if (inFlightRef.current || !values.dirty) return;
    if (values.title.trim().length === 0 || values.title.trim().length > titleMaxLength) return;
    const fields: Record<string, unknown> = {};
    if (values.title !== saved.title) fields["title"] = values.title;
    if (values.body !== saved.body) fields["body"] = values.body;
    if (values.subjectId !== saved.subjectId) fields["subjectId"] = values.subjectId;
    if (values.topicId !== saved.topicId) fields["topicId"] = values.topicId === "" ? null : values.topicId;
    if (Object.keys(fields).length === 0) return;

    inFlightRef.current = true;
    setInFlight(true);
    setFailure(null);
    const sent = {
      title: values.title,
      body: values.body,
      subjectId: values.subjectId,
      topicId: values.topicId,
    };
    const result = await patch(version, fields);
    inFlightRef.current = false;
    setInFlight(false);
    if (result.ok) {
      adopt(result.data, sent);
      return;
    }
    if (result.failure.code === "stale_version") {
      const current = asNote(result.failure.details["current"]);
      if (current !== null) {
        setConflict(current);
        return;
      }
    }
    setFailure(result.failure);
  };
  saveRef.current = save;

  const keepMine = async () => {
    if (conflict === null) return;
    const values = valuesRef.current;
    const sent = {
      title: values.title,
      body: values.body,
      subjectId: values.subjectId,
      topicId: values.topicId,
    };
    setInFlight(true);
    setConflictFailure(null);
    const result = await patch(conflict.version, {
      title: values.title,
      body: values.body,
      subjectId: values.subjectId,
      topicId: values.topicId === "" ? null : values.topicId,
    });
    setInFlight(false);
    if (result.ok) {
      adopt(result.data, sent);
      return;
    }
    if (result.failure.code === "stale_version") {
      const current = asNote(result.failure.details["current"]);
      if (current !== null) {
        setConflict(current);
        setConflictFailure("This note changed again. Compare the versions and choose again.");
        return;
      }
    }
    setConflictFailure(failureBody(result.failure));
  };

  const keepTheirs = () => {
    if (conflict === null) return;
    const values = valuesRef.current;
    const sent = {
      title: values.title,
      body: values.body,
      subjectId: values.subjectId,
      topicId: values.topicId,
    };
    adopt(conflict, sent);
    setAnnouncement("The saved version was kept.");
  };

  /** AC-FR-103-3: my version becomes a new note; the editor takes the saved one. */
  const keepBoth = async () => {
    if (conflict === null) return;
    const values = valuesRef.current;
    setInFlight(true);
    setConflictFailure(null);
    const result = await apiRequest<NoteWire>("/api/app/notes", {
      method: "POST",
      headers: { "idempotency-key": crypto.randomUUID() },
      body: {
        subjectId: values.subjectId,
        topicId: values.topicId === "" ? null : values.topicId,
        title: copyTitle(values.title, titleMaxLength),
        body: values.body,
      },
    });
    setInFlight(false);
    if (!result.ok) {
      setConflictFailure(failureBody(result.failure));
      return;
    }
    const sent = {
      title: values.title,
      body: values.body,
      subjectId: values.subjectId,
      topicId: values.topicId,
    };
    adopt(conflict, sent);
    setAnnouncement("Both versions kept. Your copy is in Notes.");
  };

  const remove = async () => {
    setDeleting(true);
    setDeleteFailure(null);
    const result = await apiRequest<undefined>(`/api/app/notes/${note.id}`, {
      method: "DELETE",
      headers: { "if-match": `"${version}"` },
    });
    setDeleting(false);
    if (!result.ok) {
      setDeleteFailure(failureBody(result.failure));
      return;
    }
    window.localStorage.removeItem(draftKey);
    // A-11: the list announces "Note deleted" through its polite live region.
    router.push("/notes?deleted=1");
  };

  /**
   * NOTE-05 renders the stored note, so the preview follows a save rather than a keystroke:
   * typing alone cannot be previewed without a second sanitizer in the browser (ADR-007).
   * Autosave lands within `autosaveDelayMs`, then this refresh shows the saved text.
   */
  useEffect(() => {
    const seq = ++previewSeq.current;
    const handle = window.setTimeout(() => {
      void apiRequest<{ html: string }>(
        `/api/app/notes/${note.id}/render?allowImages=${allowImages ? "true" : "false"}`,
        { method: "GET" },
      ).then((result) => {
        if (result.ok && seq === previewSeq.current) setHtml(result.data.html);
      });
    }, 300);
    return () => window.clearTimeout(handle);
  }, [allowImages, note.id, saved.body]);

  useEffect(() => {
    if (!dirty) return;
    const handle = window.setTimeout(() => void saveRef.current(), autosaveDelayMs);
    return () => window.clearTimeout(handle);
  }, [dirty, title, body, subjectId, topicId, autosaveDelayMs]);

  useEffect(() => {
    // The restore effect below runs after this one, so the first pass must not delete the
    // draft it is about to read (NFR-054).
    if (draftFirstPass.current) {
      draftFirstPass.current = false;
      return;
    }
    if (!dirty) {
      window.localStorage.removeItem(draftKey);
      return;
    }
    const handle = window.setTimeout(() => {
      window.localStorage.setItem(draftKey, JSON.stringify({ title, body, subjectId, topicId }));
    }, 500);
    return () => window.clearTimeout(handle);
  }, [dirty, title, body, subjectId, topicId, draftKey]);

  useEffect(() => {
    const raw = window.localStorage.getItem(draftKey);
    if (raw === null) return;
    let draft: { title: string; body: string; subjectId: string; topicId: string } | null;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      draft = {
        title: typeof parsed["title"] === "string" ? parsed["title"] : note.title,
        body: typeof parsed["body"] === "string" ? parsed["body"] : note.body,
        subjectId: typeof parsed["subjectId"] === "string" ? parsed["subjectId"] : note.subjectId,
        topicId: typeof parsed["topicId"] === "string" ? parsed["topicId"] : note.topicId ?? "",
      };
    } catch {
      draft = null;
    }
    if (
      draft !== null &&
      (draft.title !== note.title ||
        draft.body !== note.body ||
        draft.subjectId !== note.subjectId ||
        draft.topicId !== (note.topicId ?? ""))
    ) {
      setTitle(draft.title);
      setBody(draft.body);
      setSubjectId(draft.subjectId);
      setTopicId(draft.topicId);
      setRestored(true);
    } else {
      window.localStorage.removeItem(draftKey);
    }
    // The draft is read once for this note; `note` is the server's saved copy.
  }, [draftKey]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!valuesRef.current.dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  /** FR-102: a save that failed while offline is retried as soon as the browser is back. */
  useEffect(() => {
    const handler = () => {
      if (valuesRef.current.failure !== null) void saveRef.current();
    };
    window.addEventListener("online", handler);
    return () => window.removeEventListener("online", handler);
  }, []);

  /** NFR-054: the status names the offline state instead of pretending a save happened. */
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  /** A6: leaving with unsaved text asks first, with "Leave" and "Stay". */
  const guardLeaving = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!valuesRef.current.dirty) return;
    event.preventDefault();
    setLeaveOpen(true);
  };

  return (
    <div className="space-y-4">
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <nav aria-label="Breadcrumb" className="text-sm">
        <span className="hidden sm:inline">
          <a
            href="/notes"
            onClick={guardLeaving}
            className="text-primary underline underline-offset-2 hover:text-primary-hover"
          >
            Notes
          </a>
          <span aria-hidden="true" className="mx-2 text-muted">
            &gt;
          </span>
          <span className="text-ink-2">{title.trim() === "" ? "Untitled note" : title}</span>
        </span>
        <a
          href="/notes"
          onClick={guardLeaving}
          className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:hidden"
        >
          Back to Notes
        </a>
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-[16rem] flex-1">
          <Label htmlFor={formId("note-detail-title")}>Title</Label>
          <Hint id={formId("note-detail-title-hint")}>Up to {titleMaxLength} characters.</Hint>
          <TextInput
            id={formId("note-detail-title")}
            type="text"
            value={title}
            onChange={setTitle}
            invalid={titleInvalid && dirty}
            describedBy={formId("note-detail-title-hint")}
          />
          {titleInvalid && dirty && (
            <FieldError id={formId("note-detail-title-error")}>
              Use a title of 1 to {titleMaxLength} characters; the note cannot save without one.
            </FieldError>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-ink-2">
            <span role="status">{status}</span>
            {" · "}
            <span>{formatEditedAt(updatedAt)}</span>
          </p>
          {failure !== null && (
            <Button variant="secondary" onClick={() => void saveRef.current()} disabled={titleInvalid}>
              Retry
            </Button>
          )}
          <details className="relative">
            <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-line-strong bg-surface px-4 text-[15px] font-semibold text-ink hover:text-primary">
              More
            </summary>
            <ul className="absolute right-0 z-10 mt-1 w-48 rounded-card border border-line bg-surface p-1">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteFailure(null);
                    setDeleteOpen(true);
                  }}
                  className="w-full rounded-md px-3 py-2 text-left text-[15px] text-ink hover:bg-sunken"
                >
                  Delete note
                </button>
              </li>
            </ul>
          </details>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor={formId("note-detail-subject")}>Subject</Label>
          <SelectInput
            id={formId("note-detail-subject")}
            value={subjectId}
            onChange={(value) => {
              setSubjectId(value);
              setTopicId("");
            }}
            options={subjects.map((subject) => ({ value: subject.id, label: subject.name }))}
          />
        </div>
        <div>
          <Label htmlFor={formId("note-detail-topic")} optional>
            Topic
          </Label>
          <SelectInput
            id={formId("note-detail-topic")}
            value={topicId}
            onChange={setTopicId}
            placeholder="No topic"
            options={topicsOf(subjectId).map((topic) => ({ value: topic.id, label: topic.name }))}
          />
        </div>
      </div>

      {failure !== null && (
        <Panel tone="error" className="space-y-2">
          <p role="alert" className="text-sm font-semibold text-ink">
            {failureBody(failure)}
          </p>
          <p className="text-xs text-muted">
            Your text is kept in this browser until it saves. Request ID{" "}
            {failure.requestId ?? "unknown"}.
          </p>
        </Panel>
      )}

      {restored && (
        <p className="text-sm text-ink-2" role="status">
          Unsaved text from this browser was restored. It saves automatically.
        </p>
      )}

      <div className="flex gap-2 lg:hidden">
        <Button
          variant={tab === "edit" ? "primary" : "secondary"}
          pressed={tab === "edit"}
          onClick={() => setTab("edit")}
        >
          Edit
        </Button>
        <Button
          variant={tab === "preview" ? "primary" : "secondary"}
          pressed={tab === "preview"}
          onClick={() => setTab("preview")}
        >
          Preview
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={`${tab === "edit" ? "" : "hidden lg:block"} space-y-2`} aria-label="Editor">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={formId("note-detail-body")}>Note body</Label>
            <details className="relative">
              <summary className="cursor-pointer text-sm text-primary">Formatting help</summary>
              <div className="absolute right-0 z-10 mt-1 w-72 rounded-card border border-line bg-surface p-3 text-sm text-ink-2">
                <ul className="space-y-1">
                  <li>
                    <code># Heading</code>
                  </li>
                  <li>
                    <code>**bold**</code>, <code>*italic*</code>
                  </li>
                  <li>
                    <code>- list item</code>
                  </li>
                  <li>
                    <code>[text](https://example.com)</code>
                  </li>
                  <li>
                    <code>`code`</code> and <code>```</code> blocks
                  </li>
                </ul>
                <p className="mt-2">
                  HTML is not rendered. Links must use http, https or mailto.
                </p>
              </div>
            </details>
          </div>
          <Hint id={formId("note-detail-body-hint")}>
            Markdown. Saves {Math.round(autosaveDelayMs / 1000)} seconds after you stop typing;
            Cmd/Ctrl+S saves now.
          </Hint>
          <Textarea
            id={formId("note-detail-body")}
            value={body}
            onChange={setBody}
            rows={18}
            describedBy={formId("note-detail-body-hint")}
            className="min-h-[22rem] leading-[26px]"
            placeholder="# What I learned"
          />
          <p className="text-xs text-muted">
            {body.length.toLocaleString("en-US")} of {bodyMaxLength.toLocaleString("en-US")} characters
          </p>
        </section>

        <section
          className={`${tab === "preview" ? "" : "hidden lg:block"} space-y-3`}
          aria-label="Preview"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Preview</h2>
            <Checkbox
              id={formId("note-detail-images")}
              checked={allowImages}
              onChange={setAllowImages}
            >
              Load external images
            </Checkbox>
          </div>
          <div
            className="min-h-[22rem] space-y-3 rounded-lg border border-line bg-surface p-4 text-[15px] leading-6 text-ink [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-sunken [&_code]:px-1 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ol>li]:list-decimal [&_pre]:overflow-auto [&_pre]:rounded [&_pre]:bg-sunken [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0"
            // Server-rendered and sanitized by NOTE-05 (ADR-007, NFR-015).
            dangerouslySetInnerHTML={{ __html: html }}
          />
          <p className="text-xs text-muted">
            Rendered on the server and sanitized. Some content may be blocked.
          </p>
        </section>
      </div>

      <Dialog
        open={deleteOpen}
        title={`Delete note "${title.trim() === "" ? "Untitled note" : title}"?`}
        onClose={() => setDeleteOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-2">
            The note is removed for good and disappears from every subject and topic view.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button pending={deleting} onClick={() => void remove()}>
              Delete note
            </Button>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
          </div>
          {deleteFailure !== null && (
            <p role="alert" className="text-sm font-semibold text-error">
              {deleteFailure}
            </p>
          )}
        </div>
      </Dialog>

      <Dialog open={leaveOpen} title="Leave this page?" onClose={() => setLeaveOpen(false)}>
        <div className="space-y-4">
          <p className="text-sm text-ink-2">You have changes that are not saved.</p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => router.push("/notes")}>Leave</Button>
            <Button variant="secondary" onClick={() => setLeaveOpen(false)}>
              Stay
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={conflict !== null}
        wide
        title="This note changed elsewhere"
        onClose={() => setConflict(null)}
      >
        {conflict !== null && (
          <div className="space-y-4">
            <p className="text-sm text-ink-2">
              Another tab or device saved this note. Both versions are below; nothing has been
              overwritten yet.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-ink">Your version</h3>
                <p className="text-sm font-semibold text-ink">{title}</p>
                <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded border border-line bg-sunken p-2 text-xs text-ink">
                  {body}
                </pre>
              </section>
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-ink">Saved elsewhere</h3>
                <p className="text-sm font-semibold text-ink">{conflict.title}</p>
                <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded border border-line bg-sunken p-2 text-xs text-ink">
                  {conflict.body}
                </pre>
              </section>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button pending={inFlight} onClick={() => void keepMine()}>
                Keep mine
              </Button>
              <Button variant="secondary" onClick={keepTheirs}>
                Keep theirs
              </Button>
              <Button variant="secondary" pending={inFlight} onClick={() => void keepBoth()}>
                Keep both as two notes
              </Button>
              <Button variant="secondary" onClick={() => setConflict(null)}>
                Dismiss
              </Button>
            </div>
            {conflictFailure !== null && (
              <p role="alert" className="text-sm font-semibold text-error">
                {conflictFailure}
              </p>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}