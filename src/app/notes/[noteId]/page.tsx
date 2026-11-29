import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { config } from "@/kernel/config";
import { isUuid } from "@/kernel/crypto";
import * as notes from "@/modules/notes/public";
import { listSubjects } from "@/modules/subjects/public";
import { listTopics } from "@/modules/topics/public";
import { container } from "@/server/container";
import { currentSession } from "@/server/session";
import { Panel, TextLink } from "@/ui/control";
import { NoteEditor } from "@/ui/forms/note-editor";
import type { NoteSubjectOption } from "@/ui/forms/note-list";

type RouteContext = { params: Promise<{ noteId: string }> };

async function findNote(noteId: string): Promise<notes.Note | null> {
  const session = await currentSession();
  if (session === null || !isUuid(noteId)) return null;
  try {
    return await notes.getNote(container().database, session.userId, noteId);
  } catch {
    // Foreign, deleted and archived-subject notes all answer not_found (NOTE-03).
    return null;
  }
}

export async function generateMetadata({ params }: RouteContext): Promise<Metadata> {
  const note = await findNote((await params).noteId);
  return { title: note === null ? "Note · Lumora" : `${note.title} · Lumora` };
}

/** A-11 Note editor (FR-100..FR-104): raw markdown on the left, sanitized preview right. */
export default async function NotePage({ params }: RouteContext) {
  const session = await currentSession();
  if (session === null) redirect("/login?notice=expired");

  const note = await findNote((await params).noteId);
  if (note === null) {
    return (
      <div className="mx-auto max-w-[960px] space-y-6 px-4 py-6 sm:px-6">
        <nav aria-label="Breadcrumb" className="text-sm">
          <TextLink href="/notes" className="inline-flex min-h-11 items-center">
            Back to Notes
          </TextLink>
        </nav>
        <h1 tabIndex={-1} className="text-[28px] font-bold leading-9 text-ink outline-none">
          Note
        </h1>
        <Panel className="space-y-3">
          <h2 className="text-base font-semibold text-ink">We could not find that page</h2>
          <p className="text-sm text-ink-2">
            The note may have been deleted, its subject may be archived, or the link may belong
            to another account.
          </p>
          <div className="flex flex-wrap gap-3 text-sm">
            <TextLink href="/notes">Open Notes</TextLink>
            <TextLink href="/">Go to Dashboard</TextLink>
          </div>
        </Panel>
      </div>
    );
  }

  const database = container().database;
  const subjectRows = await listSubjects(database, session.userId, false);
  const subjects: NoteSubjectOption[] = [];
  for (const subject of subjectRows) {
    const topics = await listTopics(database, session.userId, subject.id, false);
    subjects.push({
      id: subject.id,
      name: subject.name,
      topics: topics.map((topic) => ({ id: topic.id, name: topic.name })),
    });
  }
  const preview = notes.renderNoteMarkdown(note.body, false);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 sm:px-6">
      <NoteEditor
        note={note}
        subjects={subjects}
        previewHtml={preview.html}
        titleMaxLength={config.notes.titleMaxLength}
        bodyMaxLength={config.notes.bodyMaxLength}
        autosaveDelayMs={config.notes.autosaveDelayMs}
      />
    </div>
  );
}