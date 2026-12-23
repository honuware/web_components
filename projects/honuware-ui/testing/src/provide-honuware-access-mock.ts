import { Provider } from '@angular/core';
import { provideHonuwareAccess } from '@honuware/ui/access';
import { MockCrudAccess, MockCrudAccessOptions } from './mock-crud-access';
import { MockAuthAccess, MockAuthAccessOptions } from './mock-auth-access';
import { MockPhotoAccess } from './mock-photo-access';
import { MockImageUploadSettingsAccess } from './mock-image-upload-settings-access';
import { MockLiveAccess, MockLiveAccessOptions } from './mock-live-access';
import { MockVideoAccess, MockVideoAccessOptions } from './mock-video-access';

export interface HonuwareAccessMocks {
  crud: MockCrudAccess;
  auth: MockAuthAccess;
  photo: MockPhotoAccess;
  imageUploadSettings: MockImageUploadSettingsAccess;
  video: MockVideoAccess;
  live: MockLiveAccess;
}

export interface ProvideHonuwareAccessMockOptions {
  crud?: MockCrudAccessOptions;
  auth?: MockAuthAccessOptions;
  video?: MockVideoAccessOptions;
  live?: MockLiveAccessOptions;
}

/**
 * Test wiring: creates the in-memory framework mocks and provides them for
 * the `HONUWARE_*_ACCESS` tokens (mock mode of `provideHonuwareAccess`). Pass a
 * `capture` callback to grab the mock instances for seeding/assertions.
 *
 * @example
 * let mocks: HonuwareAccessMocks;
 * TestBed.configureTestingModule({
 *   providers: [provideHonuwareAccessMock({ crud: { schema } }, (m) => (mocks = m))],
 * });
 */
export function provideHonuwareAccessMock(
  options: ProvideHonuwareAccessMockOptions = {},
  capture?: (mocks: HonuwareAccessMocks) => void,
): Provider[] {
  const video = new MockVideoAccess(options.video);
  const mocks: HonuwareAccessMocks = {
    crud: new MockCrudAccess(options.crud),
    auth: new MockAuthAccess(options.auth),
    photo: new MockPhotoAccess(),
    imageUploadSettings: new MockImageUploadSettingsAccess(),
    video,
    // A session's recording is one of the catalog's videos.
    live: new MockLiveAccess({ recordingOf: (videoId) => video.playbackOf(videoId), ...options.live }),
  };
  capture?.(mocks);
  return provideHonuwareAccess({
    mode: 'mock',
    crud: mocks.crud,
    auth: mocks.auth,
    photo: mocks.photo,
    imageUploadSettings: mocks.imageUploadSettings,
    video: mocks.video,
    live: mocks.live,
  });
}
