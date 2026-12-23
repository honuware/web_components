import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ErrorTypes, HONUWARE_AUTH_ACCESS, HONUWARE_LIVE_ACCESS, LiveHttpAccess } from '@honuware/ui/access';
import { ErrorInterceptor } from '@honuware/ui/auth';
import { MockLiveAccess, MockLiveAccessOptions, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Subject } from 'rxjs';

import { HwRaiseHandComponent } from './raise-hand.component';

describe('HwRaiseHandComponent', () => {
  let access: MockLiveAccess;
  let fixture: ComponentFixture<HwRaiseHandComponent>;
  let page: HTMLElement;
  let invited: number;

  function open(options: MockLiveAccessOptions = {}): void {
    TestBed.configureTestingModule({
      imports: [HwRaiseHandComponent],
      providers: [provideHonuwareAccessMock(
        { live: { sessions: [{ id: 1, status: 'live' }], ...options } }, (mocks) => (access = mocks.live))],
    });
    fixture = TestBed.createComponent(HwRaiseHandComponent);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('sessionId', 1);
    invited = 0;
    fixture.componentInstance.invited.subscribe(() => invited++);
    fixture.detectChanges();
  }

  const button = (name: string) =>
    Array.from(page.querySelectorAll('button')).find((one) => one.textContent!.trim() === name);
  const click = (name: string) => {
    button(name)!.click();
    fixture.detectChanges();
  };
  const boxes = () => Array.from(page.querySelectorAll<HTMLInputElement>('input[type=checkbox]'));
  const tickAll = () => {
    boxes().filter((box) => !box.checked).forEach((box) => box.click());
    fixture.detectChanges();
  };
  const problem = () => page.querySelector('[role=alert]')?.textContent ?? '';
  const status = () => page.querySelector('[role=status]')!.textContent!.trim();
  const own = () => access.participants[access.participants.length - 1];
  const wait = (milliseconds: number) => {
    tick(milliseconds);
    fixture.detectChanges();
  };

  it("asks for consent in the site's words, waits for the host, and says when they are brought on", fakeAsync(() => {
    open({ consent: { text: 'We stream to everyone.' } });
    click('Ask to join');
    expect(page.textContent).toContain('We stream to everyone.');
    expect(boxes().map((box) => box.closest('mat-checkbox')!.textContent!.trim()))
      .toEqual(['I agree to being recorded', 'I agree to being shown', 'I am 18 or older']);
    expect(access.participants).toEqual([]);
    tickAll();
    click('Agree and ask to join');
    expect(status()).toBe('Waiting for the host');
    expect(own().status).toBe('requested');
    wait(5000);
    expect(invited).toBe(0);
    access.inviteLiveParticipant(own().id);
    wait(5000);
    expect(invited).toBe(1);
    wait(60_000);
    expect(invited).toBe(1);
    fixture.destroy();
  }));

  it('sends nothing until every box is ticked, and asks about age only when the site does', fakeAsync(() => {
    open({ consent: { asks_to_confirm_adult: false } });
    click('Ask to join');
    expect(boxes().length).toBe(2);
    boxes()[0].click();
    fixture.detectChanges();
    click('Agree and ask to join');
    expect(problem()).toBe('To ask to join, tick every box.');
    expect(access.calls).not.toContain('requestToJoinLive');
    tickAll();
    click('Agree and ask to join');
    expect(own().confirmed_adult).toBeFalse();
    fixture.destroy();
  }));

  it('goes back on Cancel, with the boxes empty the next time', fakeAsync(() => {
    open();
    click('Ask to join');
    tickAll();
    click('Cancel');
    expect(boxes()).toEqual([]);
    click('Ask to join');
    expect(boxes().some((box) => box.checked)).toBeFalse();
    fixture.destroy();
  }));

  it('shows the new wording, unticked, when it changed while they read', fakeAsync(() => {
    open();
    click('Ask to join');
    tickAll();
    access.consent = { ...access.consent, text: 'New words.', version: 'v2' };
    click('Agree and ask to join');
    expect(problem()).toContain('What you agree to has changed.');
    expect(page.textContent).toContain('New words.');
    expect(boxes().some((box) => box.checked)).toBeFalse();
    tickAll();
    click('Agree and ask to join');
    expect(own().consent_version).toBe('v2');
    fixture.destroy();
  }));

  it('takes a request back', fakeAsync(() => {
    open({ participants: [{ person_id: 1 }] });
    expect(status()).toBe('Waiting for the host');
    access.failNextWith = { status: 500 };
    click('Cancel');
    expect(problem()).toContain("couldn't be taken back");
    expect(status()).toBe('Waiting for the host');
    click('Cancel');
    expect(own().status).toBe('left');
    expect(button('Ask to join')).toBeDefined();
    fixture.destroy();
  }));

  it('says when the host declined, and they may ask again', fakeAsync(() => {
    open({ participants: [{ person_id: 1 }] });
    access.declineLiveParticipant(own().id);
    wait(5000);
    expect(status()).toBe("The host can't bring you on right now.");
    expect(button('Ask to join')).toBeDefined();
    fixture.destroy();
  }));

  it('offers nothing to somebody who was removed, or is signed out, or where there is no session', () => {
    open({ participants: [{ person_id: 1, status: 'removed' }] });
    expect(status()).toBe('The host has closed this session to you.');
    expect(button('Ask to join')).toBeUndefined();

    TestBed.resetTestingModule();
    open({ person: null });
    expect(status()).toBe('Sign in to ask to join on camera.');
    expect(button('Ask to join')).toBeUndefined();

    TestBed.resetTestingModule();
    open({ sessions: [] });
    expect(page.textContent!.trim()).toBe('');
  });

  it('says so at once for somebody the host already has', fakeAsync(() => {
    open({ participants: [{ person_id: 1, status: 'on_stage' }] });
    expect(invited).toBe(1);
    fixture.destroy();
  }));

  it('keeps the boxes ticked when the request could not be sent', fakeAsync(() => {
    open();
    click('Ask to join');
    tickAll();
    access.failNextWith = { status: 500 };
    click('Agree and ask to join');
    expect(problem()).toContain("couldn't be sent");
    expect(boxes().every((box) => box.checked)).toBeTrue();
    fixture.destroy();
  }));

  it('moves the keyboard focus along with what it shows', fakeAsync(() => {
    open();
    document.body.appendChild(page);
    click('Ask to join');
    tick();
    expect(document.activeElement).toBe(page.querySelector('[role=group]'));
    tickAll();
    click('Agree and ask to join');
    tick();
    expect(document.activeElement).toBe(button('Cancel')!);
    click('Cancel');
    tick();
    expect(document.activeElement).toBe(button('Ask to join')!);
    fixture.destroy();
  }));

  it('says when joining is not available, and goes when the session does', fakeAsync(() => {
    open({ participants: [{ person_id: 1 }] });
    access.sessions = [];
    access.participants = [];
    wait(5000);
    expect(page.textContent!.trim()).toBe('');
    fixture.destroy();

    const failing = TestBed.createComponent(HwRaiseHandComponent);
    failing.componentRef.setInput('sessionId', 1);
    access.failNextWith = { status: 500 };
    failing.detectChanges();
    expect(failing.nativeElement.querySelector('[role=alert]').textContent).toBe("Joining isn't available right now.");
    failing.destroy();
  }));

  it('goes on asking after a failed first check, and offers to join once there is an answer', fakeAsync(() => {
    open();
    fixture.destroy();
    fixture = TestBed.createComponent(HwRaiseHandComponent);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('sessionId', 1);
    access.failNextWith = { status: 500 };
    fixture.detectChanges();
    expect(problem()).toBe("Joining isn't available right now.");
    access.failNextWith = { status: 500 };
    wait(15_000);
    expect(problem()).withContext('failed again').toBe("Joining isn't available right now.");
    wait(15_000);
    expect(problem()).toBe('');
    expect(button('Ask to join')).toBeDefined();
    const asked = access.calls.length;
    wait(60_000);
    expect(access.calls.length).withContext('once answered').toBe(asked);
    fixture.destroy();
  }));

  for (const [name, method] of [['Agree and ask to join', 'requestToJoinLive'], ['Cancel', 'cancelJoiningLive']] as const) {
    for (const works of [true, false]) {
      it(`asks nothing more when they leave the page before ${name} ${works ? 'is answered' : 'fails'}`, fakeAsync(() => {
        open(method === 'cancelJoiningLive' ? { participants: [{ person_id: 1 }] } : {});
        if (method === 'requestToJoinLive') {
          click('Ask to join');
          tickAll();
        }
        const answer = new Subject<never>();
        spyOn(access, method).and.returnValue(answer);
        click(name);
        fixture.destroy();
        const check = spyOn(access, 'getLiveParticipation').and.callThrough();
        if (works) {
          answer.next({ status: 'requested' } as never);
          answer.complete();
        } else {
          answer.error({ status: 500 });
        }
        tick(20_000);
        expect(check).not.toHaveBeenCalled();
      }));
    }
  }

  it('leaves a visitor who is not signed in on the page, in a site that sends lost sessions to Log In', () => {
    const router = jasmine.createSpyObj<Router>('Router', ['navigate'], { url: '/live/1' });
    TestBed.configureTestingModule({
      imports: [HwRaiseHandComponent],
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useClass: ErrorInterceptor, multi: true },
        { provide: Router, useValue: router },
        { provide: HONUWARE_AUTH_ACCESS, useValue: {} },
        { provide: HONUWARE_LIVE_ACCESS, useExisting: LiveHttpAccess },
      ],
    });
    fixture = TestBed.createComponent(HwRaiseHandComponent);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('sessionId', 1);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    for (const url of ['/api/live_participation/1', '/api/remember']) {
      http.expectOne(url).flush(
        { type: ErrorTypes.NOT_AUTHENTICATED, title: 'Not signed in', status: 401, detail: 'Sign in first.' },
        { status: 401, statusText: 'Unauthorized' });
    }
    fixture.detectChanges();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(status()).toBe('Sign in to ask to join on camera.');
    http.verify();
  });

  it('fits a 320 px page with no sideways scrolling', () => {
    open({ consent: { text: 'x'.repeat(200) } });
    click('Ask to join');
    page.style.width = '320px';
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
  });
});
