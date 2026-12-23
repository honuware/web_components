import { sizeIn, typedSize } from './font-size';

describe('font-size', () => {
  it('turns a size into another unit: 1rem is 16px is 12pt', () => {
    expect(sizeIn('px', '1.125rem')).toBe('18');
    expect(sizeIn('pt', '16px')).toBe('12');
    expect(sizeIn('rem', '9pt')).toBe('0.75');
    expect(sizeIn('px', '.5rem')).toBe('8');
    expect(sizeIn('px', '0')).toBe('0');
  });

  it('is null for a size it cannot turn', () => {
    for (const size of ['', '2em', '10%', '1.', 'big']) expect(sizeIn('px', size)).withContext(size).toBeNull();
  });

  it('takes a bare number in the unit shown, and a whole size as typed', () => {
    expect(typedSize('px', ' 18 ')).toBe('18px');
    expect(typedSize('px', '.5')).toBe('.5px');
    expect(typedSize('px', '1.5rem')).toBe('1.5rem');
    expect(typedSize('px', '')).toBe('');
  });
});
