import Link from "next/link";
export function LandingPage() {
    return <div className="bg-background text-foreground">
    <header className="mx-auto flex max-w-6xl items-center justify-between border-b border-border px-6 py-5">
    <Link href="/" className="font-semibold tracking-tight">Client1 <span className="ml-2 font-normal text-foreground/55">/ Assessment workspace</span>
    </Link>
    <Link href="/login" className="min-h-11 py-3 text-sm underline underline-offset-4">Teacher sign in</Link>
    </header>
    <main className="mx-auto max-w-6xl px-6">
    <section className="grid gap-12 py-16 lg:grid-cols-[1.1fr_1fr] lg:py-24">
    <div>
    <p className="text-sm text-accent">For Kenyan classrooms</p>
    <h1 className="editorial-heading mt-6 max-w-xl text-5xl leading-[1.08] sm:text-6xl">Assess what you<br />actually taught.</h1>
    <p className="mt-7 max-w-md text-base leading-8 text-foreground/70">Start with the curriculum and a selected textbook. Bring your teaching notes. Confirm what your class covered, then prepare an assessment and marking scheme for review.</p>
    <Link href="/teacher/exams/new" className="mt-8 inline-flex min-h-12 items-center rounded-sm bg-accent px-6 text-sm font-semibold text-white">Prepare an assessment <span className="ml-6" aria-hidden="true">→</span>
    </Link>
    <p className="mt-5 text-xs text-foreground/60">A teacher-reviewed draft. Your classroom decisions come first.</p>
    </div>
    <aside className="border border-border bg-card p-6 sm:p-8" aria-label="Illustrative assessment scope">
    <div className="flex justify-between border-b-2 border-foreground pb-4 text-xs">
    <span>ASSESSMENT SCOPE</span>
    <span>Illustrative example</span>
    </div>
    <h2 className="editorial-heading mt-6 text-2xl">Grade 8 · Mathematics</h2>
    <dl className="mt-5 divide-y divide-border text-sm">{[['Curriculum', 'Selected mathematics areas'], ['Primary source', 'Your authorized textbook'], ['Classroom context', 'Your private teaching notes'], ['Taught', 'Sections A and B'], ['Excluded', 'Section C — not yet taught']].map(([label, value]) => <div className="grid grid-cols-[7rem_1fr] gap-4 py-4" key={label}>
        <dt className="text-foreground/55">{label}</dt>
        <dd>{value}</dd>
        </div>)}</dl>
    <div className="mt-6 border-t-2 border-foreground pt-5">
    <p className="editorial-heading text-xl">A paper with a clear boundary.</p>
    <p className="mt-2 text-xs leading-6 text-foreground/60">The blueprint, questions and marking use the scope you confirm. Nothing missing from your notes is automatically treated as untaught.</p>
    </div>
    </aside>
    </section>
    <section className="border-y border-border py-10">
    <h2 className="editorial-heading text-3xl">From teaching to assessment</h2>
    <ol className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-5">{[['01', 'Curriculum', 'Choose the valid assessment areas.'], ['02', 'Textbook', 'Set the primary factual source.'], ['03', 'Teaching notes', 'Add your classroom examples.'], ['04', 'Taught scope', 'Confirm coverage and exclusions.'], ['05', 'Assessment', 'Review the paper and marking.']].map(([number, title, description]) => <li key={number} className="border-t border-border pt-4">
        <span className="font-mono text-xs text-accent">{number}</span>
        <h3 className="mt-3 font-semibold">{title}</h3>
        <p className="mt-2 text-sm leading-6 text-foreground/65">{description}</p>
        </li>)}</ol>
    </section>
    <section className="grid gap-6 py-14 sm:grid-cols-2">
    <h2 className="editorial-heading max-w-sm text-3xl">Keep your judgement<br />in the process.</h2>
    <p className="max-w-xl text-sm leading-7 text-foreground/70">Review and edit each question alongside its marking guidance. When required source material is unavailable, generation stops rather than silently changing the assessment scope. School-generated assessments are not issued or endorsed by KNEC.</p>
    </section>
    </main>
    <footer className="border-t border-border px-6 py-6">
    <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 text-xs text-foreground/60">
    <span>Client1 · Local development workspace</span>
    <span>Publisher onboarding pending. Sample content is for development only.</span>
    </div>
    </footer>
    </div>;
}
