import { describe, expect, it } from 'bun:test';
import { shouldSegmentUpload } from './pendingUploads';

describe('device video segmentation', () => {
  it('keeps device videos awaiting cuts when enabled', () => {
    expect(shouldSegmentUpload('video/mp4', true)).toBe(true);
    expect(shouldSegmentUpload('video/webm', true)).toBe(true);
  });
  it('imports videos normally when cuts are disabled', () => {
    expect(shouldSegmentUpload('video/mp4', false)).toBe(false);
  });
  it('never sends GIFs to the video segment editor', () => {
    expect(shouldSegmentUpload('image/gif', true)).toBe(false);
  });
});