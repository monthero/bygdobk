import { Trans, useLingui } from '@lingui/react/macro';
import { Button, Group, Stack, Text, TextInput } from '@mantine/core';
import { useState, type FC, type FormEvent } from 'react';

import { ResponsiveModal } from '~/components/ui';
import type { User } from '~/stores/auth';

import { MAX_NAME_PART, useSaveName } from './name';

type Props = { user: User; prompt?: boolean; onClose: () => void };

const NameModal: FC<Props> = ({ user, prompt = false, onClose }) => {
  const { t } = useLingui();
  const [firstName, setFirstName] = useState(user.firstName ?? '');
  const [lastName, setLastName] = useState(user.lastName ?? '');
  const save = useSaveName({ onSuccess: onClose });
  const missing = firstName.trim() === '';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!missing) save.mutate({ firstName, lastName });
  };

  return (
    <ResponsiveModal
      opened
      onClose={onClose}
      title={prompt ? <Trans>What's your name?</Trans> : <Trans>Your name</Trans>}
    >
      <form onSubmit={submit}>
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            <Trans>Players see your first name. Your last name only shows when two people share a first name.</Trans>
          </Text>
          <TextInput
            size="md"
            label={t`First name`}
            value={firstName}
            maxLength={MAX_NAME_PART}
            autoComplete="given-name"
            required
            data-autofocus
            onChange={(e) => setFirstName(e.currentTarget.value)}
          />
          <TextInput
            size="md"
            label={t`Last name`}
            value={lastName}
            maxLength={MAX_NAME_PART}
            autoComplete="family-name"
            onChange={(e) => setLastName(e.currentTarget.value)}
          />
          {save.isError && (
            <Text size="sm" c="red" role="alert">
              <Trans>Couldn't save your name. Try again.</Trans>
            </Text>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {prompt ? <Trans>Not now</Trans> : <Trans>Cancel</Trans>}
            </Button>
            <Button type="submit" disabled={missing} loading={save.isPending}>
              <Trans>Save</Trans>
            </Button>
          </Group>
        </Stack>
      </form>
    </ResponsiveModal>
  );
};

export default NameModal;
