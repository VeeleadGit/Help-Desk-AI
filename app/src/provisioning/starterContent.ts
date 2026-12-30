import type { ISettingsMap, SettingKey } from '../domain';
import type { IReferenceStore, ISettingsStore } from '../data/contracts';
import { setupContent } from '../loc/columns';
import { defaultSettings } from '../rules/settings';

/** Settings that administrators should find filled in. The others work with their defaults until somebody saves them. */
const STARTER_SETTINGS: SettingKey[] = ['sla_config', 'sla_targets', 'reopening', 'escalation', 'notification_rules'];

/** First categories and settings. Nothing that exists is changed: categories are added only to an empty list. */
export async function addStarterContent(reference: IReferenceStore, settings: ISettingsStore): Promise<void> {
  if ((await reference.listCategories()).length === 0) {
    const categories: [string, string, string][] = [
      [setupContent.hardware, setupContent.hardwareKeywords, 'Laptop'],
      [setupContent.software, setupContent.softwareKeywords, 'Installation'],
      [setupContent.access, setupContent.accessKeywords, 'Permissions'],
      [setupContent.network, setupContent.networkKeywords, 'Globe'],
      [setupContent.other, setupContent.otherKeywords, 'Help']
    ];
    for (let index = 0; index < categories.length; index++) {
      const [name, description, iconName] = categories[index];
      await reference.saveCategory({ id: 0, name, description, iconName, sortOrder: (index + 1) * 10, isActive: true, agents: [] });
    }
  }
  const defaults = defaultSettings() as unknown as ISettingsMap;
  for (const key of STARTER_SETTINGS) {
    if ((await settings.read(key)) === undefined) {
      await settings.write(key, defaults[key]);
    }
  }
}
