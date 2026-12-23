/*
 * @honuware/ui/testing — fresh, minimal in-memory framework mocks for
 * library/consumer tests: a schema-driven CrudAccess store, an AuthAccess
 * session simulator, a PhotoAccess simulator, an image upload limit store, a
 * site's look (for provideHonuwareTheming's `access`), a VideoAccess catalog and a
 * LiveAccess simulator with the server's checks, and provideHonuwareAccessMock()
 * wiring for mock mode; and FakeVideoMedia, video players that load nothing;
 * FakePeerLinks, direct connections that connect nothing; and FakeLiveMedia, a
 * camera and microphone that aren't there. Depends on @honuware/ui/access, video
 * and live.
 */
export { MockCrudAccess } from './mock-crud-access';
export type { MockRow, MockCrudAccessOptions } from './mock-crud-access';

export { MockAuthAccess } from './mock-auth-access';
export type { MockAuthAccessOptions, StoredUser } from './mock-auth-access';

export { MockPhotoAccess } from './mock-photo-access';

export { MockImageUploadSettingsAccess } from './mock-image-upload-settings-access';

export { MockSiteThemeAccess } from './mock-site-theme-access';
export type { MockSiteThemeAccessOptions, MockSiteThemeUser } from './mock-site-theme-access';

export { MockVideoAccess } from './mock-video-access';
export type { MockVideoAccessOptions } from './mock-video-access';

export { MockLiveAccess } from './mock-live-access';
export type { MockLiveAccessOptions, MockParticipant } from './mock-live-access';

export { FakeVideoElement, FakeVideoMedia, FakeYouTubeFrame } from './fake-video-media';

export { FakePeerLink, FakePeerLinks } from './fake-peer-links';
export { FakeHostSound, FakeLiveMedia, fakeAudioTrack, fakeVideoTrack } from './fake-live-media';

export { provideHonuwareAccessMock } from './provide-honuware-access-mock';
export type { HonuwareAccessMocks, ProvideHonuwareAccessMockOptions } from './provide-honuware-access-mock';
