/**
 * Sample articles. `versions` runs from oldest to newest; a label that ends in .0 is an approved major version.
 * The last version supplies the current column values, as in SharePoint.
 */
const page = (intro, steps, closing = '') =>
  `<p>${intro}</p><ol>${steps.map((step) => `<li>${step}</li>`).join('')}</ol>${closing ? `<p>${closing}</p>` : ''}`;
const v = (label, status, at, by, note = '') => ({ label, status, at, by, note });

export const ARTICLES = [
  { id: 1, file: 'reset-vpn-client-after-password-change.html', title: 'Reset the VPN client after a password change', category: 'Network/VPN', tags: 'VPN, password, sign-in failed', author: 31, approver: 41,
    versions: [v('0.1', 'In Review', '2026-06-09T09:10', 31), v('1.0', 'Published', '2026-06-10T10:00', 41), v('1.1', 'In Review', '2026-11-02T13:30', 31, 'Sign-out step added'), v('2.0', 'Published', '2026-11-02T15:00', 41)],
    source: 'VPN does not connect after the password change',
    oldHtml: page('The VPN client keeps your old password.', ['Close the VPN client.', 'Open it again.', 'Sign in with your new password.']),
    html: page('The VPN client keeps your old password until you sign out. Closing the window is not enough.', ['Open the VPN client.', 'Select your name, then <strong>Sign out</strong>.', 'Close the client and open it again.', 'Sign in with your new password and approve the sign-in on your phone.'], 'If the message "sign-in failed" stays, create a ticket and name the time of the last try.') },
  { id: 2, file: 'choose-another-vpn-gateway.html', title: 'Choose another VPN gateway', category: 'Network/VPN', tags: 'VPN, gateway, disconnect, slow', author: 31, approver: 41,
    versions: [v('1.0', 'Published', '2026-07-14T09:00', 41)], source: 'VPN disconnects every few minutes at a customer site',
    html: page('Some networks block or slow down the first gateway. A second gateway is always available.', ['Open the VPN client and select <strong>Settings</strong>.', 'Select <strong>Connection</strong>.', 'Choose <strong>Gateway B</strong> and connect again.']) },
  { id: 3, file: 'connect-to-the-office-wifi.html', title: 'Connect to the office Wi-Fi', category: 'Network/Wi-Fi', tags: 'Wi-Fi, wireless, office', author: 34, approver: 42,
    versions: [v('1.0', 'Published', '2026-08-25T11:00', 42)],
    html: page('Company laptops connect to the office Wi-Fi by themselves. Do this if yours does not.', ['Select the network symbol on the taskbar.', 'Choose the network <strong>Office</strong>.', 'Sign in with your work account.', 'Restart the laptop if no page opens.']) },
  { id: 4, file: 'create-guest-wifi-codes.html', title: 'Create guest Wi-Fi codes', category: 'Network/Wi-Fi', tags: 'guest, Wi-Fi, reception, code', author: 34, approver: 41,
    versions: [v('1.0', 'Published', '2026-09-02T10:00', 41), v('2.0', 'Published', '2026-11-16T10:30', 41), v('2.1', 'Draft', '2026-12-18T16:10', 34, 'Codes for whole groups added')], source: 'Guest Wi-Fi codes do not work',
    oldHtml: page('Reception hands out printed codes for visitors.', ['Ask reception for a code.', 'Give the code to the visitor.']),
    html: page('Reception and assistants can create codes for visitors.', ['Open the guest access page from the reception start page.', 'Enter the visitor\'s name and the last day of the visit.', 'Print the code or send it to the visitor.'], 'A code ends on the evening of the last day.'),
    draftHtml: page('Reception and assistants can create codes for visitors and for whole groups.', ['Open the guest access page from the reception start page.', 'Choose <strong>One visitor</strong> or <strong>Group</strong>.', 'Enter the name and the last day of the visit.', 'Print the code or send it to the visitor.'], 'A code ends on the evening of the last day.') },
  { id: 5, file: 'register-a-new-phone-for-sign-in.html', title: 'Register a new phone for sign-in approval', category: 'Accounts and Access/Multi-factor Authentication', tags: 'phone, authenticator, approval, MFA', author: 33, approver: 41,
    versions: [v('1.0', 'Published', '2026-09-03T09:30', 41)], source: 'New phone, no sign-in approval possible',
    html: page('You need the old phone or a call from the helpdesk to register a new one.', ['Install the authenticator app on the new phone.', 'If you still have the old phone, open your security settings and add the new phone.', 'If the old phone is gone, create a ticket. We call you back to check your identity.', 'Remove the old phone from the list.']) },
  { id: 6, file: 'fix-a-sign-in-loop.html', title: 'Fix a sign-in loop in the browser', category: 'Accounts and Access/Password and Sign-in', tags: 'cookies, browser, sign-in, loop', author: 32, approver: 42,
    versions: [v('1.0', 'Published', '2026-10-23T09:15', 42)], source: 'Sign-in loop in the time recording system',
    html: page('A page that always returns to the sign-in screen often has old cookies.', ['Select the lock symbol next to the address.', 'Open <strong>Cookies and site data</strong> and delete the data of this site.', 'Close all browser windows.', 'Open the page again and sign in.']) },
  { id: 7, file: 'clear-a-paper-jam-message.html', title: 'Clear a paper jam message', category: 'Printing/Printer Fault', tags: 'printer, paper jam, sensor', author: 35, approver: 41,
    versions: [v('1.0', 'Published', '2026-05-12T10:00', 41)],
    html: page('The message can stay although you see no paper. A small piece can cover a sensor.', ['Switch the printer off and wait one minute.', 'Open the front door and the rear door.', 'Look for small pieces near the rollers. Pull them out slowly.', 'Close the doors and switch the printer on.'], 'Do not use sharp tools.') },
  { id: 8, file: 'scan-to-searchable-pdf.docx', title: 'Scan to a searchable PDF', category: 'Printing/Scanning', tags: 'scan, PDF, search, text', author: 35, approver: 42,
    versions: [v('1.0', 'Published', '2026-11-06T09:00', 42)], source: 'Scanned contracts are not searchable',
    paragraphs: ['The scanner on floor 2 can save scans as PDF files with searchable text.', 'Put the pages into the feeder.', 'Select "Searchable PDF" on the screen.', 'Choose your name and press Start.', 'The file arrives in your mailbox. Long documents can take a few minutes.'] },
  { id: 9, file: 'order-equipment.html', title: 'Order a monitor, headset or other equipment', category: 'Hardware/Accessories', tags: 'order, monitor, headset, equipment', author: 34, approver: 41,
    versions: [v('1.0', 'Published', '2026-09-14T13:00', 41)],
    html: page('Standard equipment needs no extra approval. Special equipment needs a cost centre.', ['Create a ticket in the category Hardware.', 'Name the device and the place where you need it.', 'Add your cost centre for special equipment.'], 'Standard equipment: monitor, dock, keyboard, mouse and headset.') },
  { id: 10, file: 'refresh-linked-spreadsheets.html', title: 'Refresh linked spreadsheets', category: 'Software/Office Apps', tags: 'spreadsheet, links, refresh, values', author: 32, approver: 42,
    versions: [v('1.0', 'Published', '2026-10-12T14:00', 42)],
    html: page('A spreadsheet with links shows the values of the last refresh.', ['Open the spreadsheet and select <strong>Data</strong>.', 'Select <strong>Refresh All</strong>.', 'Wait until the status bar shows no activity.']) },
  { id: 11, file: 'restore-deleted-files.html', title: 'Restore a deleted file or folder', category: 'Other/General Question', tags: 'recycle bin, delete, restore', author: 33, approver: 42,
    versions: [v('1.0', 'Published', '2026-11-03T10:00', 42)], source: 'How long are deleted files kept?',
    html: page('Deleted files stay in the recycle bin of the site for a limited time.', ['Open the site and select <strong>Recycle bin</strong>.', 'Select the file or folder.', 'Select <strong>Restore</strong>. It returns to its old place.'], 'If the recycle bin is empty, create a ticket at once.') },
  { id: 12, file: 'emergency-access-accounts.html', title: 'Use the emergency access accounts', category: 'Accounts and Access/Password and Sign-in', tags: 'emergency, administrator, outage', author: 33, approver: 41, staffOnly: true,
    versions: [v('1.0', 'Published', '2026-10-06T16:00', 41)],
    html: page('This article is for helpdesk staff only. It explains when the emergency access accounts may be used.', ['Ask a supervisor for approval. Two people must be present.', 'Take the sealed envelope from the safe and note the time.', 'Sign out as soon as the normal sign-in works again.', 'Tell the supervisor, who arranges new sign-in details.']) },
  { id: 13, file: 'use-the-camera-in-meeting-rooms.html', title: 'Use the camera in the meeting rooms', category: 'Meeting Rooms/Room Equipment', tags: 'camera, meeting room, call', author: 31, approver: null,
    versions: [v('0.1', 'Draft', '2026-12-16T15:00', 31), v('0.2', 'In Review', '2026-12-22T11:20', 31)], source: 'Camera in the large meeting room is not detected',
    html: page('Every large meeting room has a camera and microphones on the table.', ['Connect the cable on the table to your laptop.', 'Choose the room camera in the call settings.', 'Check picture and sound before the call.']) },
  { id: 14, file: 'vpn-certificate-change-december-2026.html', title: 'VPN certificate change in December 2026', category: 'Network/VPN', tags: 'VPN, certificate, warning', author: 31, approver: null,
    versions: [v('0.1', 'Draft', '2026-12-23T13:10', 31)],
    html: page('The certificate of the VPN gateways is renewed at the end of December.', ['Do not select <strong>Continue</strong> on a certificate warning.', 'Restart the VPN client. It loads the new certificate.', 'Create a ticket if the warning stays.']) },
  { id: 15, file: 'headset-noise-after-update.html', title: 'Headset noise after an update', category: 'Hardware/Accessories', tags: 'headset, noise, firmware', author: 34, approver: null,
    versions: [v('0.1', 'In Review', '2026-10-28T15:00', 34), v('0.2', 'Draft', '2026-10-29T09:40', 41, 'Returned with a comment')], source: 'Headsets of the hotline team have strong noise',
    rejection: 'Please remove the serial numbers and describe the steps for users, not for technicians.',
    html: page('A firmware update in October caused strong noise in some headsets.', ['Open the headset tool.', 'Select <strong>Firmware</strong> and install the previous version.', 'Switch automatic updates off.']) },
  { id: 16, file: 'laptop-care-tips.docx', title: 'Laptop care tips', category: null, tags: '', author: 42, approver: null,
    versions: [v('0.1', 'Draft', '2026-12-14T08:50', 42, 'Uploaded in SharePoint, waits for "Publish selected"')],
    paragraphs: ['A laptop lives longer if you follow a few simple rules.', 'Keep the air openings free. Do not use the laptop on a blanket.', 'Shut the laptop down at least once a week.', 'Keep drinks away from the keyboard.'] },
];

export const ATTACHED_FORM = { file: 'equipment-order-form.docx', title: 'Equipment order form', paragraphs: ['Device:', 'Place of use:', 'Cost centre:', 'Date and signature:'] };

export const ARCHIVED = [
  { id: 1, file: 'install-the-old-vpn-client.html', title: 'Install the old VPN client', category: 'Network/VPN', tags: 'VPN, install, old client', author: 36, approver: 41,
    versions: [v('1.0', 'Published', '2026-03-18T10:00', 41), v('2.0', 'Withdrawn', '2026-09-18T09:00', 42, 'The old client is no longer allowed')],
    html: page('This guide describes the previous VPN client.', ['Open the software centre.', 'Search for the old VPN client.', 'Select <strong>Install</strong>.']) },
];
