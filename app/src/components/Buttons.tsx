import {
  DefaultButton as FluentDefaultButton, type IButtonProps, IconButton as FluentIconButton, PrimaryButton as FluentPrimaryButton
} from '@fluentui/react';
import * as React from 'react';

/**
 * Buttons of the app. Use these and not the ones of Fluent UI.
 *
 * A browser takes the focus away from a button that is switched off, for example while its action runs. Then the keyboard
 * and a screen reader lose their place (WCAG 2.4.3). So a button that has the focus keeps it: it is announced and drawn
 * as switched off and ignores clicks, and becomes really switched off when the focus moves on.
 */
function keepingFocus(Button: React.ComponentType<IButtonProps>, name: string): React.FC<IButtonProps> {
  const KeepingFocus: React.FC<IButtonProps> = ({ disabled, onFocus, onBlur, ...props }) => {
    const [isFocused, setIsFocused] = React.useState(false);
    return (
      <Button
        {...props}
        disabled={disabled}
        allowDisabledFocus={props.allowDisabledFocus || isFocused}
        onFocus={(event: React.FocusEvent<HTMLButtonElement>) => {
          setIsFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event: React.FocusEvent<HTMLButtonElement>) => {
          setIsFocused(false);
          onBlur?.(event);
        }}
        // Fluent UI ignores the click, but the browser would still send the form.
        {...(disabled ? { type: 'button' as const } : {})}
      />
    );
  };
  KeepingFocus.displayName = name;
  return KeepingFocus;
}

export const PrimaryButton: React.FC<IButtonProps> = keepingFocus(FluentPrimaryButton, 'PrimaryButton');
export const DefaultButton: React.FC<IButtonProps> = keepingFocus(FluentDefaultButton, 'DefaultButton');
export const IconButton: React.FC<IButtonProps> = keepingFocus(FluentIconButton, 'IconButton');
