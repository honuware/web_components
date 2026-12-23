import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { FakePeerLinks, MockLiveAccess, fakeVideoTrack, provideHonuwareAccessMock } from '@honuware/ui/testing';

import { HONUWARE_PEER_LINKS } from '../connection/peer-link';
import { HwGuestViewComponent } from './guest-view.component';

describe('HwGuestViewComponent', () => {
  let access: MockLiveAccess;
  let peers: FakePeerLinks;
  let fixture: ComponentFixture<HwGuestViewComponent>;
  let page: HTMLElement;

  function open(viewKey?: string, failure: { status: number } | null = null): void {
    peers = new FakePeerLinks();
    TestBed.configureTestingModule({
      imports: [HwGuestViewComponent],
      providers: [
        provideHonuwareAccessMock({
          live: { sessions: [{ id: 1, status: 'live' }], participants: [{ id: 5, person_id: 1, status: 'on_stage' }] },
        }, (mocks) => (access = mocks.live)),
        { provide: HONUWARE_PEER_LINKS, useValue: peers },
      ],
    });
    let key = '';
    access.createLiveGuestViewKey(5).subscribe((made) => (key = made));
    access.failNextWith = failure;
    fixture = TestBed.createComponent(HwGuestViewComponent);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('viewKey', viewKey ?? key);
    fixture.detectChanges();
  }
  const video = () => page.querySelector('video');
  const wait = (milliseconds: number) => {
    tick(milliseconds);
    fixture.detectChanges();
  };

  it("shows the guest's picture and sound, and nothing else", fakeAsync(() => {
    open();
    const [link] = peers.links;
    expect([link.options.offers, link.options.sends, link.options.receives]).toEqual([false, [], ['audio', 'video']]);
    expect(link.starts).toBe(1);
    expect(page.textContent).toBe('');
    expect(video()).toBeNull();
    const picture = new MediaStream([fakeVideoTrack()]);
    link.received.set(picture);
    link.state.set('connected');
    fixture.detectChanges();
    expect(video()!.srcObject).toBe(picture);
    expect(video()!.controls).toBeFalse();
    expect(page.children.length).toBe(1);
    expect(page.textContent).toBe('');
    fixture.destroy();
    expect(link.state()).toBe('closed');
  }));

  it("takes its guest's messages, and answers through its own key", fakeAsync(() => {
    open();
    access.sendLiveSignalAsGuest(1, 'view', { kind: 'offer', body: 'hello' });
    wait(1000);
    expect(peers.links[0].messages.map(({ body }) => body)).toEqual(['hello']);
    peers.links[0].options.send({ kind: 'answer', body: 'hello back' });
    expect(access.signals.pop()).toEqual(jasmine.objectContaining({ from: 'view', to: 'guest', body: 'hello back' }));
    fixture.destroy();
  }));

  it('keeps the picture through a short drop, and shows nothing once it has failed', fakeAsync(() => {
    open();
    const [link] = peers.links;
    link.received.set(new MediaStream([fakeVideoTrack()]));
    link.state.set('reconnecting');
    fixture.detectChanges();
    expect(video()).not.toBeNull();
    link.state.set('failed');
    fixture.detectChanges();
    expect(page.innerHTML).not.toContain('video');
    expect(page.textContent).toBe('');
    fixture.destroy();
  }));

  it('hangs up when the guest is off and the key stops working', fakeAsync(() => {
    open();
    access.removeLiveParticipant(5);
    wait(1000);
    expect(peers.links[0].state()).toBe('closed');
    expect(page.textContent).toBe('');
    const asked = access.calls.length;
    wait(60_000);
    expect(access.calls.length).toBe(asked);
    fixture.destroy();
  }));

  it('shows nothing for a key that does not work, and tries again after any other failure', fakeAsync(() => {
    open('made-up');
    wait(60_000);
    expect(peers.links).toEqual([]);
    expect(page.textContent).toBe('');
    expect(access.calls.filter((call) => call === 'getLiveIceServersForView').length).toBe(1);
    fixture.destroy();

    TestBed.resetTestingModule();
    open(undefined, { status: 500 });
    expect(peers.links).toEqual([]);
    wait(5000);
    expect(peers.links.length).toBe(1);
    fixture.destroy();
  }));

  it('hangs up on one guest when given the key of another', fakeAsync(() => {
    open();
    let other = '';
    access.participants.push({ ...access.participants[0], id: 6, person_id: 2 });
    access.createLiveGuestViewKey(6).subscribe((made) => (other = made));
    fixture.componentRef.setInput('viewKey', other);
    fixture.detectChanges();
    expect(peers.links.map((link) => link.state())).toEqual(['closed', 'connecting']);
    fixture.destroy();
  }));

  it('hangs up when its page is closed', fakeAsync(() => {
    open();
    window.dispatchEvent(new Event('pagehide'));
    expect(peers.links[0].state()).toBe('closed');
    fixture.destroy();
  }));
});
