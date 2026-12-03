/** Full videos (with audio, never analyzed) are stored in the library but never offered to AI workout creation. */
export function isAiEligibleExercise(ex: { is_full_video?: boolean | null }): boolean {
  return !ex.is_full_video;
}
