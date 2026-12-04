import { z } from 'zod';

const Confidence = z.enum(['low', 'medium', 'high']);
const YesNoUnsure = z.enum(['yes', 'no', 'unsure']);
const YesNoNotVisible = z.enum(['yes', 'no', 'not_visible']);

export const ImageAnalysisComplaintSchema = z.object({
  deviceVisible: z.boolean(),
  deviceMatchesCategory: YesNoUnsure,
  damageVisible: z.boolean(),
  damageTypes: z.array(
    z.enum(['crack', 'scratch', 'dent', 'liquid_marks', 'burn', 'broken_part', 'screen_defect', 'swelling', 'other']),
  ),
  damageLocation: z.string(),
  likelyCause: z.enum(['manufacturing_defect', 'wear', 'drop_or_impact', 'liquid', 'misuse', 'unknown']),
  showsReportedProblem: YesNoNotVisible,
  observations: z.string().max(600),
  assessmentConfidence: Confidence,
});
export type ImageAnalysisComplaint = z.infer<typeof ImageAnalysisComplaintSchema>;

export const ImageAnalysisReturnSchema = z.object({
  deviceVisible: z.boolean(),
  deviceMatchesCategory: YesNoUnsure,
  signsOfUse: z.boolean(),
  signsOfUseDetails: z.string(),
  damageVisible: z.boolean(),
  completeness: YesNoNotVisible,
  originalPackaging: YesNoNotVisible,
  resaleCondition: z.enum(['yes', 'no', 'uncertain']),
  observations: z.string().max(600),
  assessmentConfidence: Confidence,
});
export type ImageAnalysisReturn = z.infer<typeof ImageAnalysisReturnSchema>;

export const ImageAnalysisSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('complaint'), result: ImageAnalysisComplaintSchema }),
  z.object({ kind: z.literal('return'), result: ImageAnalysisReturnSchema }),
]);
export type ImageAnalysis = z.infer<typeof ImageAnalysisSchema>;
