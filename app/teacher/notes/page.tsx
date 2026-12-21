import { NoteLibrary } from "@/components/teacher-notes/note-library";
import { teacherNotesContext } from "@/lib/teacher-notes/repository";
export default async function NotesPage() {
    await teacherNotesContext();
    return <div className="teacher-page">
    <p className="text-sm text-accent">Your classroom materials</p>
    <h2 className="editorial-heading mt-3 text-4xl">Teaching notes</h2>
    <p className="mt-4 mb-8 max-w-2xl text-sm leading-7 text-foreground/70">Keep the examples and explanations you used in class alongside your assessments. Notes support the textbook; you decide which curriculum areas were taught.</p>
    <NoteLibrary />
    </div>;
}
