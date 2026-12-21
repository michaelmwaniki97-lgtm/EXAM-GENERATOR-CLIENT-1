export const SCAN_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ScanImageType = typeof SCAN_IMAGE_TYPES[number];
export type ScanBounds = { x: number; y: number; width: number; height: number };
export type ScanPage = { id:string; position:number; versionId:string; version:number; filename:string; mimeType:ScanImageType; rotation:number; extractionStatus:string; extractedText:string; correctedText:string; uncertainNotes:string[]; };
export type ScanCrop = { id:string; pageId:string; pageVersionId:string; name:string; instructions:string; bounds:ScanBounds; };
export type ScanSelection={id:string;type:"whole_page"|"text_span"|"crop"|"exclude_page"|"exclude_text_span";pageId?:string;pageVersionId?:string;cropId?:string;textStart?:number;textEnd?:number;cropMode?:"exact"|"reference"|"exclude";instructions:string;stale:boolean};
export type ScanSession = { id:string; title:string; permissionConfirmed:boolean; status:string; reviewedRevision:number|null; gradeId?:string; subjectId?:string; assessmentInstructions:string; pages:ScanPage[]; crops:ScanCrop[]; selections:ScanSelection[]; };
export type ReviewedScanEvidence = { version:1; source:"teacher_scan"; sessionId:string; pages:Array<{pageId:string; pageVersionId:string; position:number; rotation:number; text:string; regions:[]; exclusions:[]}>; crops:Array<{cropId:string; pageId:string; pageVersionId:string; bounds:ScanBounds; name:string; instructions:string}>; teacherInstructions:null };
