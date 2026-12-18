import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { SegmentedControl, Select, Stack, Text } from '@mantine/core';
import type { FC, ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { Density, FooterMark, HeadingFont, NavLayout, Shape, Style, useSettings, Width } from '~/stores/settings';
import { HEADING_FONTS } from '~/theme';

import { PalettePicker } from './PalettePicker';

const SHAPE_LABELS: Record<Shape, MessageDescriptor> = {
  [Shape.enum.sharp]: msg({ message: 'Sharp', comment: 'Corner style' }),
  [Shape.enum.soft]: msg({ message: 'Soft', comment: 'Corner style' }),
  [Shape.enum.round]: msg({ message: 'Round', comment: 'Corner style' }),
};

const DENSITY_LABELS: Record<Density, MessageDescriptor> = {
  [Density.enum.compact]: msg({ message: 'Compact', comment: 'Size of text and controls' }),
  [Density.enum.regular]: msg({ message: 'Regular', comment: 'Size of text and controls' }),
  [Density.enum.large]: msg({ message: 'Large', comment: 'Size of text and controls' }),
};

const STYLE_LABELS: Record<Style, MessageDescriptor> = {
  [Style.enum.classic]: msg({ message: 'Classic', comment: 'Design style name' }),
  [Style.enum.court]: msg({ message: 'Court lines', comment: 'Design style based on badminton court lines' }),
  [Style.enum.flight]: msg({ message: 'Shuttle in flight', comment: 'Design style with a flying shuttlecock' }),
};

const FONT_OPTIONS = HeadingFont.options.map((value) => ({ value, label: HEADING_FONTS[value].label }));

const NAV_LABELS: Record<NavLayout, MessageDescriptor> = {
  [NavLayout.enum.top]: msg({ message: 'Top bar', comment: 'Where the main menu sits' }),
  [NavLayout.enum.side]: msg({ message: 'Sidebar', comment: 'Where the main menu sits' }),
};

const WIDTH_LABELS: Record<Width, MessageDescriptor> = {
  [Width.enum.contained]: msg({ message: 'Contained', comment: 'Page width: centered column' }),
  [Width.enum.full]: msg({ message: 'Full width', comment: 'Page width: edge to edge' }),
};

const FOOTER_MARK_LABELS: Record<FooterMark, MessageDescriptor> = {
  [FooterMark.enum.crop]: msg({
    message: 'Cropped stamp',
    comment: 'Footer decoration: a large faded club logo cut off at the edge',
  }),
  [FooterMark.enum.gradient]: msg({ message: 'Gradient', comment: 'Footer decoration: club logo that fades out' }),
  [FooterMark.enum.dots]: msg({ message: 'Dot pattern', comment: 'Footer decoration: club logo made of small dots' }),
  [FooterMark.enum.wordmark]: msg({
    message: 'Big name',
    comment: 'Footer decoration: the club name in huge faded letters',
  }),
  [FooterMark.enum.wordmarkDots]: msg({
    message: 'Big name, dotted',
    comment: 'Footer decoration: the club name in huge letters made of small dots',
  }),
  [FooterMark.enum.outline]: msg({ message: 'Outline', comment: 'Footer decoration: club logo drawn as thin lines' }),
  [FooterMark.enum.none]: msg({ message: 'None', comment: 'Footer decoration: nothing' }),
};

const Field: FC<{ label: ReactNode; children: ReactNode }> = ({ label, children }) => (
  <Stack gap={6}>
    <Text size="xs" fw={600} c="dimmed" tt="uppercase">
      {label}
    </Text>
    {children}
  </Stack>
);

type Choices<T extends string> = { options: readonly T[]; parse: (value: unknown) => T };

type SegmentedFieldProps<T extends string> = {
  label: ReactNode;
  labels: Record<T, MessageDescriptor>;
  choices: Choices<T>;
  value: T;
  onChange: (value: T) => void;
};

const SegmentedField = <T extends string>({ label, labels, choices, value, onChange }: SegmentedFieldProps<T>) => {
  const { i18n } = useLingui();
  return (
    <Field label={label}>
      <SegmentedControl
        fullWidth
        size="xs"
        data={choices.options.map((option) => ({ value: option, label: i18n._(labels[option]) }))}
        value={value}
        onChange={(next) => onChange(choices.parse(next))}
      />
    </Field>
  );
};

const VariantPanel: FC = () => {
  const { i18n } = useLingui();
  const { shape, density, navLayout, width, font, style, footerMark, set } = useSettings(
    useShallow((s) => ({
      shape: s.shape,
      density: s.density,
      navLayout: s.navLayout,
      width: s.width,
      font: s.font,
      style: s.style,
      footerMark: s.footerMark,
      set: s.set,
    })),
  );

  const options = <T extends string>(labels: Record<T, MessageDescriptor>, values: readonly T[]) =>
    values.map((value) => ({ value, label: i18n._(labels[value]) }));

  return (
    <Stack gap="md">
      <Field label={<Trans>Style</Trans>}>
        <Select
          size="xs"
          data={options(STYLE_LABELS, Style.options)}
          value={style}
          onChange={(value) => value && set({ style: Style.parse(value) })}
          allowDeselect={false}
          comboboxProps={{ withinPortal: false }}
        />
      </Field>
      <Field label={<Trans>Color</Trans>}>
        <PalettePicker />
      </Field>
      <Field label={<Trans>Heading font</Trans>}>
        <Select
          size="xs"
          data={FONT_OPTIONS}
          value={font}
          onChange={(value) => value && set({ font: HeadingFont.parse(value) })}
          allowDeselect={false}
          comboboxProps={{ withinPortal: false }}
          renderOption={({ option }) => (
            <span style={{ fontFamily: HEADING_FONTS[HeadingFont.parse(option.value)].family }}>{option.label}</span>
          )}
        />
      </Field>
      <SegmentedField
        label={<Trans>Shape</Trans>}
        labels={SHAPE_LABELS}
        choices={Shape}
        value={shape}
        onChange={(value) => set({ shape: value })}
      />
      <SegmentedField
        label={<Trans>Size</Trans>}
        labels={DENSITY_LABELS}
        choices={Density}
        value={density}
        onChange={(value) => set({ density: value })}
      />
      <SegmentedField
        label={<Trans>Menu</Trans>}
        labels={NAV_LABELS}
        choices={NavLayout}
        value={navLayout}
        onChange={(value) => set({ navLayout: value })}
      />
      <SegmentedField
        label={<Trans>Width</Trans>}
        labels={WIDTH_LABELS}
        choices={Width}
        value={width}
        onChange={(value) => set({ width: value })}
      />
      <Field label={<Trans comment="Variant menu: the decoration in the corner of the page footer">Footer mark</Trans>}>
        <Select
          size="xs"
          data={options(FOOTER_MARK_LABELS, FooterMark.options)}
          value={footerMark}
          onChange={(value) => value && set({ footerMark: FooterMark.parse(value) })}
          allowDeselect={false}
          comboboxProps={{ withinPortal: false }}
        />
      </Field>
    </Stack>
  );
};

export default VariantPanel;
