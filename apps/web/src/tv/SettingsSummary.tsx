import type { RoomView } from '@freepotato/protocol';
import { settingValueText } from '../room/settingsText.ts';

/** Read-only lobby settings on the screen; the captain changes them from the phone. */
export function SettingsSummary({ room }: { room: RoomView }) {
  if (room.settingDefs.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 text-[28px]">
      {room.settingDefs.map((setting) => (
        <div key={setting.id} className="contents">
          <dt className="text-chalk/70">{setting.label}</dt>
          <dd className="font-semibold">{settingValueText(setting, room.settings[setting.id])}</dd>
        </div>
      ))}
    </dl>
  );
}
