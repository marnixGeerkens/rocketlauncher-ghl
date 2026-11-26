import { buildScheduleTrigger, type ScheduleSpec } from '../src/tier2/super-agents.js';

// The schedule trigger shape is byte-captured from GHL's Agent Studio (2026-07-22). If this drifts,
// scheduled Super Agents silently won't fire — so pin the exact wire format here.
describe('buildScheduleTrigger', () => {
  const cases: Array<{ name: string; spec: ScheduleSpec }> = [
    { name: 'once', spec: { mode: 'once', startDate: '2026-08-01', startTime: '09:00', timezone: 'Europe/Brussels' } },
    {
      name: 'interval',
      spec: { mode: 'interval', intervalValue: 1, intervalUnit: 'day', specifyDaysOfWeek: false, startDate: '2026-08-01', startTime: '08:00', endCondition: { type: 'never' }, timezone: 'UTC' },
    },
    { name: 'cron', spec: { mode: 'cron', cronExpression: '0 9 * * 1-5', timezone: 'Europe/Brussels' } },
  ];

  for (const c of cases) {
    it(`wraps a ${c.name} schedule in the captured trigger envelope`, () => {
      const t = buildScheduleTrigger(c.spec);
      expect(t.type).toBe('schedule');
      expect(t.name).toBe('Schedule');
      expect(t.enabled).toBe(true);
      expect(t.config).toEqual({ schedule: c.spec });
      expect(t.triggerMessage).toMatch(/\{\{run_time\}\}/);
    });
  }
});
