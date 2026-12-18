import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { CheckIcon, ColorSwatch, Group, Tooltip } from '@mantine/core';
import type { FC } from 'react';

import { Palette, useSettings } from '~/stores/settings';
import { PALETTE_SWATCH } from '~/theme';

import touch from '~/styles/touch.module.css';

const PALETTE_NAMES: Record<Palette, MessageDescriptor> = {
  [Palette.enum.fjord]: msg({ message: 'Fjord blue', comment: 'Color palette name' }),
  [Palette.enum.club]: msg({
    message: 'Club colors',
    comment: 'Color palette name: the orange and black of the club logo',
  }),
  [Palette.enum.glacier]: msg({ message: 'Glacier', comment: 'Color palette name, a soft blue-green' }),
  [Palette.enum.lavender]: msg({ message: 'Lavender', comment: 'Color palette name' }),
};

const SWATCH_STYLE = { color: 'var(--bk-accent-ink)', cursor: 'pointer' };

const selectPalette = (s: ReturnType<typeof useSettings.getState>) => s.palette;
const selectSet = (s: ReturnType<typeof useSettings.getState>) => s.set;

export const PalettePicker: FC = () => {
  const { i18n } = useLingui();
  const palette = useSettings(selectPalette);
  const set = useSettings(selectSet);
  return (
    <Group gap={14}>
      {Palette.options.map((value) => (
        <Tooltip key={value} label={i18n._(PALETTE_NAMES[value])} withArrow>
          <ColorSwatch
            component="button"
            type="button"
            color={PALETTE_SWATCH[value]}
            size={30}
            className={touch.target}
            aria-label={i18n._(PALETTE_NAMES[value])}
            aria-pressed={palette === value}
            onClick={() => set({ palette: value })}
            style={SWATCH_STYLE}
          >
            {palette === value && <CheckIcon size={12} />}
          </ColorSwatch>
        </Tooltip>
      ))}
    </Group>
  );
};
