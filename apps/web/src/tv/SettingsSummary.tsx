import type { GameSetting, RoomView } from '@freepotato/protocol';
import { settingValueText } from '../room/settingsText.ts';

/**
 * Read-only lobby settings on the screen, in one line; the captain changes
 * them from the phone. `skip` is the setting already shown as a shelf.
 */
export function SettingsSummary({ room, skip }: { room: RoomView; skip?: GameSetting }) {
  const settings = room.settingDefs.filter((setting) => setting !== skip);
  if (settings.length === 0) return null;
  return (
    <dl className="flex flex-wrap gap-x-7 gap-y-1 text-[24px] leading-snug">
      {settings.map((setting) => (
        <div key={setting.id} className="flex gap-2">
          <dt className="text-chalk/70">{setting.label}:</dt>
          <dd className="font-semibold">{settingValueText(setting, room.settings[setting.id])}</dd>
        </div>
      ))}
    </dl>
  );
}
