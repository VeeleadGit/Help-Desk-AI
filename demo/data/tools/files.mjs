/** Text of the ticket attachments. Written to files/tickets/<ticket id>/<name>. */
export const FILE_TEXT = {
  'temperature-log.csv': 'time,cpu_celsius,fan_rpm\n13:02,71,4100\n13:06,84,5200\n13:10,93,6100\n13:12,98,6200\n13:13,shutdown,0\n',
  'delivery-error.txt': 'Your message could not be delivered.\nRecipient: tomas.varga@example.com\nReason: 552 5.2.2 The mailbox is full.\n',
  'text-for-supplier.txt': 'Hello,\n\nyour meeting invitations use an old time zone setting and arrive one hour too early.\nPlease open the calendar settings and check the time zone.\n\nThank you.\n',
  'battery-report.txt': 'Battery report\nDesign capacity: 57000 mWh\nFull charge capacity: 19800 mWh\nCharge cycles: 612\n',
  'crash-events.log': '2026-12-16T10:41:07Z display driver stopped responding (event 4101)\n2026-12-16T10:41:09Z application closed: model viewer\n2026-12-16T15:20:33Z display driver stopped responding (event 4101)\n',
  'network-details.txt': 'Network: Office\nSignal: excellent\nIPv4 address: 169.254.17.40 (no answer from the address server)\nDefault gateway: none\n',
};
