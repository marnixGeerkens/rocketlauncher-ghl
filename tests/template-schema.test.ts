import { validateClientValues, loadSchema } from '../src/template/schema';
import { sanitizeValue } from '../src/template/deploy';

const schema = loadSchema();

/** Minimal schema-valid record built straight from the contract. */
function validRecord(): Record<string, string> {
  const v: Record<string, string> = {};
  const filler = (len: number, word = 'renovatie ') => word.repeat(Math.ceil(len / word.length)).slice(0, len);
  for (const key of schema.required) {
    const p = schema.properties[key];
    if (p.const) { v[key] = p.const; continue; }
    switch (key) {
      case 'phone': v[key] = '+32 470 12 34 56'; break;
      case 'phone_href': v[key] = '+32470123456'; break;
      case 'email': v[key] = 'info@voorbeeld.be'; break;
      case 'address_postcode': v[key] = '3500'; break;
      case 'btw_number': v[key] = 'BE 0123.456.789'; break;
      case 'years_experience': v[key] = '15'; break;
      default:
        if (p.pattern === '^https://') { v[key] = 'https://voorbeeld.be/x'; break; }
        if (p.pattern === '^#[0-9a-fA-F]{6}$') { v[key] = '#1f3a5f'; break; }
        v[key] = filler(Math.max(p.minLength ?? 5, 5));
    }
  }
  return v;
}

describe('template custom-value contract', () => {
  it('accepts a record built from the schema itself', () => {
    expect(validateClientValues(validRecord(), schema)).toEqual([]);
  });

  it('rejects a missing required field, a bad pattern and an unknown field', () => {
    const v = validRecord();
    delete v.business_name;
    v.phone = '0470 12 34 56'; // no +32 prefix
    v.not_a_field = 'x';
    const errors = validateClientValues(v, schema);
    expect(errors).toEqual(expect.arrayContaining([
      'missing required field: business_name',
      expect.stringContaining('phone: does not match'),
      'unknown field: not_a_field',
    ]));
  });

  it('sanitizeValue removes the raw newlines that break GHL page rendering', () => {
    expect(sanitizeValue('een\n\ntwee\ndrie')).toBe('een<br><br>twee<br>drie');
    expect(sanitizeValue('regel\r\n\r\nvolgende')).toBe('regel<br><br>volgende');
    expect(sanitizeValue('geen breaks')).toBe('geen breaks');
    expect(sanitizeValue(sanitizeValue('een\n\ntwee'))).toBe('een<br><br>twee'); // idempotent
  });
});
