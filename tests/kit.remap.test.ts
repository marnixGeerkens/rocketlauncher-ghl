import { collectIds, makeRemapper, remapIds, unresolvedRefs, type IdMap } from '../src/kit/remap.js';

const map: IdMap = new Map([
  ['PIPELINE_OLD_0000001', 'PIPELINE_NEW_0000001'],
  ['8a760d35-8d43-4e84-a1a2-da1cd12905ce', 'NEWSTAGE-0000-0000-0000-000000000001'],
  ['@@LOCATION_ID@@', 'TARGETLOC00000000001'],
  ['short', 'nope'],
]);

describe('kit remap: ids', () => {
  it('replaces whole values, substrings (urls / merge tags) and object keys', () => {
    const wf = {
      steps: [
        { type: 'create_opportunity', attributes: { pipelineId: 'PIPELINE_OLD_0000001', stageId: '8a760d35-8d43-4e84-a1a2-da1cd12905ce' } },
        { type: 'webhook', attributes: { url: 'https://app/v2/location/@@LOCATION_ID@@/pipelines/PIPELINE_OLD_0000001?x=1' } },
      ],
      byPipeline: { PIPELINE_OLD_0000001: ['a', 'PIPELINE_OLD_0000001'] },
    };
    const out = remapIds(wf, map);
    expect(out.steps[0].attributes).toEqual({ pipelineId: 'PIPELINE_NEW_0000001', stageId: 'NEWSTAGE-0000-0000-0000-000000000001' });
    expect(out.steps[1].attributes.url).toBe('https://app/v2/location/TARGETLOC00000000001/pipelines/PIPELINE_NEW_0000001?x=1');
    expect(out.byPipeline).toEqual({ PIPELINE_NEW_0000001: ['a', 'PIPELINE_NEW_0000001'] });
  });

  it('does not mutate its input and never remaps short strings', () => {
    const input = { a: 'short', b: 'PIPELINE_OLD_0000001' };
    const copy = JSON.stringify(input);
    const out = makeRemapper(map)(input);
    expect(JSON.stringify(input)).toBe(copy);
    expect(out).toEqual({ a: 'short', b: 'PIPELINE_NEW_0000001' });
  });

  it('prefers the longest id when ids overlap', () => {
    const m: IdMap = new Map([['ABCDEFGHIJKL', 'X'], ['ABCDEFGHIJKLMNOP', 'Y']]);
    expect(remapIds('ABCDEFGHIJKLMNOP and ABCDEFGHIJKL', m)).toBe('Y and X');
  });

  it('empty map is a no-op', () => {
    const v = { a: ['b'] };
    expect(remapIds(v, new Map())).toBe(v);
  });

  it('unresolvedRefs lists source ids that still have no mapping', () => {
    const value = { a: 'FORM_SOURCE_000000001', b: ['PIPELINE_OLD_0000001', 'see FORM_SOURCE_000000001 and CAL_SOURCE_00000000002'] };
    const src = ['PIPELINE_OLD_0000001', 'FORM_SOURCE_000000001', 'CAL_SOURCE_00000000002', 'NOT_REFERENCED_0000000'];
    expect(unresolvedRefs(value, src, map).sort()).toEqual(['CAL_SOURCE_00000000002', 'FORM_SOURCE_000000001']);
  });

  it('collectIds gathers id/_id values deeply', () => {
    const ids = collectIds({ id: 'AAAAAAAAAAAA1', stages: [{ id: 'BBBBBBBBBBBB2' }], x: { _id: 'CCCCCCCCCCCC3' }, short: { id: 'a' } });
    expect([...ids].sort()).toEqual(['AAAAAAAAAAAA1', 'BBBBBBBBBBBB2', 'CCCCCCCCCCCC3']);
  });
});
