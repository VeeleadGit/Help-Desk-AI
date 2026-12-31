export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

/** By the clock of the person. */
export function dayPart(now: Date = new Date()): DayPart {
  const hour = now.getHours();
  return hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : hour >= 17 && hour < 22 ? 'evening' : 'night';
}

/** The first name. "Kowalczyk, Nadia" is read from behind the comma. */
export function firstName(name: string): string {
  return (name.split(',')[1] ?? name).trim().split(/\s+/)[0];
}
