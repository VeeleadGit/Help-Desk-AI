import { checkSetting, completeSetting, defaultSettings } from './settings';

describe('settings', () => {
  it('uses the defaults without an issue when nothing is stored', () => {
    expect(completeSetting('sla_targets', undefined)).toEqual({ value: defaultSettings().sla_targets, issues: [] });
    expect(completeSetting('reopening', undefined).value).toEqual({ requesterDays: 5 });
    expect(completeSetting('merge_settings', undefined)).toEqual({ value: { enabled: true, maxPerGroup: 10 }, issues: [] });
  });

  it('names damaged values and keeps the good parts (SLA-13)', () => {
    expect(completeSetting('sla_config', [1]).issues).toEqual(['*']);
    expect(completeSetting('sla_config', { workStart: '08:00', workEnd: '25:00', workingDays: ['Mon', 'Tuesday', 9], holidays: ['2027-02-30', '2027-05-01'] }))
      .toEqual({
        value: { workStart: '08:00', workEnd: '18:00', workingDays: [1, 2], holidays: ['2027-05-01'] },
        issues: ['workEnd', 'workingDays', 'holidays']
      });
    expect(completeSetting('sla_config', { workStart: '18:00', workEnd: '09:00', workingDays: [], holidays: [] }))
      .toEqual({ value: defaultSettings().sla_config, issues: ['workEnd', 'workingDays'] });
    const targets = completeSetting('sla_targets', { High: { firstReply: { value: 0, unit: 'hours' }, solve: { value: 6, unit: 'hours' }, isAroundTheClock: false } });
    expect(targets.value.High.solve).toEqual({ value: 6, unit: 'hours' });
    expect(targets.value.High.firstReply).toEqual(defaultSettings().sla_targets.High.firstReply);
    expect(targets.issues).toContain('High.firstReply');
    expect(completeSetting('escalation', { requesterCanEscalate: { Critical: false }, rescheduleDays: -1 }).issues)
      .toEqual(['requesterCanEscalate.High', 'requesterCanEscalate.Medium', 'requesterCanEscalate.Low', 'rescheduleDays']);
  });

  it('accepts every default value when it is saved', () => {
    const defaults = defaultSettings();
    (Object.keys(defaults) as (keyof typeof defaults)[]).forEach(key =>
      expect([key, checkSetting(key, defaults[key])]).toEqual([key, []]));
  });

  it('checks combinations before saving', () => {
    const { pending_user, auto_assignment, branding } = defaultSettings();
    expect(checkSetting('pending_user', { ...pending_user, reminder2Hours: 24, autoCloseHours: 10 })).toEqual(['reminder2Hours', 'autoCloseHours']);
    expect(checkSetting('auto_assignment', { ...auto_assignment, fallback: 'Supervisor' })).toEqual(['fallbackSupervisors']);
    ['https://contoso.sharepoint.com/logo.png', '/sites/it/logo.png', ''].forEach(logoUrl =>
      expect(checkSetting('branding', { ...branding, logoUrl })).toEqual([]));
    [`${'java'}script:alert(1)`, 'http://contoso.com/a.png', '//evil.example/a.png', 'data:image/svg+xml,x'].forEach(logoUrl =>
      expect(checkSetting('branding', { ...branding, logoUrl })).toEqual(['logoUrl']));
  });

  it('gives a new object every time', () => {
    defaultSettings().notification_rules.rules.Reply.active = false;
    expect(defaultSettings().notification_rules.rules.Reply.active).toBe(true);
  });
});
