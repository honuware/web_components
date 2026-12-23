import { TestBed } from '@angular/core/testing';
import { fakeAudioTrack, fakeVideoTrack } from '@honuware/ui/testing';

import { BrowserHostSound, BrowserLiveMedia, HONUWARE_LIVE_MEDIA, mediaProblem, stopTracks } from './live-media';

describe('mediaProblem', () => {
  it('says what to do about a camera that is refused, missing or in use', () => {
    const problem = (name: string) => mediaProblem(new DOMException('', name));
    expect(problem('NotAllowedError')).toContain('Your browser is blocking the camera or microphone.');
    expect(problem('NotFoundError')).toContain('No camera or microphone was found.');
    expect(problem('OverconstrainedError')).toBe(problem('NotFoundError'));
    expect(problem('NotReadableError')).toContain('Another program is using your camera or microphone.');
    expect(mediaProblem(null)).toContain("couldn't be turned on");
  });
});

describe('stopTracks', () => {
  it('stops every one, and takes nothing at all', () => {
    const stream = new MediaStream([fakeAudioTrack(), fakeVideoTrack()]);
    stopTracks(stream);
    expect(stream.getTracks().map((track) => track.readyState)).toEqual(['ended', 'ended']);
    expect(() => stopTracks(null)).not.toThrow();
  });
});

describe('BrowserLiveMedia', () => {
  it("is what's used unless a site or a spec says otherwise", () => {
    expect(TestBed.inject(HONUWARE_LIVE_MEDIA)).toBeInstanceOf(BrowserLiveMedia);
  });

  it('asks for the chosen devices exactly, and otherwise leaves it to the browser', async () => {
    const stream = new MediaStream();
    const ask = spyOn(navigator.mediaDevices, 'getUserMedia').and.resolveTo(stream);
    const media = new BrowserLiveMedia();
    expect(await media.open({})).toBe(stream);
    const { video, audio } = ask.calls.mostRecent().args[0]!;
    expect((video as MediaTrackConstraints).deviceId).toBeUndefined();
    expect((audio as MediaTrackConstraints).echoCancellation).toBeTrue();
    await media.open({ cameraId: 'c', microphoneId: 'm' });
    const chosen = ask.calls.mostRecent().args[0]!;
    expect((chosen.video as MediaTrackConstraints).deviceId).toEqual({ exact: 'c' });
    expect((chosen.audio as MediaTrackConstraints).deviceId).toEqual({ exact: 'm' });
  });

  it('names the devices, those without a name too', async () => {
    const device = (kind: string, deviceId: string, label: string) => ({ kind, deviceId, label }) as MediaDeviceInfo;
    spyOn(navigator.mediaDevices, 'enumerateDevices').and.resolveTo([
      device('videoinput', 'c1', 'Webcam'), device('videoinput', 'c2', ''), device('audioinput', 'm1', ''),
      device('audiooutput', 's1', 'Speakers'),
    ]);
    expect(await new BrowserLiveMedia().devices()).toEqual({
      cameras: [{ id: 'c1', label: 'Webcam' }, { id: 'c2', label: 'Camera 2' }],
      microphones: [{ id: 'm1', label: 'Microphone 1' }],
    });
  });

  it('reads the level of a silent microphone as none', () => {
    const level = new BrowserLiveMedia().watchLevel(new MediaStream([fakeAudioTrack()]));
    expect(level.read()).toBe(0);
    level.stop();
  });
});

describe('BrowserHostSound', () => {
  it('has a sound of its own for each guest, the same one each time, from anybody who has a sound', () => {
    const sound = new BrowserLiveMedia().createHostSound();
    expect(sound).toBeInstanceOf(BrowserHostSound);
    sound.setMicrophone(new MediaStream([fakeAudioTrack()]));
    sound.setGuest(1, new MediaStream([fakeAudioTrack()]));
    sound.setGuest(2, new MediaStream());
    const [one, two] = [sound.trackFor(1), sound.trackFor(2)];
    expect([one.kind, one.readyState]).toEqual(['audio', 'live']);
    expect(two).not.toBe(one);
    expect(sound.trackFor(1)).toBe(one);
    sound.setGuest(1, null);
    sound.setMicrophone(null);
    sound.removeGuest(1);
    expect(sound.trackFor(1)).not.toBe(one);
    expect(() => sound.close()).not.toThrow();
  });
});
