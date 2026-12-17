import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { Alert, Modal, Radio, Stack, Text, Textarea } from '@mantine/core';
import { useState, type FC } from 'react';

import { ConfirmActions, Prohibit, Warning, X } from '~/components/ui';
import { notifyDone } from '~/pages/board/format';
import { CANCEL_REASONS, hallErrorMessage, NOTE_MAX, noteCount } from '~/pages/shuttlekaos/halls/labels';
import { refreshLocations } from '~/pages/shuttlekaos/locations';
import { ReviewAction, useReviewLocation, type BoardLocation } from '~/shuttlekaos/halls';
import { CancelReason } from '~/shuttlekaos/model';

import { HallDialog } from './review';

type FormProps = { hall: BoardLocation; onDone: () => void };

const NoteField: FC<{ value: string; onChange: (note: string) => void }> = ({ value, onChange }) => {
  const { t } = useLingui();
  return (
    <Textarea
      label={t`Note (optional)`}
      description={noteCount(value) ?? t`Saved with the reports, for the club's own records.`}
      autosize
      minRows={2}
      maxLength={NOTE_MAX}
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
    />
  );
};

const DisableForm: FC<FormProps> = ({ hall, onDone }) => {
  const { t, i18n } = useLingui();
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [missing, setMissing] = useState(false);
  const [note, setNote] = useState('');
  const review = useReviewLocation();
  const name = hall.name;
  const upcoming = hall.upcomingSessions;

  const confirm = () => {
    if (!reason) {
      setMissing(true);
      return;
    }
    review.mutate(
      { locationId: hall.id, action: ReviewAction.enum.disable, reason, note: note.trim() || undefined },
      {
        onSuccess: () => {
          notifyDone(t`${name} is disabled`);
          void refreshLocations();
          onDone();
        },
      },
    );
  };

  return (
    <Stack gap="md">
      <Text>
        <Trans>
          Players can't pick <strong>{name}</strong> for new sessions while it is disabled.
        </Trans>
      </Text>
      {upcoming > 0 ? (
        <Alert color="red" variant="light" icon={<Warning />}>
          <Plural
            value={upcoming}
            one="This cancels # upcoming session here and tells the players."
            other="This cancels # upcoming sessions here and tells the players."
          />
        </Alert>
      ) : (
        <Text size="sm" c="dimmed">
          <Trans>No upcoming sessions here.</Trans>
        </Text>
      )}
      <Radio.Group
        label={t`Reason`}
        value={reason}
        error={missing && !reason ? t`Pick a reason` : null}
        onChange={(value) => setReason(CancelReason.safeParse(value).data ?? null)}
      >
        <Stack gap="xs" mt="xs">
          {CancelReason.options.map((option) => (
            <Radio key={option} value={option} label={i18n._(CANCEL_REASONS[option])} />
          ))}
        </Stack>
      </Radio.Group>
      {hall.reports.length > 0 && <NoteField value={note} onChange={setNote} />}
      <ConfirmActions
        confirmLabel={<Trans comment="Button: stop a sports hall from being used">Disable</Trans>}
        icon={<Prohibit />}
        pending={review.isPending}
        error={review.isError ? i18n._(hallErrorMessage(review.error)) : null}
        onCancel={onDone}
        onConfirm={confirm}
      />
    </Stack>
  );
};

const DismissForm: FC<FormProps> = ({ hall, onDone }) => {
  const { t, i18n } = useLingui();
  const [note, setNote] = useState('');
  const review = useReviewLocation();
  const name = hall.name;

  const confirm = () =>
    review.mutate(
      { locationId: hall.id, action: ReviewAction.enum.dismiss, note: note.trim() || undefined },
      {
        onSuccess: () => {
          notifyDone(t`Reports on ${name} dismissed`);
          onDone();
        },
      },
    );

  return (
    <Stack gap="md">
      <Text>
        <Trans>
          This closes the open reports on <strong>{name}</strong> and tells the people who sent them. The hall stays as
          it is.
        </Trans>
      </Text>
      <NoteField value={note} onChange={setNote} />
      <ConfirmActions
        confirmLabel={<Trans>Dismiss reports</Trans>}
        icon={<X />}
        pending={review.isPending}
        error={review.isError ? i18n._(hallErrorMessage(review.error)) : null}
        onCancel={onDone}
        onConfirm={confirm}
      />
    </Stack>
  );
};

type Props = { opened: boolean; kind: HallDialog | undefined; hall: BoardLocation | undefined; onClose: () => void };

export const HallDialogs: FC<Props> = ({ opened, kind, hall, onClose }) => {
  const { t } = useLingui();
  const disabling = kind === HallDialog.enum.disable;
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={disabling ? t`Disable this hall?` : t`Dismiss the reports?`}
      centered
    >
      {hall && disabling && <DisableForm key={hall.id} hall={hall} onDone={onClose} />}
      {hall && !disabling && <DismissForm key={hall.id} hall={hall} onDone={onClose} />}
    </Modal>
  );
};
