/** Public interface of the Notes module (MODULE-BOUNDARIES section 2, rank 10). */
export {
  createNote,
  decodeCursor,
  deleteNote,
  editNote,
  encodeCursor,
  exportNotes,
  getNote,
  listNotes,
  purgeNotes,
  renderNote,
  type CreateNoteInput,
  type Note,
  type NoteListItem,
  type NoteListQuery,
  type NotePage,
  type UpdateNoteInput,
} from "./service";
export { renderNoteMarkdown, type RenderResult } from "./render";