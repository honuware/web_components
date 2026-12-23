import { FakeLiveMedia } from './fake-live-media';

describe('FakeLiveMedia', () => {
  it('opens real tracks of nothing, from the devices asked for, and counts those still on', async () => {
    const media = new FakeLiveMedia();
    const stream = await media.open({ cameraId: 'camera-2' });
    expect(stream.getTracks().map((track) => track.kind).sort()).toEqual(['audio', 'video']);
    expect(stream.getVideoTracks()[0].getSettings().deviceId).toBe('camera-2');
    expect(stream.getAudioTracks()[0].getSettings().deviceId).toBe('microphone-1');
    expect(media.tracksOn).toBe(2);
    stream.getVideoTracks()[0].stop();
    expect(media.tracksOn).toBe(1);
    expect(media.opened).toEqual([{ cameraId: 'camera-2' }]);
    expect((await media.devices()).cameras.length).toBe(2);
  });

  it('fails once when told to, by the name a browser would give', async () => {
    const media = new FakeLiveMedia();
    media.failNextWith = 'NotReadableError';
    await expectAsync(media.open({})).toBeRejectedWith(jasmine.objectContaining({ name: 'NotReadableError' }));
    await expectAsync(media.open({})).toBeResolved();
  });

  it("records the host's sound", () => {
    const sound = new FakeLiveMedia().createHostSound();
    const mix = sound.trackFor(5);
    expect(sound.trackFor(5)).toBe(mix);
    expect(sound.trackFor(6)).not.toBe(mix);
    sound.setGuest(5, null);
    sound.removeGuest(5);
    expect(sound.guests.has(5)).toBeFalse();
    sound.close();
    expect(sound.isClosed).toBeTrue();
  });
});
