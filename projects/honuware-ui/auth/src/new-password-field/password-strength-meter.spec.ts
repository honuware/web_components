import { PasswordScorer, PasswordStrengthMeter } from './password-strength-meter';

describe('PasswordStrengthMeter', () => {
  // The real word lists, once for all of these.
  describe('with zxcvbn', () => {
    let score: PasswordScorer;

    beforeAll(async () => {
      score = await new PasswordStrengthMeter().load();
    });

    it('calls short and common passwords weak, and a few random words strong', () => {
      expect(score('short', [])).toBe('Weak');
      expect(score('passwordpassword', [])).toBe('Weak');
      expect(score('copper lantern walks seven rivers', [])).toBe('Strong');
    });

    it('has words for what is in between', () => {
      const words = ['tulip7', 'tulip74', 'tulip74q', 'tulip74qz', 'tulip74qzv', 'tulip74qzvk', 'tulip74qzvkw']
        .map((password) => score(password, []));
      expect(words).toContain('Fair');
      expect(words).toContain('Good');
    });

    it("counts somebody's own name for little", () => {
      expect(score('Oluwaseyiadebayo', [])).not.toBe('Weak');
      expect(score('Oluwaseyiadebayo', ['', 'Oluwaseyi', 'Adebayo'])).toBe('Weak');
    });

    it('scores only the first 100 characters', () => {
      const weak = 'a'.repeat(100);
      expect(score(weak, [])).toBe('Weak');
      expect(score(`${weak} copper lantern walks seven rivers`, [])).toBe('Weak');
    });
  });

  class CountingMeter extends PasswordStrengthMeter {
    fetches = 0;
    failures = 0;

    protected override fetchScorer(): Promise<PasswordScorer> {
      this.fetches++;
      return this.fetches <= this.failures
        ? Promise.reject(new Error('offline'))
        : Promise.resolve(() => 'Good');
    }
  }

  it('fetches once, however often it is asked', async () => {
    const meter = new CountingMeter();
    const [first, second] = await Promise.all([meter.load(), meter.load()]);
    expect(second).toBe(first);
    expect(await meter.load()).toBe(first);
    expect(meter.fetches).toBe(1);
  });

  it('tries again after a failure', async () => {
    const meter = new CountingMeter();
    meter.failures = 1;
    await expectAsync(meter.load()).toBeRejected();
    expect((await meter.load())('anything', [])).toBe('Good');
    expect(meter.fetches).toBe(2);
  });
});
