"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { apiRequest, type ApiFailure } from "../api-client";
import {
  Button,
  ErrorPanel,
  FieldError,
  FormFields,
  Hint,
  Label,
  Panel,
  SelectInput,
  TextInput,
  TextLink,
  formId,
} from "../control";
import { Dialog } from "../dialog";
import { formatEditedAt } from "../format";
import { errorsFromFailure, failureBody, type FieldErrors } from "./feedback";

export interface NoteSubjectOption {
  id: string;
  name: string;
  topics: readonly { id: string; name: string }[];
}

/** NOTE-01 wire row (API-SCHEMAS section 12). */
export interface NoteListRow {
  id: string;
  subjectId: string;
  topicId: string | null;
  title: string;
  bodyPreview: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

interface NoteListWire {
  data: NoteListRow[];
  page: { nextCursor: string | null; hasMore: boolean };
}

/**
 * A-10 Notes (FR-100, FR-225): filter by subject and topic, list grouped by subject,
 * newest edit first, and the New note dialog that opens the editor.
 */
export function NoteList({
  subjects,
  initial,
  nextCursor: firstCursor,
  hasMore: firstHasMore,
  titleMaxLength,
}: {
  subjects: readonly NoteSubjectOption[];
  initial: readonly NoteListRow[];
  nextCursor: string | null;
  hasMore: boolean;
  titleMaxLength: number;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<readonly NoteListRow[]>(initial);
  const [cursor, setCursor] = useState<string | null>(firstCursor);
  const [hasMore, setHasMore] = useState(firstHasMore);
  const [subjectId, setSubjectId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [announcement, setAnnouncement] = useState("");

  // A-11: the editor returns here with `?deleted=1` so the polite region says so once.
  const searchParams = useSearchParams();
  const announcedDeleted = useRef(false);
  useEffect(() => {
    if (announcedDeleted.current || searchParams.get("deleted") !== "1") return;
    announcedDeleted.current = true;
    setAnnouncement("Note deleted");
  }, [searchParams]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [newSubjectId, setNewSubjectId] = useState(subjects[0]?.id ?? "");
  const [newTopicId, setNewTopicId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [createFailure, setCreateFailure] = useState<ApiFailure | null>(null);

  const topicsOf = (id: string) => subjects.find((subject) => subject.id === id)?.topics ?? [];
  const subjectName = (id: string) => subjects.find((subject) => subject.id === id)?.name ?? "Subject";
  const topicName = (id: string | null) =>
    id === null ? null : subjects.flatMap((subject) => subject.topics).find((topic) => topic.id === id)?.name ?? null;

  const load = async (filter: { subjectId: string; topicId: string }) => {
    setLoading(true);
    setFailure(null);
    const params = new URLSearchParams();
    if (filter.subjectId !== "") params.set("subjectId", filter.subjectId);
    if (filter.topicId !== "") params.set("topicId", filter.topicId);
    const query = params.toString();
    const result = await apiRequest<NoteListWire>(
      `/api/app/notes${query === "" ? "" : `?${query}`}`,
      { method: "GET" },
    );
    setLoading(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setRows(result.data.data);
    setCursor(result.data.page.nextCursor);
    setHasMore(result.data.page.hasMore);
  };

  const loadMore = async () => {
    if (cursor === null) return;
    setLoading(true);
    setFailure(null);
    const params = new URLSearchParams({ cursor });
    if (subjectId !== "") params.set("subjectId", subjectId);
    if (topicId !== "") params.set("topicId", topicId);
    const result = await apiRequest<NoteListWire>(`/api/app/notes?${params.toString()}`, {
      method: "GET",
    });
    setLoading(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setRows((current) => [...current, ...result.data.data]);
    setCursor(result.data.page.nextCursor);
    setHasMore(result.data.page.hasMore);
  };

  const openDialog = () => {
    setNewSubjectId(subjects[0]?.id ?? "");
    setNewTopicId("");
    setNewTitle("");
    setFieldErrors({});
    setCreateFailure(null);
    setDialogOpen(true);
  };

  const create = async () => {
    setCreating(true);
    setFieldErrors({});
    setCreateFailure(null);
    const result = await apiRequest<{ id: string }>("/api/app/notes", {
      method: "POST",
      headers: { "idempotency-key": crypto.randomUUID() },
      body: {
        subjectId: newSubjectId,
        topicId: newTopicId === "" ? null : newTopicId,
        title: newTitle,
        body: "",
      },
    });
    setCreating(false);
    if (!result.ok) {
      setCreateFailure(result.failure);
      setFieldErrors(
        errorsFromFailure(result.failure, {
          ruleText: {
            length: `Use a title of 1 to ${titleMaxLength} characters.`,
          },
          codeField: { subject_archived: "subject", not_found: "subject" },
          fallbackField: "form",
        }),
      );
      return;
    }
    setDialogOpen(false);
    setAnnouncement("Note created.");
    router.push(`/notes/${result.data.id}`);
  };

  const groups = new Map<string, NoteListRow[]>();
  for (const row of rows) {
    const group = groups.get(row.subjectId);
    if (group === undefined) groups.set(row.subjectId, [row]);
    else group.push(row);
  }

  return (
    <div className="space-y-6">
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[12rem] flex-1">
          <Label htmlFor={formId("notes-filter-subject")}>Subject</Label>
          <SelectInput
            id={formId("notes-filter-subject")}
            value={subjectId}
            onChange={(value) => {
              setSubjectId(value);
              setTopicId("");
              void load({ subjectId: value, topicId: "" });
            }}
            placeholder="All subjects"
            options={subjects.map((subject) => ({ value: subject.id, label: subject.name }))}
          />
        </div>
        <div className="min-w-[12rem] flex-1">
          <Label htmlFor={formId("notes-filter-topic")}>Topic</Label>
          <SelectInput
            id={formId("notes-filter-topic")}
            value={topicId}
            onChange={(value) => {
              setTopicId(value);
              void load({ subjectId, topicId: value });
            }}
            placeholder="All topics"
            disabled={subjectId === ""}
            options={topicsOf(subjectId).map((topic) => ({ value: topic.id, label: topic.name }))}
          />
        </div>
        <Button onClick={openDialog} disabled={subjects.length === 0}>
          New note
        </Button>
      </div>

      {subjects.length === 0 && (
        <p className="text-sm text-ink-2">
          A note belongs to a subject, so create one first.{" "}
          <TextLink href="/subjects">Open Subjects</TextLink>
        </p>
      )}

      {failure !== null && (
        <ErrorPanel
          title="The notes did not load"
          body={failureBody(failure)}
          requestId={failure.requestId}
          action={
            <Button variant="secondary" onClick={() => void load({ subjectId, topicId })}>
              Retry
            </Button>
          }
        />
      )}

      {loading && rows.length === 0 && <p className="text-sm text-ink-2">Loading notes...</p>}

      {!loading && failure === null && rows.length === 0 && (
        <Panel className="space-y-3">
          <h2 className="text-base font-semibold text-ink">No notes yet</h2>
          <p className="text-sm text-ink-2">
            {subjectId === "" && topicId === ""
              ? "Write down what you learned; every note is attached to a subject."
              : "Nothing matches this filter. Clear it or write a new note."}
          </p>
          {subjects.length > 0 && <Button onClick={openDialog}>New note</Button>}
        </Panel>
      )}

      {[...groups.entries()].map(([groupSubjectId, groupRows]) => (
        <section key={groupSubjectId} className="space-y-3">
          <h2 className="text-lg font-semibold text-ink">{subjectName(groupSubjectId)}</h2>
          <ul className="space-y-2">
            {groupRows.map((row) => (
              <li
                key={row.id}
                className="rounded-lg border border-line bg-surface p-3"
              >
                <a
                  href={`/notes/${row.id}`}
                  className="text-[15px] font-semibold text-primary hover:underline"
                >
                  {row.title}
                </a>
                {row.bodyPreview.trim() === "" ? (
                  <p className="mt-1 text-sm text-muted">No text yet</p>
                ) : (
                  <p className="mt-1 line-clamp-2 text-sm text-ink-2">{row.bodyPreview}</p>
                )}
                <p className="mt-1 text-sm text-ink-2">
                  {[subjectName(row.subjectId), topicName(row.topicId)]
                    .filter((part): part is string => part !== null)
                    .join(" · ")}
                  {" · "}
                  <time dateTime={row.updatedAt}>{formatEditedAt(row.updatedAt)}</time>
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {hasMore && (
        <Button variant="secondary" onClick={() => void loadMore()} pending={loading}>
          Load more
        </Button>
      )}

      <Dialog open={dialogOpen} title="New note" onClose={() => setDialogOpen(false)}>
        <FormFields>
          <div>
            <Label htmlFor={formId("note-subject")}>Subject</Label>
            <SelectInput
              id={formId("note-subject")}
              value={newSubjectId}
              onChange={(value) => {
                setNewSubjectId(value);
                setNewTopicId("");
              }}
              options={subjects.map((subject) => ({ value: subject.id, label: subject.name }))}
            />
            {fieldErrors["subject"] !== undefined && (
              <FieldError id={formId("note-subject-error")}>{fieldErrors["subject"]}</FieldError>
            )}
          </div>
          <div>
            <Label htmlFor={formId("note-topic")} optional>
              Topic
            </Label>
            <SelectInput
              id={formId("note-topic")}
              value={newTopicId}
              onChange={setNewTopicId}
              placeholder="No topic"
              options={topicsOf(newSubjectId).map((topic) => ({ value: topic.id, label: topic.name }))}
            />
          </div>
          <div>
            <Label htmlFor={formId("note-title")}>Title</Label>
            <Hint id={formId("note-title-hint")}>Up to {titleMaxLength} characters.</Hint>
            <TextInput
              id={formId("note-title")}
              type="text"
              value={newTitle}
              onChange={setNewTitle}
              invalid={fieldErrors["title"] !== undefined}
              describedBy={formId("note-title-hint")}
            />
            {fieldErrors["title"] !== undefined && (
              <FieldError id={formId("note-title-error")}>{fieldErrors["title"]}</FieldError>
            )}
          </div>
          {createFailure !== null && fieldErrors["form"] !== undefined && (
            <p role="alert" className="text-sm font-semibold text-error">
              {fieldErrors["form"]}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void create()} pending={creating} disabled={newSubjectId === ""}>
              Create and open
            </Button>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
          </div>
          {createFailure !== null && (
            <p className="text-xs text-muted">Request ID {createFailure.requestId ?? "unknown"}</p>
          )}
        </FormFields>
      </Dialog>
    </div>
  );
}