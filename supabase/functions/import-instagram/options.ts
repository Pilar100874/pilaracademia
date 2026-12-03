/** Full videos awaiting segmentation must not consume exercise-analysis credits. */
export function instagramAnalysisOptions(markExercises: unknown, fullVideo: unknown = false) {
  if (fullVideo === true) return { skip_ai_analysis: true, is_full_video: true, video_optimized_at: new Date().toISOString() };
  return { skip_ai_analysis: markExercises === true };
}