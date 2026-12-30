/**
 * The icons of the app: one outline family, drawn for it on a 24 x 24 grid in the colour of the text around it.
 * They replace the icon font under the same names, so every `iconName` in the app and in Fluent UI shows them.
 */
import { registerIcons, unregisterIcons } from '@fluentui/react';
import * as React from 'react';
import { ROBOT_HEAD } from './robotPictures';

/** Path data only. `circle(x, y, r)` keeps round shapes readable here. */
const circle = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const rect = (x: number, y: number, w: number, h: number, r: number): string =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

const PAGE = 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5';
const BUBBLE = 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z';
const CROSS = 'M6 6l12 12M18 6L6 18';
const CHECK = 'M5 12.5l4.5 4.5L19 7.5';
const BARS = 'M5 20v-7M12 20V5M19 20V10';
const PIN = 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7';

const PATHS: Record<string, string> = {
  Dashboard: `${rect(4, 4, 7, 9, 1.5)}${rect(13, 4, 7, 5, 1.5)}${rect(13, 11, 7, 9, 1.5)}${rect(4, 15, 7, 5, 1.5)}`,
  Home: 'M3 11l9-7 9 7M5 10v9a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1v-9',
  Ticket: 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4zM14 5v2M14 11v2M14 17v2',
  People: `${circle(9, 8, 3.2)}M3.5 19c.6-3.2 2.8-4.8 5.5-4.8s4.9 1.6 5.5 4.8${circle(16.5, 9, 2.4)}M16 14.4c2.4.1 4 1.5 4.5 4`,
  AddFriend: `${circle(10, 8, 3.5)}M3.5 20c.8-3.6 3.3-5.4 6.5-5.4 1.3 0 2.4.3 3.4.8M18 13v7M14.5 16.5h7`,
  Add: 'M12 5v14M5 12h14',
  FullScreen: 'M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4',
  BackToWindow: 'M9 4v4a1 1 0 0 1-1 1H4M20 9h-4a1 1 0 0 1-1-1V4M15 20v-4a1 1 0 0 1 1-1h4M4 15h4a1 1 0 0 1 1 1v4',
  Search: `${circle(11, 11, 6.5)}M16 16l4.5 4.5`,
  Library: 'M5 4h4v16H5zM9 4h4v16H9zM14.5 5.2l3.8-1L22 18.8l-3.8 1z',
  Articles: `${PAGE}M9 12h7M9 16h7`,
  Document: `${PAGE}M9 12h7M9 16h5`,
  PageRemove: `${PAGE}M9.5 15h5`,
  ExcelDocument: `${PAGE}M9 12h7v6H9zM12.5 12v6`,
  Send: 'M5 12L4 4.5l16.5 7.5L4 19.5zM5 12h8',
  Chat: BUBBLE,
  Message: `${BUBBLE}M8 9.5h8M8 12.5h5`,
  Feedback: `${BUBBLE}M8 9.5h8M8 12.5h5`,
  Mail: `${rect(3, 5, 18, 14, 2)}M4 7l8 6 8-6`,
  Clock: `${circle(12, 12, 8.5)}M12 7.5V12l3 2`,
  Accept: CHECK,
  CheckMark: CHECK,
  Completed: `${circle(12, 12, 8.5)}M8 12.5l2.8 2.8L16.2 9.8`,
  Ringer: 'M6 16v-6a6 6 0 1 1 12 0v6l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
  Refresh: 'M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4',
  Sync: 'M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4',
  History: 'M4 12a8 8 0 1 0 8-8 8 8 0 0 0-6.5 3.3M5 3.5V8h4.5M12 8v4.5l3 1.5',
  Cancel: CROSS,
  Clear: CROSS,
  ChromeClose: CROSS,
  Tag: `M4 12V5a1 1 0 0 1 1-1h7l8 8-8 8z${circle(8.5, 8.5, 1.1)}`,
  Edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  EditNote: 'M5 4h10l4 4v3M5 4v16h6M14 20v-3l6-6 3 3-6 6zM8 10h6M8 14h4',
  Delete: 'M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13M10 11v5M14 11v5',
  Settings: `M4 7h9M17 7h3${circle(15, 7, 2)}M4 17h3M11 17h9${circle(9, 17, 2)}`,
  Color: `M12 4a8 8 0 1 0 0 16c1.2 0 1.8-.8 1.8-1.7 0-1.4 1-2 2.2-2h1.5a2.5 2.5 0 0 0 2.5-2.5C20 8.5 16.4 4 12 4z${circle(8, 11.5, .6)}${circle(10.5, 8, .6)}${circle(15, 8.5, .6)}`,
  Download: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14',
  Up: 'M12 19V5M6 11l6-6 6 6',
  Down: 'M12 5v14M6 13l6 6 6-6',
  Link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  FavoriteStar: 'M12 4l2.4 5 5.5.7-4 3.8 1 5.5-4.9-2.7L7.1 19l1-5.5-4-3.8 5.5-.7z',
  Error: `${circle(12, 12, 8.5)}M9 9l6 6M15 9l-6 6`,
  ErrorBadge: `${circle(12, 12, 8.5)}M9 9l6 6M15 9l-6 6`,
  Warning: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  Info: `${circle(12, 12, 8.5)}M12 11v5M12 8h.01`,
  Blocked: `${circle(12, 12, 8.5)}M6 6l12 12`,
  Blocked2: `${circle(12, 12, 8.5)}M6 6l12 12`,
  Important: 'M6 21V4h12l-2.5 4.5L18 13H6',
  Copy: `${rect(8, 8, 12, 12, 2)}M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3`,
  Attach: 'M19 11.5l-7 7a4.5 4.5 0 0 1-6.4-6.4l7.7-7.6a3 3 0 0 1 4.3 4.2l-7.7 7.7a1.5 1.5 0 0 1-2.2-2.1l7-7',
  Print: 'M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z',
  Inbox: 'M4 13l2.5-8h11l2.5 8v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 13h5l1.5 2.5h3L15 13h5',
  Health: 'M3 12h4l2-6 4 12 2.5-6H21',
  Filter: 'M4 5h16l-6 7v6l-4 2v-8z',
  ClearFilter: 'M4 5h13l-5 6v7l-3 2v-9zM16 15l5 5M21 15l-5 5',
  ChevronRight: 'M9 6l6 6-6 6',
  ChevronLeft: 'M15 6l-6 6 6 6',
  ChevronDown: 'M6 9l6 6 6-6',
  ChevronUp: 'M6 15l6-6 6 6',
  DoubleChevronLeft: 'M11 7l-5 5 5 5M18 7l-5 5 5 5',
  DoubleChevronRight: 'M13 7l5 5-5 5M6 7l5 5-5 5',
  View: `M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z${circle(12, 12, 2.5)}`,
  Switch: 'M7 8h11l-3-3M17 16H6l3 3',
  Sunny: `${circle(12, 12, 3.8)}M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4`,
  PC1: `${rect(4, 5, 16, 11, 1.5)}M2.5 19.5h19`,
  OpenInNewWindow: 'M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4',
  Merge: 'M6 4v3c0 5 6 4 6 9v4M18 4v3c0 5-6 4-6 9',
  Lock: `${rect(5, 11, 14, 9, 2)}M8 11V8a4 4 0 0 1 8 0v3`,
  Globe: `${circle(12, 12, 8.5)}M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17`,
  GlobalNavButton: 'M4 7h16M4 12h16M4 17h16',
  BarChartVertical: BARS,
  BarChart4: BARS,
  Repair: 'M15 4.5a4.5 4.5 0 0 0-4.3 5.8L4 17l3 3 6.7-6.7a4.5 4.5 0 0 0 5.8-5.4l-3 3-3-.9-.9-3z',
  Calendar: `${rect(4, 5.5, 16, 14.5, 2)}M4 10h16M8 3.5v4M16 3.5v4`,
  More: 'M5 12h.01M12 12h.01M19 12h.01',
  Pin: PIN,
  Pinned: PIN,
  PinnedSolid: PIN,
  Bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
  Italic: 'M10 5h7M7 19h7M14.5 5l-5 14',
  Underline: 'M7 4v7a5 5 0 0 0 10 0V4M6 20h12',
  BulletedList: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  NumberedList: 'M10 6h10M10 12h10M10 18h10M4 5h1.5v4M4 15h2l-2 3h2',
  ClearFormatting: 'M7 5h11M12.5 5l-3 10M5 15l4 4M9 15l-4 4',
  Laptop: `${rect(5, 5, 14, 10, 1.5)}M3 19h18`,
  Installation: `${rect(4, 5, 16, 14, 2)}M4 9h16M7 7h.01M9.5 7h.01`,
  Permissions: `${circle(8, 15, 4)}M11 12l8-8M16 7l3 3M13.5 9.5l2 2`,
  Help: `${circle(12, 12, 8.5)}M9.7 9.5a2.4 2.4 0 1 1 3.5 2.2c-.8.4-1.2.9-1.2 1.8M12 16.5h.01`,
  Video: `${rect(3, 6, 12, 12, 2)}M15 11l6-3v8l-6-3z`,
  Phone: `${rect(7, 3, 10, 18, 2)}M11 18h2`,
  /** The assistant in the side menu, drawn like the icons beside it. */
  Assistant: 'M10.5 4.5l1.6 4.6a2 2 0 0 0 1.2 1.2l4.7 1.7-4.7 1.7a2 2 0 0 0-1.2 1.2l-1.6 4.6-1.6-4.6a2 2 0 0 0-1.2-1.2L3 12l4.7-1.7a2 2 0 0 0 1.2-1.2zM19 3.5v4M17 5.5h4M19 17v3.5M17.2 18.8h3.6',
  Headset: `M5 14v-2a7 7 0 0 1 14 0v2${rect(3.5, 13, 4, 6, 1.8)}${rect(16.5, 13, 4, 6, 1.8)}M18.5 19c0 1.6-1.8 2.2-4 2.2`,
  Shield: 'M12 3.5l7.5 2.8v5.2c0 4.3-3 7.3-7.5 9-4.5-1.7-7.5-4.7-7.5-9V6.3z',
  Header2: 'M4 6v12M12 6v12M4 12h8M16 11a2 2 0 1 1 4 0c0 2-4 3-4 7h4'
};
const FILLED = ['PinnedSolid', 'Pinned'];
/** The assistant is the same 3D robot everywhere outside the side menu, also at the size of an icon. */
const ROBOTS = ['Robot', 'ChatBot'];

let isDone = false;

/** Call once, after the icon font of the host was registered. */
export function useModernIcons(): void {
  React.useState(() => {
    if (!isDone) {
      isDone = true;
      const names = Object.keys(PATHS);
      unregisterIcons([...names, ...ROBOTS]);
      const robot = <img src={ROBOT_HEAD} alt="" draggable={false} style={{ display: 'block', width: '1.5em', height: '1.5em', margin: '-0.15em' }} />;
      registerIcons({
        icons: names.reduce((all, name) => ({
          ...all,
          [name]: (
            <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" style={{ display: 'block' }} fill={FILLED.indexOf(name) >= 0 ? 'currentColor' : 'none'} stroke="currentColor"
              strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true">
              <path d={PATHS[name]} />
            </svg>
          )
        }), { Robot: robot, ChatBot: robot } as Record<string, React.ReactElement>)
      });
    }
  });
}
