import { isStoredSetting, settingChanges } from './settingChange';

describe('settingChanges', () => {
  it('names only the parts that differ', () => {
    expect(settingChanges('{"workStart":"09:00","holidays":[]}', '{"workStart":"09:00","holidays":["2027-01-01"]}'))
      .toEqual([{ name: 'Holidays', from: [], to: ['2027-01-01'] }]);
    expect(settingChanges('{"Critical":{"solve":{"value":4}}}', '{"Critical":{"solve":{"value":6}}}'))
      .toEqual([{ name: 'Critical solve value', from: 4, to: 6 }]);
  });

  it('takes a first value as new, and gives up on a value that was cut off', () => {
    expect(settingChanges('', '{"maxPerGroup":5}')).toEqual([{ name: 'Max per group', from: undefined, to: 5 }]);
    expect(settingChanges('{"a":1}', '{"a":"lon')).toBeUndefined();
  });

  it('knows a stored setting from plain text', () => {
    expect([isStoredSetting('{"a":1}'), isStoredSetting('Network'), isStoredSetting(undefined)]).toEqual([true, false, false]);
  });
});
