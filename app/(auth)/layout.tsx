import Link from "next/link";
export default function AuthLayout({ children }: LayoutProps<"/">) {
    return <main className="mx-auto grid w-full max-w-5xl gap-10 px-6 py-12 lg:grid-cols-2 lg:py-20">
    <aside className="border-b border-border pb-8 lg:border-b-0 lg:border-r lg:pr-12">
    <Link href="/" className="text-sm font-semibold">Client1 / Assessment workspace</Link>
    <h2 className="editorial-heading mt-10 text-4xl leading-tight">Your textbook.<br />Your teaching.<br />Your assessment.</h2>
    <p className="mt-6 max-w-sm text-sm leading-7 text-foreground/65">Return to your papers and private teaching notes. Curriculum and the scope you confirm guide each assessment.</p>
    <Link href="/" className="mt-8 inline-block text-sm underline underline-offset-4">Back to homepage</Link>
    </aside>
    <div className="w-full max-w-md self-center">{children}</div>
    </main>;
}
