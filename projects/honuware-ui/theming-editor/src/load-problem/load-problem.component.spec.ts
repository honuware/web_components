import { TestBed } from '@angular/core/testing';

import { LoadProblem } from '../theme-errors';
import { LoadProblemComponent } from './load-problem.component';

describe('LoadProblemComponent', () => {
  function render(problem: LoadProblem) {
    const fixture = TestBed.createComponent(LoadProblemComponent);
    fixture.componentRef.setInput('problem', problem);
    fixture.componentRef.setInput('what', 'The fonts');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, text: element.textContent!, button: element.querySelector('button') };
  }

  it('says what failed and offers another try', () => {
    const { fixture, text, button } = render('failed');
    expect(text).toContain("The fonts couldn't be loaded.");
    const retry = jasmine.createSpy('retry');
    fixture.componentInstance.retry.subscribe(retry);
    button!.click();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('asks someone signed out to sign in, and offers another try', () => {
    const { text, button } = render('signed-out');
    expect(text).toContain('Sign in');
    expect(button).not.toBeNull();
  });

  it("tells a member it isn't theirs to change; trying again wouldn't help", () => {
    const { text, button } = render('not-allowed');
    expect(text).toContain('Only an administrator');
    expect(button).toBeNull();
  });
});
