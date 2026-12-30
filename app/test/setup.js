require('@testing-library/jest-dom');
const { setIconOptions } = require('@fluentui/react');

const { configure } = require('@testing-library/react');

// Whole screens with real services need more than the usual second while other programs use the machine.
configure({ asyncUtilTimeout: 8000 });

// Icons come from SharePoint at run time; tests do not need the fonts.
setIconOptions({ disableWarnings: true });
