/** Full videos awaiting segmentation must not consume exercise-analysis credits. */
export function instagramAnalysisOptions(markExercises: unknown) {
  return { skip_ai_analysis: markExercises === true };
}