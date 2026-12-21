import pg from "pg";

import { scopedGroundingPrompt } from "../../lib/grounding/core";
async function main() {
  const url = process.env.LOCAL_DATABASE_ADMIN_URL!;
  if (new URL(url).port !== "15436") throw Error("Clone only");
  const client = new pg.Client({ connectionString: url }); await client.connect();
  try {
    const { rows: [row] } = await client.query("select grade_id,subject_id,content from public.exams where id='9d493561-7926-45ce-bb8c-fd841def76ac'");
    const blueprint = row.content.meta.blueprint;
    const manifest = row.content.meta.client1Grounding;
    const textbookEvidence = [];
    for (const source of manifest.sources) for (const chunk of source.chunks) {
      const {rows:[r]} = await client.query("select id,text,page_start,page_end from public.textbook_chunks where id=$1 and document_id=$2", [chunk.id, source.documentId]);
      if (!r) throw Error("Pinned fixture chunk missing");
      textbookEvidence.push({ chunkId:r.id, documentId:source.documentId, topicId:chunk.topicId, pageStart:r.page_start,pageEnd:r.page_end,text:r.text,textbookId:source.textbookId ?? manifest.textbookId,gradeId:source.gradeId ?? row.grade_id });
    }
    const grounding = {...manifest,textbookEvidence,noteEvidence:[]};
    for (const slot of blueprint.questionSlots) {
      try { const result = scopedGroundingPrompt(grounding, slot.curriculumTargetIds, 12000, slot.sectionId, slot.id); console.log({ slot: slot.id, characters: result.length }); }
      catch (e) { console.log({ slot: slot.id, error: e instanceof Error ? e.message : "unknown" }); }
    }
  } finally { await client.end(); }
}
void main().then(() => process.exit(0));


