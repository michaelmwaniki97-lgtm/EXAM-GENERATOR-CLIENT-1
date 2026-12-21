import { BrandingForm } from "@/components/school-branding/branding-form";
import { badgeDataUri, getCurrentSchoolBranding } from "@/lib/school-branding/server";
export default async function SchoolBrandingPage() {
  const { context, branding } = await getCurrentSchoolBranding();
  let badgeUrl: string | null = null;
  let badgeMissing = false;
  if (branding?.badge_id) {
    try {
      badgeUrl = await badgeDataUri(context.teacherId, branding.badge_id, branding.badge_mime);
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
      badgeMissing = true;
    }
  }
  return <div className="teacher-page flex w-full max-w-3xl flex-col gap-6">
    <div><h2 className="text-2xl font-bold">School Branding</h2><p className="mt-1 text-sm text-foreground/65">Apply your school header to future exams and current SBA PDF exports. Existing exams retain their saved branding.</p></div>
    {badgeMissing && <p role="alert" className="rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">Your saved school badge file is missing from private storage. Your school details are intact. Upload the badge again, or select Remove current badge and save.</p>}
    <BrandingForm branding={branding} badgeUrl={badgeUrl}/>
  </div>;
}
