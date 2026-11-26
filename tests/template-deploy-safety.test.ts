import { upsertCustomValues } from '../src/template/deploy.js';

describe('custom value deployment safety', () => {
  it.each([undefined, {}, { customValues: null }, { customValues: [{}] },
    { customValues: [{ id: 'a', name: 'x', value: 'a' }, { id: 'b', name: 'x', value: 'b' }] },
    { customValues: [{ id: 'a', name: 'x', value: 'a' }, { id: 'a', name: 'y', value: 'b' }] },
  ])('stops on ambiguous upstream listing %#', async data => {
    const dispatch = jest.fn().mockResolvedValue({ data });
    await expect(upsertCustomValues({ dispatch } as any, 'fixture', { x: 'new' }, () => {})).rejects.toThrow('listing');
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
  it.each(['429', '503'])('does not replay a create after %s', async status => {
    const dispatch = jest.fn().mockResolvedValueOnce({ data: { customValues: [] } })
      .mockRejectedValue(new Error(`HTTP ${status}`));
    await expect(upsertCustomValues({ dispatch } as any, 'fixture', { x: 'new' }, () => {})).rejects.toThrow(status);
    expect(dispatch).toHaveBeenCalledTimes(2);
  });
});
