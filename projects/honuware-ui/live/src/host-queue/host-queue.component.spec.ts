import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ConfirmDialogComponent } from '@honuware/ui/foundation';
import { MockLiveAccess, MockLiveAccessOptions, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Subject, of } from 'rxjs';

import { HwHostQueueComponent } from './host-queue.component';

describe('HwHostQueueComponent', () => {
  const MINUTE_US = 60_000_000;
  let access: MockLiveAccess;
  let fixture: ComponentFixture<HwHostQueueComponent>;
  let page: HTMLElement;

  function open(participants: MockLiveAccessOptions['participants'], options: MockLiveAccessOptions = {}): void {
    TestBed.configureTestingModule({
      imports: [HwHostQueueComponent],
      providers: [provideHonuwareAccessMock(
        { live: { sessions: [{ id: 1, status: 'live' }], participants, ...options } }, (mocks) => (access = mocks.live))],
    });
    fixture = TestBed.createComponent(HwHostQueueComponent);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('sessionId', 1);
    fixture.detectChanges();
  }

  const wait = (milliseconds = 0) => {
    tick(milliseconds);
    fixture.detectChanges();
  };
  const button = (label: string) => page.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  const click = (label: string) => {
    button(label).click();
    wait();
  };
  /** The names in one of the two lists. */
  const names = (list: 'Asking to join' | 'On stage') =>
    Array.from(page.querySelectorAll(`ul[aria-label="${list}"] .host-queue__name`)).map((one) => one.textContent);
  const alert = () => page.querySelector('[role=alert]')?.textContent ?? '';
  const status = () => page.querySelector('[role=status]')!.textContent;
  const confirmWith = (answer: boolean) =>
    spyOn(TestBed.inject(MatDialog), 'open').and.returnValue({ afterClosed: () => of(answer) } as never);

  it('lists who is asking and for how long, and who is on stage, with the limit', fakeAsync(() => {
    const now = Date.now() * 1000;
    open([
      { id: 1, name: 'Ada', requested_at: now - 3.5 * MINUTE_US },
      { id: 2, name: 'Bo', requested_at: now },
      { id: 3, name: 'Cy', status: 'on_stage' },
      { id: 4, name: 'Di', status: 'invited' },
      { id: 5, name: 'Ed', status: 'left' },
    ], { stageLimit: 3 });
    expect(names('Asking to join')).toEqual(['Ada', 'Bo']);
    expect(Array.from(page.querySelectorAll('.host-queue__state')).map((one) => one.textContent))
      .toEqual(['Waiting 3 minutes', 'Waiting less than a minute', 'On stage', 'Getting ready']);
    expect(names('On stage')).toEqual(['Cy', 'Di']);
    expect(page.textContent).toContain('On stage (2 of 3)');
    fixture.destroy();
  }));

  it('says when there is nobody, and shows who asks next', fakeAsync(() => {
    open([]);
    expect(page.textContent).toContain('Nobody is asking right now.');
    expect(page.textContent).toContain('Nobody is on stage.');
    access.person = { id: 9, name: 'Ada' };
    access.requestToJoinLive(1, {
      agrees_to_recording: true, agrees_to_being_shown: true, confirms_adult: true, consent_version: 'v1',
    }).subscribe();
    wait(5000);
    expect(names('Asking to join')).toEqual(['Ada']);
    fixture.destroy();
  }));

  it('brings on, declines and sends back, saying what it did', fakeAsync(() => {
    open([{ id: 1, name: 'Ada' }, { id: 2, name: 'Bo' }]);
    click('Bring on Ada');
    expect(names('On stage')).toEqual(['Ada']);
    expect(status()).toBe('Ada is getting ready to come on.');
    click('Decline Bo');
    expect(names('Asking to join')).toEqual([]);
    expect(status()).toBe('Bo was declined.');
    click('Back to watching: Ada');
    expect(names('On stage')).toEqual([]);
    expect(access.participants.map((one) => one.status)).toEqual(['left', 'declined']);
    fixture.destroy();
  }));

  it('removes only once the host has confirmed it', fakeAsync(() => {
    open([{ id: 1, name: 'Ada', status: 'on_stage' }]);
    const dialog = confirmWith(false);
    click('Remove Ada');
    expect(dialog.calls.mostRecent().args[0]).toBe(ConfirmDialogComponent);
    expect(access.participants[0].status).toBe('on_stage');
    dialog.and.returnValue({ afterClosed: () => of(true) } as never);
    click('Remove Ada');
    expect(access.participants[0].status).toBe('removed');
    expect(names('On stage')).toEqual([]);
    fixture.destroy();
  }));

  it('brings nobody on past the limit, and says why', fakeAsync(() => {
    open([{ id: 1, name: 'Ada' }, { id: 2, status: 'invited' }, { id: 3, status: 'on_stage' }]);
    expect(page.textContent).toContain('On stage (2 of 2)');
    expect(button('Bring on Ada').getAttribute('aria-disabled')).toBe('true');
    expect(page.querySelector(`#${button('Bring on Ada').getAttribute('aria-describedby')}`)!.textContent)
      .toContain('The stage is full.');
    click('Bring on Ada');
    expect(access.calls).not.toContain('inviteLiveParticipant');
    click('Back to watching: Guest 2');
    expect(button('Bring on Ada').getAttribute('aria-disabled')).not.toBe('true');
    fixture.destroy();
  }));

  describe('when an action fails', () => {
    const ACTIONS = ['Bring on Ada', 'Decline Ada', 'Back to watching: Bo', 'Remove Bo'];

    for (const action of ACTIONS) {
      it(`shows what the server says, after ${action}`, fakeAsync(() => {
        open([{ id: 1, name: 'Ada' }, { id: 2, name: 'Bo', status: 'on_stage' }]);
        confirmWith(true);
        access.failNextWith = { status: 500 };
        click(action);
        expect(alert()).toContain('Please try again.');
        expect(names('Asking to join')).toEqual(['Ada']);
        expect(names('On stage')).toEqual(['Bo']);
        expect(button(action).getAttribute('aria-disabled')).not.toBe('true');
        fixture.destroy();
      }));

      it(`shows what changed meanwhile, after ${action}`, fakeAsync(() => {
        open([{ id: 1, name: 'Ada' }, { id: 2, name: 'Bo', status: 'on_stage' }]);
        confirmWith(true);
        // Both have gone since the list was read, and this window doesn't know yet.
        access.participants.forEach((one) => (one.status = 'left'));
        access.failNextWith = { status: 409, error: { detail: 'They have left.' } };
        click(action);
        expect(alert()).toContain('They have left.');
        expect(names('Asking to join')).toEqual([]);
        expect(names('On stage')).toEqual([]);
        fixture.destroy();
      }));
    }
  });

  it('shows nothing as done before the server agrees, and drops a list from before it', fakeAsync(() => {
    open([{ id: 1, name: 'Ada' }]);
    const old = new Subject<never>();
    const list = spyOn(access, 'listLiveParticipants').and.returnValue(old);
    wait(5000);
    expect(old.observed).toBeTrue();
    const answer = new Subject<void>();
    spyOn(access, 'inviteLiveParticipant').and.returnValue(answer);
    click('Bring on Ada');
    expect(old.observed).toBeFalse();
    expect(names('Asking to join')).toEqual(['Ada']);
    expect(status()).toBe('');
    access.participants[0].status = 'invited';
    list.and.callThrough();
    answer.next();
    answer.complete();
    wait();
    expect(names('On stage')).toEqual(['Ada']);
    fixture.destroy();
  }));

  for (const works of [true, false]) {
    it(`asks nothing more when the host leaves the page before an action ${works ? 'is answered' : 'fails'}`, fakeAsync(() => {
      open([{ id: 1, name: 'Ada' }]);
      const answer = new Subject<void>();
      spyOn(access, 'inviteLiveParticipant').and.returnValue(answer);
      click('Bring on Ada');
      fixture.destroy();
      const list = spyOn(access, 'listLiveParticipants').and.callThrough();
      if (works) {
        answer.next();
        answer.complete();
      } else {
        answer.error({ status: 500 });
      }
      tick(20_000);
      expect(list).not.toHaveBeenCalled();
    }));
  }

  it('keeps the list when it cannot be read again, says so, and recovers', fakeAsync(() => {
    open([{ id: 1, name: 'Ada' }]);
    access.failNextWith = { status: 500 };
    wait(5000);
    expect(names('Asking to join')).toEqual(['Ada']);
    expect(alert()).toContain("couldn't be brought up to date");
    wait(5000);
    expect(alert()).toBe('');
    fixture.destroy();
  }));

  it("keeps the keyboard's place when the pressed button goes with its row", fakeAsync(() => {
    open([{ id: 1, name: 'Ada' }]);
    document.body.appendChild(page);
    button('Decline Ada').focus();
    click('Decline Ada');
    expect(document.activeElement!.textContent).toBe('Asking to join');
    fixture.destroy();
  }));

  it('says when the guests could not be loaded, and keeps trying', fakeAsync(() => {
    open([{ id: 1, name: 'Ada' }]);
    const again = TestBed.createComponent(HwHostQueueComponent);
    again.componentRef.setInput('sessionId', 1);
    access.failNextWith = { status: 500 };
    again.detectChanges();
    const text = () => (again.nativeElement as HTMLElement).textContent;
    expect(text()).toContain("The guests couldn't be loaded.");
    tick(5000);
    again.detectChanges();
    expect(text()).toContain('Ada');
    expect(text()).not.toContain("couldn't be loaded");
    again.destroy();
    fixture.destroy();
  }));

  it('shows the guests of another session when given one', fakeAsync(() => {
    open([{ id: 1, name: 'Ada' }, { id: 2, name: 'Bo', session_id: 2 }], { sessions: [{ id: 1 }, { id: 2 }] });
    fixture.componentRef.setInput('sessionId', 2);
    fixture.detectChanges();
    expect(names('Asking to join')).toEqual(['Bo']);
    fixture.destroy();
  }));

  it('fits a 320 px page with no sideways scrolling, whatever the name', fakeAsync(() => {
    open([{ id: 1, name: 'A'.repeat(80) }, { id: 2, name: 'B'.repeat(80), status: 'on_stage' }]);
    page.style.width = '320px';
    expect(page.scrollWidth).toBeLessThanOrEqual(320);
    fixture.destroy();
  }));
});
