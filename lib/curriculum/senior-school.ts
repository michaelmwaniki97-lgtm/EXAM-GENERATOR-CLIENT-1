import type { SubjectAvailability } from "./exam-selection";

export const SENIOR_SCHOOL_SUBJECTS = [
  "Agriculture", "Computer Studies", "Home Science", "ICT",
  "Fine Arts", "Music & Dance", "Physical Education", "Sports & Recreation", "Theatre & Film",
  "Arabic", "French", "German", "Mandarin Chinese",
  "Business Studies", "Community Service Learning", "Geography", "History & Citizenship",
  "English", "Fasihi ya Kiswahili", "Indigenous Languages", "Kiswahili", "Literature in English",
  "Biology", "Chemistry", "Core Mathematics", "Essential Mathematics", "General Science", "Physics",
  "Christian Religious Education", "Hindu Religious Education", "Islamic Religious Education",
  "Aviation", "Building Construction", "Electricity", "Marine & Fisheries Technology", "Media Technology",
  "Metalwork", "Power Mechanics", "Woodwork",
] as const;

export function isSeniorSchoolGrade(name: string, level: string) {
  return level === "Senior School" && /^Grade 1[0-2]$/.test(name);
}

export function deriveSeniorSchoolSubjects(
  subjects: ReadonlyArray<{ id: string; name: string }>,
): SubjectAvailability[] {
  const byName = new Map(subjects.map((subject) => [subject.name, subject]));
  return SENIOR_SCHOOL_SUBJECTS.flatMap((name) => {
    const subject = byName.get(name);
    return subject
      ? [{ ...subject, verification_status: "unverified" as const }]
      : [];
  });
}
