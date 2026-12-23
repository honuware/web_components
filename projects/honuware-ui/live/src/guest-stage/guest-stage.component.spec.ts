import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import {
  FakeLiveMedia, FakePeerLink, FakePeerLinks, MockLiveAccess, MockLiveAccessOptions, fakeVideoTrack, provideHonuwareAccessMock,
} from '@honuware/ui/testing';
import { Subject, throwError } from 'rxjs';

import { HONUWARE_PEER_LINKS } from '../connection/peer-link';
import { HONUWARE_LIVE_MEDIA } from '../media/live-media';
import { HwGuestStageComponent } from './guest-stage.component';

describe('HwGuestStageComponent', () => {
  let access: MockLiveAccess;
  let media: FakeLiveMedia;
  let peers: FakePeerLinks;
  let fixture: ComponentFixture<HwGuestStageComponent>;
  let page: HTMLElement;
  let left: number;

  function open(options: MockLiveAccessOptions = {}): void {
    media = new FakeLiveMedia();
    peers = new FakePeerLinks();
    TestBed.configureTestingModule({
      imports: [HwGuestStageComponent],
      providers: [
        provideHonuwareAccessMock({
          live: { sessions: [{ id: 1, status: 'live' }], participants: [{ id: 5, person_id: 1, status: 'invited' }], ...options },
        }, (mocks) => (access = mocks.live)),
        { provide: HONUWARE_LIVE_MEDIA, useValue: media },
        { provide: HONUWARE_PEER_LINKS, useValue: peers },
      ],
    });
    fixture = TestBed.createComponent(HwGuestStageComponent);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('sessionId', 1);
    left = 0;
    fixture.componentInstance.left.subscribe(() => left++);
    fixture.detectChanges();
  }

  const button = (name: string) =>
    Array.from(page.querySelectorAll('button')).find((one) => one.textContent!.trim() === name);
  const wait = (milliseconds = 0) => {
    tick(milliseconds);
    fixture.detectChanges();
  };
  const click = (name: string) => {
    button(name)!.click();
    wait();
  };
  const problem = () => page.querySelector('[role=alert]')?.textContent ?? '';
  const status = () => page.querySelector('[role=status]')?.textContent ?? '';
  const linkTo = (to: 'host' | 'view'): FakePeerLink => peers.links.find((link) => link.options.sends.includes('video') === (to === 'view'))!;
  const enabled = (kind: string) => media.streams[0].getTracks().find((track) => track.kind === kind)!.enabled;

  function goOnStage(): void {
    click('Turn on camera and microphone');
    click('Go on stage');
  }
  function connect(): void {
    peers.links.forEach((link) => link.state.set('connected'));
    fixture.detectChanges();
  }

  it('checks the camera and microphone first, with nobody else seeing or hearing', fakeAsync(() => {
    open();
    expect(page.textContent).toContain('Nobody else sees or hears you yet.');
    expect(media.opened).withContext('before they press the button').toEqual([]);
    click('Turn on camera and microphone');
    const own = page.querySelector<HTMLVideoElement>('video')!;
    expect(own.srcObject).toBe(media.streams[0]);
    expect(own.muted).toBeTrue();
    media.level = 0.6;
    wait(100);
    expect(page.querySelector('meter')!.value).toBeCloseTo(0.6);
    expect(peers.links).toEqual([]);
    expect(access.participants[0].status).toBe('invited');
    fixture.destroy();
  }));

  it('never opens the camera for somebody who has not been invited, and so has not agreed', fakeAsync(() => {
    for (const participants of [[], [{ person_id: 1, status: 'requested' as const }], [{ person_id: 1, status: 'removed' as const }]]) {
      open({ participants });
      expect(left).toBe(1);
      expect(button('Turn on camera and microphone')).toBeUndefined();
      // Not even when asked for behind the page's back.
      void (fixture.componentInstance as unknown as { open(): Promise<void> }).open();
      wait();
      expect(media.opened).toEqual([]);
      fixture.destroy();
      TestBed.resetTestingModule();
    }
  }));

  it('changes to another camera or microphone, and lets go of the first', fakeAsync(() => {
    open();
    click('Turn on camera and microphone');
    const [camera] = Array.from(page.querySelectorAll('select'));
    expect(camera.selectedOptions[0].textContent).toBe('Webcam');
    camera.value = 'camera-2';
    camera.dispatchEvent(new Event('change'));
    wait();
    const second = page.querySelectorAll('select')[1];
    second.value = 'microphone-2';
    second.dispatchEvent(new Event('change'));
    wait();
    expect(media.opened).toEqual([{}, { cameraId: 'camera-2' }, { cameraId: 'camera-2', microphoneId: 'microphone-2' }]);
    expect(media.tracksOn).toBe(2);
    fixture.destroy();
  }));

  const pickers = () => Array.from(page.querySelectorAll('select'));
  const shown = () => pickers().map((picker) => picker.selectedOptions[0]?.textContent);
  const choose = (picker: HTMLSelectElement, id: string) => {
    picker.value = id;
    picker.dispatchEvent(new Event('change'));
    wait();
  };
  const lastOpened = () => media.opened[media.opened.length - 1];

  for (const place of ['in the check', 'on stage']) {
    it(`goes back to a camera that works when the chosen one will not open, ${place}`, fakeAsync(() => {
      open();
      click('Turn on camera and microphone');
      if (place === 'on stage') {
        choose(pickers()[0], 'camera-2');
        click('Go on stage');
        expect(pickers()).withContext('while the camera is on').toEqual([]);
        media.streams[1].getVideoTracks()[0].dispatchEvent(new Event('ended'));
        fixture.detectChanges();
        media.failNextWith = 'NotReadableError';
        click('Turn on camera and microphone');
      } else {
        media.failNextWith = 'NotReadableError';
        choose(pickers()[0], 'camera-2');
      }
      expect(problem()).toContain('Another program');
      expect(shown()).withContext('what the button would open').toEqual(['OBS Virtual Camera', 'Any microphone']);
      choose(pickers()[0], 'camera-1');
      expect(lastOpened().cameraId).toBe('camera-1');
      expect(problem()).toBe('');
      expect(media.tracksOn).toBe(2);
      fixture.destroy();
    }));
  }

  it('leaves the camera to the browser again when they choose any', fakeAsync(() => {
    open();
    click('Turn on camera and microphone');
    media.failNextWith = 'NotReadableError';
    choose(pickers()[0], 'camera-2');
    choose(pickers()[0], '');
    expect(lastOpened().cameraId).toBeFalsy();
    expect(shown()).toEqual(['Webcam', 'Headset']);
    fixture.destroy();
  }));

  it('forgets a chosen camera that was unplugged, and keeps the chosen microphone', fakeAsync(() => {
    open();
    click('Turn on camera and microphone');
    choose(pickers()[1], 'microphone-2');
    choose(pickers()[0], 'camera-2');
    media.available = { ...media.available, cameras: [{ id: 'camera-1', label: 'Webcam' }] };
    media.streams[2].getVideoTracks()[0].dispatchEvent(new Event('ended'));
    fixture.detectChanges();
    media.failNextWith = 'OverconstrainedError';
    click('Turn on camera and microphone');
    expect(problem()).toContain('No camera or microphone was found.');
    expect(shown()).toEqual(['Any camera', 'Desk microphone']);
    click('Turn on camera and microphone');
    expect(lastOpened()).toEqual({ cameraId: undefined, microphoneId: 'microphone-2' });
    expect(problem()).toBe('');
    fixture.destroy();
  }));

  it('sends the picture once, to the view, and the sound to the view and the host', fakeAsync(() => {
    open();
    goOnStage();
    expect(access.participants[0].status).toBe('on_stage');
    const [video] = media.streams[0].getVideoTracks();
    const [audio] = media.streams[0].getAudioTracks();
    expect(peers.links.length).toBe(2);
    expect([...linkTo('view').tracks]).toEqual([['audio', audio], ['video', video]]);
    expect([...linkTo('host').tracks]).toEqual([['audio', audio]]);
    expect(linkTo('host').options.receives).toEqual(['audio', 'video']);
    expect(linkTo('view').options.receives).toEqual([]);
    expect(peers.links.every((link) => link.options.offers && link.starts === 1)).toBeTrue();
    expect(access.signals.map(({ from, to }) => [from, to])).toEqual([['guest', 'host'], ['guest', 'view']]);
    fixture.destroy();
  }));

  it("hands each side's messages to the right connection", fakeAsync(() => {
    open();
    goOnStage();
    access.sendLiveSignalAsHost(5, { kind: 'answer', body: 'host' });
    access.createLiveGuestViewKey(5).subscribe((key) => access.sendLiveSignalAsView(key, { kind: 'answer', body: 'view' }));
    wait(1000);
    expect(linkTo('host').messages.map(({ body }) => body)).toEqual(['host']);
    expect(linkTo('view').messages.map(({ body }) => body)).toEqual(['view']);
    fixture.destroy();
  }));

  it("shows the host's picture, their own, and who else is on", fakeAsync(() => {
    open({
      participants: [{ id: 5, person_id: 1, status: 'invited' }, { name: 'Grace', status: 'on_stage' }],
    });
    goOnStage();
    expect(status()).toBe('Connecting to the host…');
    const picture = new MediaStream([fakeVideoTrack()]);
    linkTo('host').received.set(picture);
    linkTo('host').state.set('connected');
    fixture.detectChanges();
    expect(status()).toBe("The host can hear you, and isn't showing your picture yet.");
    connect();
    expect(status()).toBe("You're on. The host can see and hear you.");
    expect(page.textContent).toContain('On stage with you: Grace');
    const [host, own] = Array.from(page.querySelectorAll('video'));
    expect([host.srcObject, own.srcObject]).toEqual([picture, media.streams[0]]);
    expect([host.muted, own.muted]).toEqual([false, true]);
    fixture.destroy();
  }));

  it('mutes, and turns the camera off, without losing the connection', fakeAsync(() => {
    open();
    goOnStage();
    click('Mute');
    expect([enabled('audio'), enabled('video')]).toEqual([false, true]);
    expect(button('Mute')!.getAttribute('aria-pressed')).toBe('true');
    click('Camera off');
    expect(enabled('video')).toBeFalse();
    click('Mute');
    click('Camera off');
    expect([enabled('audio'), enabled('video')]).toEqual([true, true]);
    expect(peers.links.length).toBe(2);
    fixture.destroy();
  }));

  it('says when the connection drops, and when the network blocks it, with another try', fakeAsync(() => {
    open();
    goOnStage();
    connect();
    linkTo('view').state.set('reconnecting');
    fixture.detectChanges();
    expect(status()).toBe('The connection dropped. Reconnecting…');
    linkTo('view').state.set('failed');
    fixture.detectChanges();
    expect(problem()).toBe("Your network is blocking the connection. Try another network, such as your phone's.");
    click('Try again');
    expect(linkTo('view').retries).toBe(1);
    expect(linkTo('host').retries).toBe(0);
    expect(problem()).toBe('');
    fixture.destroy();
  }));

  for (const [name, message] of [
    ['NotAllowedError', 'Your browser is blocking the camera or microphone.'],
    ['NotFoundError', 'No camera or microphone was found.'],
    ['NotReadableError', 'Another program is using your camera or microphone.'],
  ]) {
    it(`says what to do after ${name}, and tries again`, fakeAsync(() => {
      open();
      media.failNextWith = name;
      click('Turn on camera and microphone');
      expect(problem()).toContain(message);
      expect(button('Go on stage')).toBeUndefined();
      click('Turn on camera and microphone');
      expect(problem()).toBe('');
      expect(button('Go on stage')).toBeDefined();
      fixture.destroy();
    }));
  }

  it('says when the camera is pulled out while on, and puts another in its place', fakeAsync(() => {
    open();
    goOnStage();
    media.streams[0].getVideoTracks()[0].dispatchEvent(new Event('ended'));
    fixture.detectChanges();
    expect(problem()).toContain('stopped working');
    expect(media.tracksOn).toBe(0);
    expect(linkTo('view').tracks.get('video')).toBeNull();
    click('Turn on camera and microphone');
    expect(linkTo('view').tracks.get('video')).toBe(media.streams[1].getVideoTracks()[0]);
    expect(peers.links.length).toBe(2);
    fixture.destroy();
  }));

  describe('lets go of the camera, the microphone and the connections', () => {
    const allOff = () => {
      expect(media.streams.length).toBeGreaterThan(0);
      expect(media.tracksOn).toBe(0);
      expect(peers.links.map((link) => link.state())).toEqual(['closed', 'closed']);
    };

    it('on Leave', fakeAsync(() => {
      open();
      goOnStage();
      expect(media.tracksOn).toBe(2);
      click('Leave');
      allOff();
      expect(access.participants[0].status).toBe('left');
      expect(left).toBe(1);
      fixture.destroy();
    }));

    it('on Leave, even when the server cannot be told, which it then says', fakeAsync(() => {
      open();
      goOnStage();
      // Not failNextWith: the goodbye to the host's page goes first, and would take it.
      const leave = spyOn(access, 'leaveLiveStage').and.returnValue(throwError(() => ({ status: 500 })));
      click('Leave');
      allOff();
      expect(left).toBe(0);
      expect(problem()).toContain('Press Leave again.');
      leave.and.callThrough();
      click('Leave');
      expect(left).toBe(1);
      fixture.destroy();
    }));

    it('when the host removes them', fakeAsync(() => {
      open();
      goOnStage();
      access.removeLiveParticipant(5);
      wait(1000);
      allOff();
      expect(left).toBe(1);
      fixture.destroy();
    }));

    it('when the session ends while they are connected', fakeAsync(() => {
      open();
      goOnStage();
      connect();
      wait(1000);
      access.endLiveSession(1);
      wait(5000);
      allOff();
      expect(left).toBe(1);
      fixture.destroy();
    }));

    it('when the page is closed', fakeAsync(() => {
      open();
      goOnStage();
      window.dispatchEvent(new Event('pagehide'));
      fixture.detectChanges();
      allOff();
      expect(button('Turn on camera and microphone')).withContext('if the browser brings it back').toBeDefined();
      fixture.destroy();
    }));

    it('when they go to another page of the site, which takes them off the stage', fakeAsync(() => {
      open();
      goOnStage();
      fixture.destroy();
      allOff();
      expect(access.participants[0].status).toBe('left');
    }));

    for (const works of [true, false]) {
      it(`when they go before Go on stage ${works ? 'is answered, which takes them off again' : 'fails'}`, fakeAsync(() => {
        open();
        click('Turn on camera and microphone');
        const answer = new Subject<never>();
        spyOn(access, 'enterLiveStage').and.returnValue(answer);
        click('Go on stage');
        fixture.destroy();
        const check = spyOn(access, 'getLiveParticipation').and.callThrough();
        if (works) {
          access.participants[0].status = 'on_stage';
          answer.next({ status: 'on_stage' } as never);
          answer.complete();
        } else {
          answer.error({ status: 500 });
        }
        tick(20_000);
        expect(access.participants[0].status).toBe(works ? 'left' : 'invited');
        expect(check).not.toHaveBeenCalled();
        expect(media.tracksOn).toBe(0);
        expect(peers.links).toEqual([]);
      }));
    }

    it('when they are gone before the browser has opened it', fakeAsync(() => {
      open();
      button('Turn on camera and microphone')!.click();
      fixture.destroy();
      tick();
      expect(media.streams.length).toBe(1);
      expect(media.tracksOn).toBe(0);
      expect(access.participants[0].status).withContext('only on stage does leaving the page say no').toBe('invited');
    }));
  });

  it('goes back on after a reload, without entering twice', fakeAsync(() => {
    open({ participants: [{ id: 5, person_id: 1, status: 'on_stage' }] });
    goOnStage();
    expect(peers.links.length).toBe(2);
    expect(access.calls).not.toContain('enterLiveStage');
    fixture.destroy();
  }));

  it('says why when the server refuses the stage or the connection', fakeAsync(() => {
    open();
    click('Turn on camera and microphone');
    access.failNextWith = { status: 409, error: { detail: "That can't be done from where this guest is now." } };
    click('Go on stage');
    expect(problem()).toContain("That can't be done");
    spyOn(access, 'getLiveIceServers').and.callFake(() => {
      access.failNextWith = { status: 500 };
      return MockLiveAccess.prototype.getLiveIceServers.call(access);
    });
    click('Go on stage');
    expect(problem()).toContain("The connection couldn't be started.");
    expect(peers.links).toEqual([]);
    fixture.destroy();
  }));

  it('ends when the server no longer knows them, or the session, and stays through any other failure', fakeAsync(() => {
    for (const status of [401, 404, 500]) {
      TestBed.resetTestingModule();
      open();
      goOnStage();
      spyOn(access, 'getLiveParticipation').and.returnValue(throwError(() => ({ status })));
      wait(5000);
      expect(left).withContext(`${status}`).toBe(status === 500 ? 0 : 1);
      expect(media.tracksOn).withContext(`${status}`).toBe(status === 500 ? 2 : 0);
      fixture.destroy();
    }
  }));

  it('goes when it is told to leave a session that is gone, or to connect to one', fakeAsync(() => {
    for (const method of ['leaveLiveStage', 'getLiveIceServers'] as const) {
      TestBed.resetTestingModule();
      open();
      click('Turn on camera and microphone');
      spyOn(access, method).and.returnValue(throwError(() => ({ status: 404 })));
      click(method === 'leaveLiveStage' ? 'Leave' : 'Go on stage');
      expect(left).withContext(method).toBe(1);
      expect(media.tracksOn).withContext(method).toBe(0);
      fixture.destroy();
    }
  }));

  it('says they could not be brought on when the server gives no reason', fakeAsync(() => {
    open();
    click('Turn on camera and microphone');
    access.failNextWith = { status: 500 };
    click('Go on stage');
    expect(problem()).toBe("You couldn't be brought on. Please try again.");
    fixture.destroy();
  }));

  it('fits a 320 px page with no sideways scrolling', fakeAsync(() => {
    open({ participants: [{ id: 5, person_id: 1, status: 'invited' }, { name: 'x'.repeat(200), status: 'on_stage' }] });
    page.style.width = '320px';
    click('Turn on camera and microphone');
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
    click('Go on stage');
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
    fixture.destroy();
  }));
});
