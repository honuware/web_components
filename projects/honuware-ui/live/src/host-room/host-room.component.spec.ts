import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import {
  FakeLiveMedia, FakePeerLinks, MockLiveAccess, MockLiveAccessOptions, fakeAudioTrack, provideHonuwareAccessMock,
} from '@honuware/ui/testing';
import { throwError } from 'rxjs';

import { HONUWARE_PEER_LINKS } from '../connection/peer-link';
import { HONUWARE_LIVE_MEDIA } from '../media/live-media';
import { HwHostRoomComponent } from './host-room.component';

describe('HwHostRoomComponent', () => {
  const THREE: MockLiveAccessOptions['participants'] = [
    { id: 11, name: 'Ada', status: 'on_stage' }, { id: 12, name: 'Bo', status: 'on_stage' }, { id: 13, name: 'Cy', status: 'invited' },
  ];
  let access: MockLiveAccess;
  let media: FakeLiveMedia;
  let peers: FakePeerLinks;
  let fixture: ComponentFixture<HwHostRoomComponent>;
  let page: HTMLElement;

  function configure(participants: MockLiveAccessOptions['participants']): void {
    media = new FakeLiveMedia();
    peers = new FakePeerLinks();
    TestBed.configureTestingModule({
      imports: [HwHostRoomComponent],
      providers: [
        provideHonuwareAccessMock(
          { live: { sessions: [{ id: 1, status: 'live' }], participants, stageLimit: 3 } }, (mocks) => (access = mocks.live)),
        { provide: HONUWARE_LIVE_MEDIA, useValue: media },
        { provide: HONUWARE_PEER_LINKS, useValue: peers },
      ],
    });
  }
  function openPage(): ComponentFixture<HwHostRoomComponent> {
    const opened = TestBed.createComponent(HwHostRoomComponent);
    opened.componentRef.setInput('sessionId', 1);
    opened.detectChanges();
    return opened;
  }
  /** The page, with the room this window's to open. */
  function open(participants: MockLiveAccessOptions['participants'] = THREE): void {
    configure(participants);
    spyOn(navigator.locks, 'request').and.callFake(
      ((_name: string, _options: LockOptions, callback: (lock: object) => unknown) => Promise.resolve(callback({}))) as never);
    fixture = openPage();
    page = fixture.nativeElement;
    wait();
  }

  const wait = (milliseconds = 0) => {
    tick(milliseconds);
    fixture.detectChanges();
  };
  const buttonIn = (element: HTMLElement, name: string) =>
    Array.from(element.querySelectorAll('button')).find((one) => one.textContent!.trim() === name);
  const click = (name: string) => {
    buttonIn(page, name)!.click();
    wait();
  };
  const alert = () => page.querySelector('[role=alert]')?.textContent ?? '';
  const status = () => page.querySelector('[role=status]')!.textContent;
  const states = () => Array.from(page.querySelectorAll('.host-room__state')).map((one) => one.textContent);
  const pickers = () => Array.from(page.querySelectorAll('select'));
  const choose = (picker: HTMLSelectElement, id: string) => {
    picker.value = id;
    picker.dispatchEvent(new Event('change'));
    wait();
  };

  it('turns nothing on before the host opens the room, and tells them to wear headphones', fakeAsync(() => {
    open();
    expect(page.textContent).toContain('Wear headphones');
    wait(10_000);
    expect(media.opened).toEqual([]);
    expect(peers.links).toEqual([]);
    fixture.destroy();
  }));

  it("sends each guest OBS's picture and the mix made for them, and puts each one's sound in under their own ID", fakeAsync(() => {
    open();
    click('Open the room');
    expect(status()).toContain('The room is open.');
    expect(media.tracksOn).withContext('the webcam it had to open first is off').toBe(2);
    const stream = media.streams[1];
    expect(stream.getVideoTracks()[0].getSettings().deviceId).toBe('camera-2');
    expect(pickers()[0].value).toBe('camera-2');
    expect(page.querySelector('video')!.muted).toBeTrue();

    const [sound] = media.sounds;
    expect(sound.microphone).toBe(stream);
    expect(peers.links.length).toBe(3);
    [11, 12, 13].forEach((id, index) => {
      const link = peers.links[index];
      expect(link.options).toEqual(jasmine.objectContaining({ offers: false, sends: ['audio', 'video'], receives: ['audio'] }));
      expect(link.starts).toBe(1);
      expect(link.tracks.get('video')).toBe(stream.getVideoTracks()[0]);
      expect(link.tracks.get('audio')).toBe(sound.mixes.get(id)!);
      link.received.set(new MediaStream([fakeAudioTrack()]));
    });
    wait();
    expect(new Set(sound.mixes.values()).size).toBe(3);
    [11, 12, 13].forEach((id, index) => expect(sound.guests.get(id)).toBe(peers.links[index].received()));
    fixture.destroy();
  }));

  it('uses another camera when the one of OBS is not running', fakeAsync(() => {
    open();
    const really = media.open.bind(media);
    spyOn(media, 'open').and.callFake((choice) => choice.cameraId === 'camera-2'
      ? Promise.reject(new DOMException('', 'NotReadableError')) : really(choice));
    click('Open the room');
    expect(status()).toContain('The room is open.');
    expect(media.tracksOn).toBe(2);
    expect(pickers()[0].value).toBe('camera-1');
    choose(pickers()[0], 'camera-2');
    expect(alert()).toContain('Another program is using your camera');
    choose(pickers()[0], 'camera-1');
    expect(alert()).toBe('');
    expect(media.tracksOn).toBe(2);
    fixture.destroy();
  }));

  it('changes the camera and the microphone without connecting anybody again', fakeAsync(() => {
    open();
    click('Open the room');
    choose(pickers()[0], 'camera-1');
    choose(pickers()[1], 'microphone-2');
    expect(media.opened[media.opened.length - 1]).toEqual({ cameraId: 'camera-1', microphoneId: 'microphone-2' });
    const latest = media.streams[media.streams.length - 1];
    expect(media.tracksOn).toBe(2);
    expect(media.sounds[0].microphone).toBe(latest);
    expect(peers.links.length).toBe(3);
    expect(peers.links.every((link) => link.tracks.get('video') === latest.getVideoTracks()[0])).toBeTrue();
    fixture.destroy();
  }));

  it('keeps up with who is on, leaving the others connected', fakeAsync(() => {
    open([{ id: 11, name: 'Ada', status: 'invited' }, { id: 12, name: 'Bo' }]);
    click('Open the room');
    expect(peers.links.length).toBe(1);
    access.participants[0].status = 'on_stage';
    access.inviteLiveParticipant(12).subscribe();
    wait(5000);
    expect(peers.links.length).toBe(2);
    access.removeLiveParticipant(11).subscribe();
    wait(5000);
    expect(peers.links.map((link) => link.state())).toEqual(['closed', 'connecting']);
    expect([...media.sounds[0].mixes.keys()]).toEqual([12]);
    expect(page.textContent).not.toContain('Ada');
    expect(status()).toContain('The room is open.');
    fixture.destroy();
  }));

  it("gives each guest's messages to their own connection", fakeAsync(() => {
    open();
    click('Open the room');
    access.person = { id: 12, name: 'Bo' };
    access.sendLiveSignalAsGuest(1, 'host', { kind: 'offer', body: 'from Bo' }).subscribe();
    wait(1000);
    expect(peers.links.map((link) => link.messages.map(({ body }) => body))).toEqual([[], ['from Bo'], []]);
    fixture.destroy();
  }));

  it('says how each connection is, and tries a blocked one again', fakeAsync(() => {
    open();
    click('Open the room');
    expect(states()).toEqual(['Connecting…', 'Connecting…', 'Getting ready']);
    peers.links[0].state.set('connected');
    peers.links[1].state.set('failed');
    peers.links[2].state.set('reconnecting');
    wait();
    expect(states()[0]).toBe('Connected');
    expect(states()[1]).toContain('another network');
    expect(states()[2]).toContain('Reconnecting');
    click('Try again');
    expect(peers.links.map((link) => link.retries)).toEqual([0, 1, 0]);
    fixture.destroy();
  }));

  for (const [name, message] of [
    ['NotAllowedError', 'blocking the camera'], ['NotFoundError', 'No camera or microphone'], ['NotReadableError', 'Another program'],
  ]) {
    it(`says what to do about ${name}, and opens after that`, fakeAsync(() => {
      open();
      media.failNextWith = name;
      click('Open the room');
      expect(alert()).toContain(message);
      expect(peers.links).toEqual([]);
      click('Open the room');
      expect(alert()).toBe('');
      expect(status()).toContain('The room is open.');
      fixture.destroy();
    }));
  }

  it('opens with another camera when the chosen one will not open any more', fakeAsync(() => {
    open();
    click('Open the room');
    choose(pickers()[0], 'camera-1');
    click('Close the room');
    media.failNextWith = 'NotReadableError';
    click('Open the room');
    expect(alert()).toContain('Another program');
    expect(pickers().map((picker) => picker.selectedOptions[0].textContent)).toEqual(['Webcam', 'Any microphone']);
    const opened = media.opened.length;
    choose(pickers()[0], 'camera-2');
    expect(media.opened.length).withContext('before the room is open').toBe(opened);
    click('Open the room');
    expect(media.opened[opened].cameraId).toBe('camera-2');
    expect(status()).toContain('The room is open.');
    fixture.destroy();
  }));

  it('forgets a chosen camera that was unplugged', fakeAsync(() => {
    open();
    click('Open the room');
    choose(pickers()[0], 'camera-1');
    click('Close the room');
    media.available = { ...media.available, cameras: [{ id: 'camera-2', label: 'OBS Virtual Camera' }] };
    media.failNextWith = 'OverconstrainedError';
    click('Open the room');
    expect(pickers()[0].selectedOptions[0].textContent).toBe('Any camera');
    click('Open the room');
    expect(alert()).toBe('');
    expect(status()).toContain('The room is open.');
    fixture.destroy();
  }));

  it('lets go of the camera when the room cannot be opened', fakeAsync(() => {
    open();
    access.failNextWith = { status: 500 };
    click('Open the room');
    expect(alert()).toContain("couldn't be opened");
    expect(media.tracksOn).toBe(0);
    expect(buttonIn(page, 'Open the room')).toBeDefined();
    fixture.destroy();
  }));

  it('says when the camera stops, and turns it on again', fakeAsync(() => {
    open();
    click('Open the room');
    media.streams[1].getVideoTracks()[0].dispatchEvent(new Event('ended'));
    wait();
    expect(alert()).toContain('stopped working');
    expect(media.tracksOn).toBe(0);
    expect(peers.links[0].tracks.get('video')).toBeNull();
    click('Turn on camera and microphone');
    expect(media.tracksOn).toBe(2);
    expect(peers.links[0].tracks.get('video')!.readyState).toBe('live');
    fixture.destroy();
  }));

  describe('turns everything off', () => {
    const allOff = () => {
      expect(media.streams.length).toBeGreaterThan(0);
      expect(media.tracksOn).toBe(0);
      expect(peers.links.map((link) => link.state())).toEqual(['closed', 'closed', 'closed']);
      expect(media.sounds.every((sound) => sound.isClosed)).toBeTrue();
      const asked = access.calls.length;
      wait(20_000);
      expect(access.calls.length).withContext('it asks no more').toBe(asked);
    };

    it('when the host closes the room, which can open again', fakeAsync(() => {
      open();
      click('Open the room');
      click('Close the room');
      allOff();
      click('Open the room');
      expect(peers.links.length).toBe(6);
      fixture.destroy();
    }));

    it('when the page closes', fakeAsync(() => {
      open();
      click('Open the room');
      window.dispatchEvent(new Event('pagehide'));
      allOff();
      fixture.destroy();
    }));

    it('when the host goes to another page of the site', fakeAsync(() => {
      open();
      click('Open the room');
      fixture.destroy();
      expect(media.tracksOn).toBe(0);
      expect(peers.links.every((link) => link.state() === 'closed')).toBeTrue();
      tick(20_000);
    }));

    it('when they go while the camera is still opening', fakeAsync(() => {
      open();
      buttonIn(page, 'Open the room')!.click();
      fixture.destroy();
      tick();
      expect(media.streams.length).toBe(1);
      expect(media.tracksOn).toBe(0);
      expect(peers.links).toEqual([]);
    }));

    it('when the session ends', fakeAsync(() => {
      open();
      click('Open the room');
      access.endLiveSession(1).subscribe();
      wait(1000);
      expect(status()).toContain('This session is over');
      allOff();
      fixture.destroy();
    }));
  });

  it('lets go of the camera when the devices cannot be listed', fakeAsync(() => {
    open();
    spyOn(media, 'devices').and.rejectWith(new Error('No list'));
    click('Open the room');
    expect(alert()).toContain("couldn't be turned on");
    expect(media.tracksOn).toBe(0);
    fixture.destroy();
  }));

  it('closes the room of one session when given another', fakeAsync(() => {
    open();
    click('Open the room');
    fixture.componentRef.setInput('sessionId', 2);
    fixture.detectChanges();
    wait();
    expect(media.tracksOn).toBe(0);
    expect(peers.links.every((link) => link.state() === 'closed')).toBeTrue();
    expect(buttonIn(page, 'Open the room')).toBeDefined();
    fixture.destroy();
  }));

  it('keeps the room open through a failed check', fakeAsync(() => {
    open();
    click('Open the room');
    spyOn(access, 'listLiveParticipants').and.returnValue(throwError(() => ({ status: 500 })));
    wait(5000);
    expect(status()).toContain('The room is open.');
    expect(peers.links.map((link) => link.state())).toEqual(['connecting', 'connecting', 'connecting']);
    fixture.destroy();
  }));

  // With the browser's own locks, which every window of it shares.
  it('says in a second window that the room is already open, and opens there once the first has closed', async () => {
    const settle = async (...windows: ComponentFixture<unknown>[]) => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      windows.forEach((one) => one.detectChanges());
    };
    configure([]);
    const first = openPage();
    await settle(first);
    const second = openPage();
    await settle(first, second);
    expect(buttonIn(first.nativeElement, 'Open the room')).toBeDefined();
    expect(second.nativeElement.textContent).toContain('The room is already open in another window.');
    expect(buttonIn(second.nativeElement, 'Open the room')).toBeUndefined();
    first.destroy();
    await settle(second);
    expect(buttonIn(second.nativeElement, 'Open the room')).toBeDefined();
    second.destroy();
  });

  it('fits a 320 px page with no sideways scrolling, whatever the names', fakeAsync(() => {
    open([{ id: 11, name: 'A'.repeat(80), status: 'on_stage' }]);
    media.available = { ...media.available, microphones: [{ id: 'microphone-1', label: 'M'.repeat(90) }] };
    page.style.width = '320px';
    click('Open the room');
    peers.links[0].state.set('failed');
    wait();
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
    fixture.destroy();
  }));
});
