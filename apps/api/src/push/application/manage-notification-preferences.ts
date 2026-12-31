import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences } from '@pesly/shared';
import type { AccessScope } from '../../shared/access';

export interface NotificationPreferencesRepository {
  /** Null when the user never chose: the defaults apply. */
  find(scope: AccessScope): Promise<NotificationPreferences | null>;
  save(
    scope: AccessScope<'write'>,
    preferences: NotificationPreferences,
  ): Promise<NotificationPreferences>;
}

export class ManageNotificationPreferences {
  constructor(private readonly preferences: NotificationPreferencesRepository) {}

  async read(scope: AccessScope): Promise<NotificationPreferences> {
    return (await this.preferences.find(scope)) ?? DEFAULT_NOTIFICATION_PREFERENCES;
  }

  replace(
    scope: AccessScope<'write'>,
    preferences: NotificationPreferences,
  ): Promise<NotificationPreferences> {
    return this.preferences.save(scope, preferences);
  }
}
