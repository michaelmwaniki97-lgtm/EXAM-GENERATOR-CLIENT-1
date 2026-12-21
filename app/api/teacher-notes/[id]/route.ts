import { teacherNotesContext } from "@/lib/teacher-notes/repository";
import { readNote } from "@/lib/teacher-notes/storage";
export async function GET(_request: Request, { params }: {
    params: Promise<{
        id: string;
    }>;
}) {
    try {
        const { teacherId, repository } = await teacherNotesContext();
        const d = await repository.owned((await params).id);
        if (d.status === 'deleted')
            throw new Error('Not found');
        const bytes = await readNote(teacherId, d.id);
        return new Response(Buffer.from(bytes), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="teaching-notes.pdf"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
    }
    catch {
        return new Response('Not found', { status: 404 });
    }
}
