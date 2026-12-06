import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DeveloperToolBannerComponent } from './developer-tool-banner.component';

@Component({
  standalone: true,
  imports: [DeveloperToolBannerComponent],
  template: `<hw-developer-tool-banner>Day-to-day work belongs in Manage Products.</hw-developer-tool-banner>`,
})
class HostWithExtraSentence {}

// The words, without the icon (Angular drops the whitespace between the icon's
// span and the text's, so the two are read apart).
function bannerText(fixture: ComponentFixture<unknown>): string {
  const text: HTMLElement = fixture.nativeElement.querySelector('.developer-tool-banner__text');
  return (text.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('DeveloperToolBannerComponent', () => {
  it('warns that the page edits the raw data with no undo', () => {
    const fixture = TestBed.createComponent(DeveloperToolBannerComponent);
    fixture.detectChanges();

    expect(bannerText(fixture)).toBe('Developer tool: this edits the raw data, with no undo.');
    const banner: HTMLElement = fixture.nativeElement.querySelector('[data-test="developer-tool-banner"]');
    expect(banner.getAttribute('role')).toBe('note');
    expect(banner.querySelector('strong')?.textContent).toBe('Developer tool:');
    const icon: HTMLElement = banner.querySelector('.developer-tool-banner__icon')!;
    expect(icon.textContent).toBe('⚠');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
  });

  it("adds the app's own sentence after the message", () => {
    const fixture = TestBed.createComponent(HostWithExtraSentence);
    fixture.detectChanges();

    expect(bannerText(fixture)).toBe(
      'Developer tool: this edits the raw data, with no undo. Day-to-day work belongs in Manage Products.',
    );
  });

  it('takes its own lead-in and message', () => {
    const fixture = TestBed.createComponent(DeveloperToolBannerComponent);
    fixture.componentRef.setInput('title', 'Careful:');
    fixture.componentRef.setInput('message', 'changes here are live.');
    fixture.detectChanges();

    expect(bannerText(fixture)).toBe('Careful: changes here are live.');
  });
});
