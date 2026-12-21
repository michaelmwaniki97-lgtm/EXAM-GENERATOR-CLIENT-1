export type PrescribedTextComponentApplicability = { id:string; prescribedTextId:string; mappingVersion:string; componentCode:string; effectiveFromYear:number; effectiveToYear:number|null; verificationStatus:"verified_official"|"unverified"|"pending_verification"; lifecycleStatus:"active"|"historical"|"pending_verification"|"retired"; sourceReference:string };
/** KNEC applicability mapping only. Blueprint structure remains in AssessmentProfile. */
export function isApplicableToComponent(mapping: PrescribedTextComponentApplicability, componentCode:string|null, year:number): boolean {
  return mapping.lifecycleStatus === "active" && mapping.verificationStatus === "verified_official" && mapping.componentCode === componentCode && mapping.effectiveFromYear <= year && (mapping.effectiveToYear === null || year <= mapping.effectiveToYear);
}
