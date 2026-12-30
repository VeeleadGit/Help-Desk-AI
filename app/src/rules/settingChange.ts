/** A change of a stored setting, in words instead of stored code. */

export interface ISettingChange {
  /** Such as "Holidays" or "Critical solve value". */
  name: string;
  from: unknown;
  to: unknown;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && !!value && !Array.isArray(value);

/** Values of settings are stored as JSON objects. */
export const isStoredSetting = (value: string | undefined): boolean => /^\s*\{/.test(value ?? '');

function parse(value: string | undefined): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(value || '{}');
    return isObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** "workingDays" becomes "Working days". */
function nameOf(path: readonly string[]): string {
  const words = path.join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The parts that differ. `undefined` when a value cannot be read, for example because it was cut off. */
export function settingChanges(oldValue: string | undefined, newValue: string | undefined): ISettingChange[] | undefined {
  const [before, after] = [parse(oldValue), parse(newValue)];
  if (!before || !after) {
    return undefined;
  }
  const changes: ISettingChange[] = [];
  const compare = (from: Record<string, unknown>, to: Record<string, unknown>, path: readonly string[]): void => {
    [...new Set([...Object.keys(from), ...Object.keys(to)])].forEach(key => {
      const [left, right] = [from[key], to[key]];
      if ((isObject(left) || left === undefined) && (isObject(right) || right === undefined) && (left !== undefined || right !== undefined)) {
        compare(isObject(left) ? left : {}, isObject(right) ? right : {}, [...path, key]);
      } else if (JSON.stringify(left) !== JSON.stringify(right)) {
        changes.push({ name: nameOf([...path, key]), from: left, to: right });
      }
    });
  };
  compare(before, after, []);
  return changes;
}
