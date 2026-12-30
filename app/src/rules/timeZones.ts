/**
 * SharePoint regional settings name a time zone by number; the browser needs an IANA name.
 * Numbers 2 to 84: https://learn.microsoft.com/previous-versions/office/sharepoint-server/ms453853(v=office.15)
 * Where one number covers several places, the first place named by SharePoint with the same rules today is used.
 */
const IANA_BY_SHAREPOINT_ID: { [id: number]: string } = {
  2: 'Europe/London', 3: 'Europe/Paris', 4: 'Europe/Berlin', 5: 'Europe/Athens', 6: 'Europe/Belgrade',
  7: 'Europe/Minsk', 8: 'America/Sao_Paulo', 9: 'America/Halifax', 10: 'America/New_York', 11: 'America/Chicago',
  12: 'America/Denver', 13: 'America/Los_Angeles', 14: 'America/Anchorage', 15: 'Pacific/Honolulu',
  16: 'Pacific/Pago_Pago', 17: 'Pacific/Auckland', 18: 'Australia/Brisbane', 19: 'Australia/Adelaide',
  20: 'Asia/Tokyo', 21: 'Asia/Singapore', 22: 'Asia/Bangkok', 23: 'Asia/Kolkata', 24: 'Asia/Dubai',
  25: 'Asia/Tehran', 26: 'Asia/Baghdad', 27: 'Asia/Jerusalem', 28: 'America/St_Johns', 29: 'Atlantic/Azores',
  30: 'Etc/GMT+2', 31: 'Africa/Casablanca', 32: 'America/Argentina/Buenos_Aires', 33: 'America/La_Paz',
  34: 'America/Indiana/Indianapolis', 35: 'America/Bogota', 36: 'America/Regina', 37: 'America/Mexico_City',
  38: 'America/Phoenix', 39: 'Etc/GMT+12', 40: 'Pacific/Fiji', 41: 'Pacific/Guadalcanal', 42: 'Australia/Hobart',
  43: 'Pacific/Guam', 44: 'Australia/Darwin', 45: 'Asia/Shanghai', 46: 'Asia/Almaty', 47: 'Asia/Karachi',
  48: 'Asia/Kabul', 49: 'Africa/Cairo', 50: 'Africa/Johannesburg', 51: 'Europe/Moscow', 53: 'Atlantic/Cape_Verde',
  54: 'Asia/Baku', 55: 'America/Guatemala', 56: 'Africa/Nairobi', 57: 'Europe/Warsaw', 58: 'Asia/Yekaterinburg',
  59: 'Europe/Helsinki', 60: 'America/Godthab', 61: 'Asia/Rangoon', 62: 'Asia/Katmandu', 63: 'Asia/Irkutsk',
  64: 'Asia/Krasnoyarsk', 65: 'America/Santiago', 66: 'Asia/Colombo', 67: 'Pacific/Tongatapu',
  68: 'Asia/Vladivostok', 69: 'Africa/Lagos', 70: 'Asia/Yakutsk', 71: 'Asia/Dhaka', 72: 'Asia/Seoul',
  73: 'Australia/Perth', 74: 'Asia/Riyadh', 75: 'Asia/Taipei', 76: 'Australia/Sydney', 77: 'America/Chihuahua',
  78: 'America/Tijuana', 79: 'Asia/Amman', 80: 'Asia/Beirut', 81: 'America/Manaus', 82: 'Asia/Tbilisi',
  83: 'Africa/Windhoek', 84: 'Asia/Yerevan'
};

/** Undefined for a number that is not in the published list; the caller then shows a warning and uses UTC. */
export function ianaTimeZone(sharePointId: number): string | undefined {
  return IANA_BY_SHAREPOINT_ID[sharePointId];
}
