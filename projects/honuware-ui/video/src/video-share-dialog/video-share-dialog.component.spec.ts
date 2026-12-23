import { Clipboard } from '@angular/cdk/clipboard';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSelectHarness } from '@angular/material/select/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { CreatedVideoShareLink, ManagedVideo, VideoShareLink } from '@honuware/ui/access';
import { MockVideoAccess, provideHonuwareAccessMock } from '@honuware/ui/testing';
import { Subject, of } from 'rxjs';

import { HwVideoShareDialogComponent } from './video-share-dialog.component';

describe('HwVideoShareDialogComponent', () => {
  let access: MockVideoAccess;
  let clipboard: jasmine.SpyObj<Clipboard>;
  let fixture: ComponentFixture<HwVideoShareDialogComponent>;
  let page: HTMLElement;

  function open(
    options: { video?: Partial<ManagedVideo>; sharePage?: string; before?: () => void } = {},
  ): void {
    clipboard = jasmine.createSpyObj<Clipboard>('Clipboard', ['copy']);
    clipboard.copy.and.returnValue(true);
    TestBed.configureTestingModule({
      imports: [HwVideoShareDialogComponent, NoopAnimationsModule],
      providers: [
        provideHonuwareAccessMock({ video: { videos: [{ id: 7, title: 'Foot Locks', ...options.video }] } },
          (mocks) => (access = mocks.video)),
        { provide: Clipboard, useValue: clipboard },
        {
          provide: MAT_DIALOG_DATA,
          useFactory: () => ({ video: access.videos[0], sharePage: options.sharePage ?? '/videos/shared' }),
        },
      ],
    });
    options.before?.();
    fixture = TestBed.createComponent(HwVideoShareDialogComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();
  }

  const rows = () => Array.from(page.querySelectorAll('.share-dialog__links li'));
  const button = (name: string) =>
    Array.from(page.querySelectorAll('button')).find((candidate) => candidate.textContent!.trim() === name)!;
  const click = (name: string) => {
    button(name).click();
    fixture.detectChanges();
  };
  // A browser takes the focus from a disabled button only when it next draws the page.
  const drawn = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));
  const address = () => page.querySelector<HTMLInputElement>('input[readonly]');

  it('offers 7 days, 30 days, 1 year and Always, starting at 30 days', async () => {
    open();
    const select = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatSelectHarness);
    expect(page.querySelector('mat-label')!.textContent).toBe('Link works for');
    expect(await select.getValueText()).toBe('30 days');
    await select.open();
    expect(await Promise.all((await select.getOptions()).map((option) => option.getText())))
      .toEqual(['7 days', '30 days', '1 year', 'Always']);
  });

  it('makes a link for the days chosen', async () => {
    open();
    const create = spyOn(access, 'createVideoShareLink').and.callThrough();
    click('Create link');
    const select = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatSelectHarness);
    for (const label of ['7 days', '1 year', 'Always']) {
      await select.clickOptions({ text: label });
      click('Create link');
    }
    expect(create.calls.allArgs()).toEqual([[7, 30], [7, 7], [7, 365], [7, 0]]);
    expect(rows().length).toBe(4);
    expect(rows().map((row) => row.textContent).filter((text) => text!.includes('Always works')).length).toBe(1);
  });

  it("shows the new link's address on the site's own page, and copies it", () => {
    open({ sharePage: '/shared/' });
    expect(address()).toBeNull();
    click('Create link');
    expect(address()!.value).toBe(`${window.location.origin}/shared/mock_token-1`);
    click('Copy link');
    expect(clipboard.copy).toHaveBeenCalledOnceWith(`${window.location.origin}/shared/mock_token-1`);
    expect(page.textContent).toContain('Copied.');
  });

  it('goes to the new address, with all of it selected', async () => {
    open();
    document.body.appendChild(page);
    click('Create link');
    await fixture.whenStable();
    expect(document.activeElement).toBe(address());
    expect(address()!.selectionEnd! - address()!.selectionStart!).toBe(address()!.value.length);
  });

  it('says so when it cannot copy', () => {
    open();
    clipboard.copy.and.returnValue(false);
    click('Create link');
    click('Copy link');
    expect(page.textContent).toContain("It couldn't be copied.");
  });

  it('shows an address only when it is made, and keeps it nowhere', () => {
    const stored = JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
    open();
    click('Create link');
    expect(address()).not.toBeNull();
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).toBe(stored);
    fixture.destroy();

    fixture = TestBed.createComponent(HwVideoShareDialogComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(address()).toBeNull();
    expect(page.innerHTML).not.toContain('mock_token');
  });

  it('lists the links that work with when they end, and no others', () => {
    open({
      before: () => {
        TestBed.inject(MAT_DIALOG_DATA);
        const day = 24 * 60 * 60 * 1_000_000;
        const far = Date.UTC(2099, 5, 15, 20) * 1000;
        const link = { video_id: 7, revoked_at: null, created_by_person_id: 1, created_at: Date.UTC(2026, 0, 5, 20) * 1000 };
        spyOn(access, 'listVideoShareLinks').and.returnValue(of([
          { ...link, id: 1, expires_at: far },
          { ...link, id: 2, expires_at: null },
          { ...link, id: 3, expires_at: Date.now() * 1000 - day },
          { ...link, id: 4, expires_at: null, revoked_at: far },
        ]));
      },
    });
    const texts = rows().map((row) => row.querySelector('.share-dialog__link')!.textContent);
    expect(texts.length).toBe(2);
    expect(texts[0]).toContain('Works until Jun 15, 2099');
    expect(texts[0]).toContain('Made Jan 5, 2026');
    expect(texts[1]).toContain('Always works');
  });

  it('turns a link off, and takes its address away with it', () => {
    open();
    click('Create link');
    click('Turn off');
    expect(page.textContent).toContain('No share links are on.');
    expect(page.textContent).toContain('The link is turned off.');
    expect(address()).toBeNull();
  });

  describe('when Turn off takes a while', () => {
    let answer: Subject<void>;
    let revoke: jasmine.Spy;

    beforeEach(async () => {
      open({ before: () => {
        TestBed.inject(MAT_DIALOG_DATA);
        access.createVideoShareLink(7, 30).subscribe();
        access.createVideoShareLink(7, 30).subscribe();
      } });
      document.body.appendChild(page);
      answer = new Subject<void>();
      revoke = spyOn(access, 'revokeVideoShareLink').and.returnValue(answer);
      button('Turn off').focus();
      click('Turn off');
      await drawn();
    });

    it('keeps the focus while it waits, and goes to Create link once the row is gone', async () => {
      expect(document.activeElement).toBe(button('Turn off'));
      click('Turn off');
      expect(revoke).toHaveBeenCalledTimes(1);

      let left: VideoShareLink[] = [];
      access.listVideoShareLinks(7).subscribe((links) => (left = links.slice(1)));
      const links = new Subject<VideoShareLink[]>();
      spyOn(access, 'listVideoShareLinks').and.returnValue(links);
      const row = rows()[0];
      answer.next();
      fixture.detectChanges();
      links.next(left);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(row.isConnected).toBeFalse();
      expect(rows().length).toBe(1);
      expect(document.activeElement).toBe(button('Create link'));
    });

    it('leaves the focus where it is when it fails', async () => {
      answer.error({ status: 500 });
      fixture.detectChanges();
      await fixture.whenStable();
      expect(page.querySelector('[role=alert]')!.textContent).toContain("couldn't be turned off");
      expect(document.activeElement).toBe(button('Turn off'));
    });
  });

  it('leaves the list as the server has it when something fails', () => {
    open();
    click('Create link');
    access.failNextWith = { status: 500 };
    click('Turn off');
    expect(rows().length).toBe(1);
    expect(page.querySelector('[role=alert]')!.textContent).toContain("couldn't be turned off, so it still works");
    access.failNextWith = { status: 500 };
    click('Create link');
    expect(rows().length).toBe(1);
    expect(page.querySelector('[role=alert]')!.textContent).toContain("couldn't be created");
  });

  it('offers another try when the links could not be loaded', () => {
    open({ before: () => {
      TestBed.inject(MAT_DIALOG_DATA);
      access.failNextWith = { status: 500 };
    } });
    expect(page.textContent).toContain("The share links couldn't be loaded.");
    click('Try again');
    expect(page.textContent).toContain('No share links are on.');
  });

  it('drops the token when the dialog closes before it comes', () => {
    open();
    const slow = new Subject<CreatedVideoShareLink>();
    spyOn(access, 'createVideoShareLink').and.returnValue(slow);
    click('Create link');
    expect(button('Create link').getAttribute('aria-disabled')).toBe('true');
    fixture.destroy();
    expect(slow.observed).toBeFalse();
  });

  it('says when a link would not open the video', () => {
    const cases: [Partial<ManagedVideo>, boolean][] = [
      [{ status: 'ready', visibility: 'link' }, false],
      [{ status: 'ready', visibility: 'permission' }, false],
      [{ status: 'ready', visibility: 'private' }, true],
      [{ status: 'draft', visibility: 'link' }, true],
    ];
    for (const [video, warned] of cases) {
      TestBed.resetTestingModule();
      open({ video });
      expect(page.querySelector('[role=note]') !== null).withContext(JSON.stringify(video)).toBe(warned);
    }
  });

  it('fits a 320 px page with no sideways scrolling', () => {
    open({ video: { title: 'x'.repeat(200), status: 'draft' } });
    // What a dialog is given there: the window less 16 px each side.
    page.style.width = '288px';
    click('Create link');
    // A theme places the select's arrow, and this page has none.
    page.querySelectorAll('.mat-mdc-select-arrow').forEach((arrow) => arrow.remove());
    expect(page.scrollWidth).toBeLessThanOrEqual(288);
  });
});
