"use server";
import { revalidatePath } from "next/cache";
import { getTeacherExamReadContext } from "@/lib/exam-read";
import { persistBankAdd, persistQuestionLifecycle } from "@/lib/question-bank/server-domain";
async function lifecycle(examId:string,slotId:string,operation:"approve"|"unapprove"|"lock"|"unlock"){const {teacherId}=await getTeacherExamReadContext();const result=await persistQuestionLifecycle(teacherId,examId,slotId,operation);revalidatePath(`/teacher/exams/${examId}/edit`);return result;}
export async function approveQuestion(examId:string,slotId:string){return lifecycle(examId,slotId,"approve");}
export async function unapproveQuestion(examId:string,slotId:string){return lifecycle(examId,slotId,"unapprove");}
export async function lockQuestion(examId:string,slotId:string){return lifecycle(examId,slotId,"lock");}
export async function unlockQuestion(examId:string,slotId:string){return lifecycle(examId,slotId,"unlock");}
export async function addQuestionToBank(examId:string,slotId:string){const {teacherId}=await getTeacherExamReadContext();const result=await persistBankAdd(teacherId,examId,slotId);revalidatePath(`/teacher/exams/${examId}/edit`);revalidatePath("/teacher/question-bank");return result;}
