import { Trans, useLingui } from '@lingui/react/macro';
import { ActionIcon, Alert, Button, Group, Radio, Stack, Textarea, Tooltip } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useState, type FC } from 'react';

import { useSessionUserId } from '~/components/auth/hooks';
import { Flag, PaperPlaneTilt, ResponsiveModal, Warning } from '~/components/ui';
import { notifyDone } from '~/pages/board/format';
import { useReportLocation } from '~/shuttlekaos/halls';
import type { SessionLocation } from '~/shuttlekaos/model';
import { ReportReason } from '~/shuttlekaos/model';

import { hallErrorMessage, NOTE_MAX, noteCount, REPORT_REASONS } from './labels';

import classes from './ReportHall.module.css';

const ReportForm: FC<{ location: SessionLocation; onDone: () => void }> = ({ location, onDone }) => {
  const { t, i18n } = useLingui();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const report = useReportLocation();
  const hall = location.name;

  const send = () => {
    if (!reason) return;
    report.mutate(
      { locationId: location.locationId, reason, note: note.trim() },
      {
        onSuccess: () => {
          notifyDone(t`Thanks. The club will take a look.`);
          onDone();
        },
      },
    );
  };

  return (
    <Stack gap="md">
      <Radio.Group
        label={t`What's wrong with ${hall}?`}
        value={reason}
        onChange={(value) => setReason(ReportReason.safeParse(value).data ?? null)}
      >
        <Stack gap="xs" mt="xs">
          {ReportReason.options.map((option) => (
            <Radio key={option} value={option} label={i18n._(REPORT_REASONS[option])} />
          ))}
        </Stack>
      </Radio.Group>
      <Textarea
        label={t`Note (optional)`}
        description={noteCount(note)}
        autosize
        minRows={2}
        maxLength={NOTE_MAX}
        value={note}
        onChange={(e) => setNote(e.currentTarget.value)}
      />
      {report.isError && (
        <Alert color="red" variant="light" icon={<Warning />}>
          {i18n._(hallErrorMessage(report.error))}
        </Alert>
      )}
      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          <Trans>Cancel</Trans>
        </Button>
        <Button leftSection={<PaperPlaneTilt />} loading={report.isPending} disabled={!reason} onClick={send}>
          <Trans>Send</Trans>
        </Button>
      </Group>
    </Stack>
  );
};

export const ReportHall: FC<{ location: SessionLocation }> = ({ location }) => {
  const { t } = useLingui();
  const userId = useSessionUserId();
  const [opened, controls] = useDisclosure(false);
  if (!userId) return null;
  return (
    <>
      <Tooltip label={t`Report this hall`} withArrow>
        <ActionIcon
          variant="subtle"
          color="gray"
          radius="xl"
          size={26}
          className={classes.trigger}
          aria-label={t`Report this hall`}
          onClick={controls.open}
        >
          <Flag />
        </ActionIcon>
      </Tooltip>
      <ResponsiveModal opened={opened} onClose={controls.close} title={<Trans>Report this hall</Trans>}>
        <ReportForm location={location} onDone={controls.close} />
      </ResponsiveModal>
    </>
  );
};
