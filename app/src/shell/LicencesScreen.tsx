import * as React from 'react';
import { Page } from '../components';
import { format, shellStrings } from '../loc';
import styles from './Shell.module.scss';
import notices from './thirdPartyNotices.json';

/** Licence texts of the libraries inside the package. The file is made by `npm run notices`. */
const LicencesScreen: React.FC = () => (
  <Page title={shellStrings.licences} subtitle={shellStrings.licencesIntro}>
    {notices.map(({ name, version, license, text }) => (
      <details key={`${name} ${version}`} className={styles.licence}>
        <summary>{format(shellStrings.licenceOf, name, version, license)}</summary>
        {/* Legal texts stay in their own language. */}
        <pre lang="en">{text}</pre>
      </details>
    ))}
  </Page>
);
export default LicencesScreen;
