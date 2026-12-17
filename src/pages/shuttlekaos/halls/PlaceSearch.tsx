import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  Anchor,
  Button,
  Group,
  Input,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useState, type FC } from 'react';

import { ArrowCounterClockwise, ArrowLeft, MagnifyingGlass, MapPin, Plus } from '~/components/ui';
import { notifyDone } from '~/pages/board/format';
import { PlacesError, useAddPlace, usePlaceSearch } from '~/shuttlekaos/halls';
import type { SessionLocation } from '~/shuttlekaos/model';
import { LocationStatus, MIN_PLACE_QUERY, PlacesProblem, type Place } from '~/shuttlekaos/places';

import { areaText, refreshLocations, sessionLocation } from '../locations';
import { HALL_KINDS, HALL_NAME_MAX, HallKind } from './labels';

import classes from '../LocationPicker.module.css';

const SEARCH_DEBOUNCE_MS = 400;
const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
const NO_PLACES: Place[] = [];

const PLACE_ERRORS: Partial<Record<PlacesProblem, MessageDescriptor>> = {
  [PlacesProblem.enum.tooMany]: msg`That's a lot of new halls for one day. Try again tomorrow.`,
  [PlacesProblem.enum.notAllowed]: msg`This place can't be used.`,
  [PlacesProblem.enum.notFound]: msg`We couldn't find that place again. Search once more.`,
};
const PLACE_FAILED = msg`The map search isn't answering. Try again.`;

const focusOnMount = (node: HTMLElement | null) => node?.focus();

const placeErrorMessage = (error: unknown) =>
  (error instanceof PlacesError ? PLACE_ERRORS[error.problem] : undefined) ?? PLACE_FAILED;

type AddProps = { place: Place; onBack: () => void; onAdded: (location: SessionLocation) => void };

const AddPlace: FC<AddProps> = ({ place, onBack, onAdded }) => {
  const { t, i18n } = useLingui();
  const [name, setName] = useState(place.name);
  const [kind, setKind] = useState<HallKind>(HallKind.enum.indoor);
  const add = useAddPlace();
  const trimmed = name.trim();
  const area = areaText(place);

  const submit = () => {
    if (!trimmed || add.isPending) return;
    add.mutate(
      { place, name: trimmed, indoor: kind === HallKind.enum.indoor },
      {
        onSuccess: (location) => {
          void refreshLocations();
          if (location.status === LocationStatus.enum.pending) {
            notifyDone(t`Added. You can use it now; others see it once the club approves it.`);
          }
          onAdded(sessionLocation(location));
        },
      },
    );
  };

  return (
    <Stack gap="sm">
      <TextInput
        size="md"
        label={t`Hall name`}
        description={t`This is the name everyone sees.`}
        maxLength={HALL_NAME_MAX}
        value={name}
        autoComplete="off"
        error={trimmed ? null : t`Give the hall a name.`}
        onChange={(e) => setName(e.currentTarget.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
      />
      <Input.Wrapper label={t`Where do you play there?`}>
        <SegmentedControl
          fullWidth
          value={kind}
          data={HallKind.options.map((value) => ({ value, label: i18n._(HALL_KINDS[value]) }))}
          onChange={(value) => setKind(HallKind.parse(value))}
        />
      </Input.Wrapper>
      <div className={classes.place}>
        <MapPin className={classes.rowIcon} aria-hidden />
        <span className={classes.placeText}>
          {place.address && <span>{place.address}</span>}
          <span className={classes.placeArea}>{area}</span>
        </span>
      </div>
      {add.isError && (
        <Text size="sm" c="red" role="alert">
          {i18n._(placeErrorMessage(add.error))}
        </Text>
      )}
      <Group justify="flex-end">
        <Button variant="default" disabled={add.isPending} onClick={onBack}>
          <Trans comment="Button: go back to the search results">Back</Trans>
        </Button>
        <Button ref={focusOnMount} leftSection={<Plus />} loading={add.isPending} disabled={!trimmed} onClick={submit}>
          <Trans>Add this hall</Trans>
        </Button>
      </Group>
    </Stack>
  );
};

type Props = { onBack: () => void; onAdded: (location: SessionLocation) => void };

export const PlaceSearch: FC<Props> = ({ onBack, onAdded }) => {
  const { t, i18n } = useLingui();
  const [query, setQuery] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const trimmed = query.trim();
  const [term] = useDebouncedValue(trimmed, SEARCH_DEBOUNCE_MS);
  const search = usePlaceSearch(term);
  const places = search.data ?? NO_PLACES;
  const tooShort = trimmed.length < MIN_PLACE_QUERY;
  const settled = term === trimmed;
  const busy = !tooShort && (!settled || search.isFetching);

  if (place) return <AddPlace place={place} onBack={() => setPlace(null)} onAdded={onAdded} />;

  return (
    <Stack gap="sm">
      <Button variant="subtle" size="compact-sm" leftSection={<ArrowLeft />} className={classes.back} onClick={onBack}>
        <Trans>Back to the list</Trans>
      </Button>
      <TextInput
        size="md"
        aria-label={t`Search the map`}
        placeholder={t`Hall name or street address`}
        leftSection={<MagnifyingGlass />}
        rightSection={busy && <Loader size="xs" />}
        value={query}
        autoComplete="off"
        ref={focusOnMount}
        onChange={(e) => setQuery(e.currentTarget.value)}
      />
      {tooShort && (
        <Text size="sm" c="dimmed">
          <Trans>Type at least {MIN_PLACE_QUERY} letters to search.</Trans>
        </Text>
      )}
      {!tooShort && settled && search.isError && (
        <Group gap="xs">
          <Text size="sm" c="red" role="alert">
            {i18n._(placeErrorMessage(search.error))}
          </Text>
          <Button
            size="compact-sm"
            variant="light"
            color="red"
            leftSection={<ArrowCounterClockwise />}
            loading={search.isRefetching}
            onClick={() => void search.refetch()}
          >
            <Trans>Try again</Trans>
          </Button>
        </Group>
      )}
      {!tooShort && places.length > 0 && (
        <ul className={classes.list}>
          {places.map((found) => (
            <li key={found.osmId}>
              <UnstyledButton className={classes.row} onClick={() => setPlace(found)}>
                <MapPin className={classes.rowIcon} aria-hidden />
                <span className={classes.rowText}>
                  <span className={classes.rowName}>{found.name}</span>
                  {found.address && <span className={classes.rowAddress}>{found.address}</span>}
                  <span className={classes.rowAddress}>{areaText(found)}</span>
                </span>
              </UnstyledButton>
            </li>
          ))}
        </ul>
      )}
      {!tooShort && settled && search.isSuccess && places.length === 0 && (
        <Text size="sm" c="dimmed">
          <Trans>No places found. Try the street address.</Trans>
        </Text>
      )}
      <Text size="xs" c="dimmed">
        <Anchor
          href={OSM_COPYRIGHT_URL}
          target="_blank"
          rel="noopener noreferrer"
          inherit
          c="dimmed"
          underline="always"
        >
          <Trans comment="Credit line under the place search. OpenStreetMap is a name">Search by OpenStreetMap</Trans>
        </Anchor>
      </Text>
    </Stack>
  );
};
