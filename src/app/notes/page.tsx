import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { config } from "@/kernel/config";
import * as notes from "@/modules/notes/public";
import { listSubjects } from "@/modules/subjects/public";
import { listTopics } from "@/modules/topics/public";
import { container } from "@/server/container";
import { currentSession } from "@/server/session";
import { NoteList, type NoteSubjectOption } from "@/ui/forms/note-list";

export const metadata: Metadata = { title: "Notes · Lumora" };

/** A-10 Notes (FR-100, FR-225): the list paints server-side; filters and paging are client. */
export default async function NotesPage() {
  const session = await currentSession();
  if (session === null) redirect("/login?notice=expired");

  const database = container().database;
  const page = await notes.listNotes(database, session.userId, {});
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

  return (
    <div className="mx-auto max-w-[960px] space-y-6 px-4 py-6 sm:px-6">
      <h1 tabIndex={-1} className="text-[28px] font-bold leading-9 text-ink outline-none">
        Notes
      </h1>
      <p className="text-ink-2">
        Markdown notes attached to a subject or a topic. Newest edit first.
      </p>
      <NoteList
        subjects={subjects}
        initial={page.data}
        nextCursor={page.nextCursor}
        hasMore={page.hasMore}
        titleMaxLength={config.notes.titleMaxLength}
      />
    </div>
  );
}