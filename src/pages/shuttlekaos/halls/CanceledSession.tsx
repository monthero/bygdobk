import { Trans, useLingui } from '@lingui/react/macro';
import { Alert, Button, Container, Group, Stack, Text } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import type { FC } from 'react';

import { ArrowCounterClockwise, ArrowLeft, CalendarX } from '~/components/ui';
import { CancelReason } from '~/shuttlekaos/model';
import type { SessionView } from '~/shuttlekaos/queries';

import { formatScheduled } from '../labels';
import { SessionMenu } from '../SessionMenu';
import { SessionTop } from '../SessionTop';
import { useKaosTitle } from '../useKaosTitle';
import { CANCEL_SENTENCES } from './labels';

export const CanceledSession: FC<{ view: SessionView }> = ({ view }) => {
  const { i18n } = useLingui();
  const { session, shareCode, isOwner, myPlayerId } = view;
  useKaosTitle(session.title);
  const canceled = <Trans comment="Session status: the session was called off">Canceled</Trans>;

  return (
    <>
      <SessionTop
        title={session.title}
        progress={
          <Text span inherit c="red">
            {canceled}
          </Text>
        }
        parts={[session.scheduledAt && formatScheduled(session.scheduledAt)]}
        actions={(isOwner || myPlayerId !== null) && <SessionMenu view={view} />}
        location={session.location}
        reportable={false}
      />
      <Container size="xs" py="xl">
        <Stack gap="md">
          <Alert color="red" variant="light" icon={<CalendarX />} title={canceled}>
            {i18n._(CANCEL_SENTENCES[session.canceledReason ?? CancelReason.enum.other])}
          </Alert>
          <Group gap="xs">
            {isOwner && (
              <Button
                leftSection={<ArrowCounterClockwise />}
                renderRoot={(props) => <Link {...props} to="/shuttlekaos/ny" search={{ fra: shareCode }} />}
              >
                <Trans>Set up again</Trans>
              </Button>
            )}
            <Button
              variant="default"
              leftSection={<ArrowLeft />}
              renderRoot={(props) => <Link {...props} to="/shuttlekaos" />}
            >
              <Trans>To ShuttleKaos</Trans>
            </Button>
          </Group>
        </Stack>
      </Container>
    </>
  );
};
