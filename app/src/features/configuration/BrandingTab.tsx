import { TextField } from '@fluentui/react';
import * as React from 'react';
import { FormField, InlineMessage, Logo, TileInput } from '../../components';
import { configurationStrings as strings, format } from '../../loc';
import { product } from '../../product';
import { useApp } from '../../shell/context';
import type { ITabProps } from './ConfigurationScreen';
import styles from './Configuration.module.scss';
import { isLogoAddress } from './model';
import { SettingsForm } from './SettingsForm';
import { useSettingsForm } from './useSettingsForm';

const MAX_NAME = 60;

export const BrandingTab: React.FC<ITabProps> = ({ onSaved }) => {
  const { host, refreshBranding } = useApp();
  const origin = host.sharePointOrigin;
  const form = useSettingsForm(['branding'], {
    extraErrors: ({ branding }) => (isLogoAddress(branding.logoUrl, origin) ? [] : ['branding.logoUrl']),
    onSaved: async () => {
      await refreshBranding();
      onSaved();
    }
  });
  return (
    <SettingsForm form={form}>
      {({ branding }) => {
        // Not loaded before the address is allowed: another website would see who opens this page.
        const canShow = !!branding.logoUrl && isLogoAddress(branding.logoUrl, origin);
        return (
          <div className={styles.look}>
          <div>
            <h3 className={styles.rowsTitle}>{strings.brandingIdentity}</h3>
            <FormField isRow label={strings.brandingName} hint={format(strings.brandingNameHint, product.name)}>
              {({ id, describedBy }) => (
                <TextField id={id} aria-describedby={describedBy} value={branding.productTitle} maxLength={MAX_NAME} placeholder={product.name} autoComplete="off"
                  onChange={(_event, value) => form.change('branding', { productTitle: value ?? '' })} />
              )}
            </FormField>
            <FormField isRow label={strings.brandingLogo} hint={format(strings.brandingLogoHint, origin)}
              error={form.hasError('branding', 'logoUrl') ? format(strings.brandingLogoError, origin) : undefined}>
              {({ id, describedBy, isInvalid }) => (
                <>
                  <TextField id={id} aria-describedby={describedBy} aria-invalid={isInvalid} type="url" value={branding.logoUrl} autoComplete="off"
                    onChange={(_event, value) => form.change('branding', { logoUrl: (value ?? '').trim() })} />
                  {canShow && <LogoCheck key={branding.logoUrl} address={branding.logoUrl} />}
                </>
              )}
            </FormField>
            <h3 className={styles.rowsTitle}>{strings.brandingAppearance}</h3>
            <FormField isRow label={strings.brandingColors} hint={strings.brandingColorsHint}>
              {() => (
                <TileInput<'app' | 'site'> label={strings.brandingColors} isBare value={branding.colors} onChange={colors => form.change('branding', { colors })}
                  options={[{ key: 'app', icon: 'Color', text: strings.brandingColorsApp }, { key: 'site', icon: 'Globe', text: strings.brandingColorsSite }]} />
              )}
            </FormField>
          </div>
          <figure className={styles.lookPreview} aria-hidden="true">
            <figcaption>{strings.preview}</figcaption>
            <div className={styles.lookHeader}>
              {canShow ? <img key={branding.logoUrl} src={branding.logoUrl} alt="" /> : <Logo />}
              <strong>{branding.productTitle || product.name}</strong>
            </div>
            {/* A page in outline: menu, heading with a button, and rows. */}
            <div className={styles.lookBody}>
              <div><b /><i /><i /><i /></div>
              <div><p><i /><b /></p><i /><i /><i /></div>
            </div>
          </figure>
          </div>
        );
      }}
    </SettingsForm>
  );
};

const LogoCheck: React.FC<{ address: string }> = ({ address }) => {
  const [hasFailed, setHasFailed] = React.useState(false);
  return hasFailed
    ? <InlineMessage kind="warning">{strings.brandingLogoFailed}</InlineMessage>
    : <img src={address} alt={strings.brandingLogoPreview} className={styles.logo} onError={() => setHasFailed(true)} />;
};
