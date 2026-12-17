import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Button, Container, Stack, Text, Title } from '@mantine/core';
import { Navigate } from '@tanstack/react-router';
import { useCallback, useDeferredValue, useMemo, useState, type FC } from 'react';

import { useSitePhoto } from '~/cms/siteData';
import { useSignedOut } from '~/components/auth/hooks';
import { PageToolbar } from '~/components/layout';
import { PageIntro } from '~/components/styles';
import { MapPin, SearchInput, Segmented } from '~/components/ui';
import { PhotoSlot } from '~/data/photos';
import { usePageTitle } from '~/hooks/usePageTitle';
import { LoadError } from '~/pages/board/LoadError';
import { filterLocations } from '~/pages/shuttlekaos/locations';
import { useBoardLocations, type BoardLocation } from '~/shuttlekaos/halls';

import { HallDialogs } from './HallDialogs';
import { HallList, HallListSkeleton } from './HallList';
import { HALL_FILTERS, HallDialog, HallFilter, needsReview } from './review';

const EMPTY: BoardLocation[] = [];
const SEARCH_FROM = 8;
const EMPTY_ICON_SIZE = 40;

const FILTER_LABELS: Record<HallFilter, MessageDescriptor> = {
  [HallFilter.enum.review]: msg({
    message: 'Needs review',
    comment: 'Hall filter: halls waiting for approval and halls with open reports',
  }),
  [HallFilter.enum.all]: msg({ message: 'All', context: 'Hall filter: every hall' }),
  [HallFilter.enum.off]: msg({ message: 'Disabled or hidden', comment: 'Hall filter' }),
};

const EMPTY_TITLES: Record<HallFilter, MessageDescriptor> = {
  [HallFilter.enum.review]: msg`Nothing to review. All caught up!`,
  [HallFilter.enum.all]: msg`No halls yet`,
  [HallFilter.enum.off]: msg`No disabled or hidden halls`,
};

type Asked = { kind: HallDialog; hall: BoardLocation };

export const HallsPage: FC = () => {
  const { t, i18n } = useLingui();
  usePageTitle(t`ShuttleKaos halls`, t`The board`);
  const photo = useSitePhoto(PhotoSlot.enum.boardAccess);
  const signedOut = useSignedOut();
  const halls = useBoardLocations();
  const [picked, setPicked] = useState<HallFilter | null>(null);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [asked, setAsked] = useState<Asked>();
  const [opened, setOpened] = useState(false);

  const all = halls.data ?? EMPTY;
  const filter = picked ?? (all.some(needsReview) ? HallFilter.enum.review : HallFilter.enum.all);
  const searchable = all.length >= SEARCH_FROM;
  const trimmed = searchable ? deferredQuery.trim() : '';
  const searched = useMemo(() => filterLocations(all, trimmed), [all, trimmed]);
  const shown = useMemo(() => searched.filter(HALL_FILTERS[filter]), [searched, filter]);
  const filterOptions = useMemo(
    () =>
      HallFilter.options.map((value) => ({
        value,
        label: `${i18n._(FILTER_LABELS[value])} (${searched.filter(HALL_FILTERS[value]).length})`,
      })),
    [searched, i18n],
  );

  const ask = useCallback((kind: HallDialog, hall: BoardLocation) => {
    setAsked({ kind, hall });
    setOpened(true);
  }, []);
  const askDisable = useCallback((hall: BoardLocation) => ask(HallDialog.enum.disable, hall), [ask]);
  const askDismiss = useCallback((hall: BoardLocation) => ask(HallDialog.enum.dismiss, hall), [ask]);
  const closeDialog = useCallback(() => setOpened(false), []);

  if (signedOut) return <Navigate to="/" replace />;

  const search = { value: query, onChange: setQuery, label: t`Search`, placeholder: t`Hall name or address` };

  return (
    <>
      <PageIntro
        eyebrow={<Trans comment="Eyebrow above the page title: the club board">The board</Trans>}
        photo={photo}
        title={
          <Trans comment="Board screen with the sports halls players can pick in ShuttleKaos">ShuttleKaos halls</Trans>
        }
        lede={<Trans>The halls players can pick in ShuttleKaos. Approve new ones and look at reports.</Trans>}
      />

      <PageToolbar>
        <Segmented label={t`Show`} options={filterOptions} value={filter} onChange={setPicked} />
        {searchable && <SearchInput {...search} visibleFrom="sm" />}
      </PageToolbar>

      <Container py={32}>
        <Stack gap="md" maw={820}>
          {searchable && <SearchInput {...search} hiddenFrom="sm" />}
          {halls.isPending && <HallListSkeleton />}
          {halls.isError && (
            <LoadError
              title={t`Couldn't load the halls`}
              error={halls.error}
              retrying={halls.isRefetching}
              onRetry={() => void halls.refetch()}
            />
          )}
          {halls.isSuccess && shown.length === 0 && (
            <Stack align="center" gap="sm" py={40} ta="center">
              <Text c="dimmed" lh={0}>
                <MapPin width={EMPTY_ICON_SIZE} height={EMPTY_ICON_SIZE} aria-hidden />
              </Text>
              <Title order={2} size="h3">
                {trimmed ? <Trans>No hall matches "{trimmed}".</Trans> : i18n._(EMPTY_TITLES[filter])}
              </Title>
              {trimmed && (
                <Button variant="light" radius="xl" onClick={() => setQuery('')}>
                  <Trans>Clear search</Trans>
                </Button>
              )}
            </Stack>
          )}
          {shown.length > 0 && <HallList halls={shown} onDisable={askDisable} onDismiss={askDismiss} />}
        </Stack>
      </Container>

      <HallDialogs opened={opened} kind={asked?.kind} hall={asked?.hall} onClose={closeDialog} />
    </>
  );
};
