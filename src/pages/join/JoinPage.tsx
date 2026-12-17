import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  Alert,
  Button,
  Container,
  Group,
  Paper,
  Radio,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { getRouteApi, Link } from '@tanstack/react-router';
import { useMemo, type FC, type ReactNode } from 'react';

import { useSiteContent, type Plan } from '~/cms/content';
import { useGroups, useMemberSystem, useSitePhoto } from '~/cms/siteData';
import { PageIntro } from '~/components/styles';
import { groupTimes } from '~/components/styles/court/schedule';
import { GroupStatusBadge } from '~/components/training';
import { ArrowUpRight, Clock, EnvelopeSimple, User, UsersThree } from '~/components/ui';
import { GROUP_SLUGS, GroupStatus, PriceKind } from '~/data/club';
import { contactLink, ContactTopic } from '~/data/contact';
import { PhotoSlot } from '~/data/photos';
import { usePageMetaTitle } from '~/hooks/usePageTitle';
import { useSeasons } from '~/hooks/useSeasons';
import { seasonTraining, weeklySessions } from '~/utils/training';

import { fitsJoiner, groupOfPlan, Joiner, joinerOfPlan, kr, planForGroup, planTotal } from './offers';

import classes from './JoinPage.module.css';

const route = getRouteApi('/medlemskap/bli-medlem');

const QUESTION_CLASS_NAMES = { label: classes.question };

const JOINER_OPTIONS: Record<Joiner, { label: MessageDescriptor; hint: MessageDescriptor; icon: ReactNode }> = {
  [Joiner.enum.me]: { label: msg`Me`, hint: msg`I want to play`, icon: <User /> },
  [Joiner.enum.child]: { label: msg`My child`, hint: msg`I’m the parent`, icon: <UsersThree /> },
};

const DEFAULT_CONTACT = contactLink(ContactTopic.enum.membership);

const PriceAmount: FC<{ plan: Plan }> = ({ plan }) =>
  plan.kind === PriceKind.enum.dropin && plan.perVisit ? (
    <Trans>
      {kr(plan.membership)} + {kr(plan.perVisit)} per visit
    </Trans>
  ) : (
    kr(planTotal(plan))
  );

export const JoinPage: FC = () => {
  const { i18n, t } = useLingui();
  usePageMetaTitle('/medlemskap/bli-medlem');
  const photo = useSitePhoto(PhotoSlot.enum.join);
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { plans, events } = useSiteContent();
  const groups = useGroups();
  const { current } = useSeasons();
  const { signupUrl } = useMemberSystem();
  const sessions = useMemo(() => weeklySessions(seasonTraining(events, current)), [events, current]);

  const picked = plans.find((p) => p.id === search.pris) ?? planForGroup(plans, GROUP_SLUGS.fromSlug(search.gruppe));
  const joiner = search.for ?? joinerOfPlan(picked);
  const options = plans.filter((p) => fitsJoiner(p, joiner));
  const groupInfoOf = (p: Plan) => {
    const group = groupOfPlan(p);
    return group && groups[group];
  };
  const isFull = (p: Plan) => groupInfoOf(p)?.status === GroupStatus.enum.full;
  const plan = picked && fitsJoiner(picked, joiner) && !isFull(picked) ? picked : undefined;
  const planGroup = plan && groupInfoOf(plan);
  const waitlist = planGroup?.status === GroupStatus.enum.waitlist ? planGroup : undefined;
  const child = joiner === Joiner.enum.child;

  const pickJoiner = (value: string) => {
    const next = Joiner.safeParse(value).data;
    const keep = plan && fitsJoiner(plan, next);
    void navigate({
      search: (prev) => ({ ...prev, for: next, ...(!keep && { pris: undefined, gruppe: undefined }) }),
      replace: true,
      resetScroll: false,
    });
  };
  const pickPlan = (id: string) => {
    const next = plans.find((p) => p.id === id);
    void navigate({
      search: (prev) => ({ ...prev, pris: id, gruppe: undefined, for: joiner ?? joinerOfPlan(next) }),
      replace: true,
      resetScroll: false,
    });
  };

  const ready = plan && joiner;
  let handoff: ReactNode;
  if (!signupUrl) {
    handoff = (
      <Button
        size="md"
        leftSection={<EnvelopeSimple />}
        className={classes.go}
        renderRoot={(props) => <Link {...props} {...DEFAULT_CONTACT} />}
      >
        <Trans>Contact the board</Trans>
      </Button>
    );
  } else if (ready) {
    handoff = (
      <Button
        component="a"
        href={signupUrl}
        target="_blank"
        rel="noopener"
        size="md"
        rightSection={<ArrowUpRight />}
        className={classes.go}
      >
        <Trans>Continue to sign-up</Trans>
      </Button>
    );
  } else {
    handoff = (
      <Button size="md" rightSection={<ArrowUpRight />} disabled className={classes.go}>
        <Trans>Continue to sign-up</Trans>
      </Button>
    );
  }

  return (
    <>
      <PageIntro
        photo={photo}
        eyebrow={<Trans>Season {current.label}</Trans>}
        title={<Trans>Join Bygdø Badmintonklubb</Trans>}
        lede={<Trans>Find the plan that fits you, then sign up in the club's member system.</Trans>}
      />
      <Container size="md" py={40}>
        <Stack gap="xl">
          <Radio.Group
            label={t`Who is joining?`}
            classNames={QUESTION_CLASS_NAMES}
            value={joiner ?? null}
            onChange={pickJoiner}
          >
            <SimpleGrid cols={2} spacing="md" mt="xs">
              {Joiner.options.map((option) => {
                const { label, hint, icon } = JOINER_OPTIONS[option];
                return (
                  <Radio.Card key={option} value={option} radius="md" p="md" className={classes.option}>
                    <Group wrap="nowrap" gap="sm">
                      <Radio.Indicator />
                      <ThemeIcon variant="light" size={36} radius="md" visibleFrom="xs">
                        {icon}
                      </ThemeIcon>
                      <Stack gap={0}>
                        <Text fw={700}>{i18n._(label)}</Text>
                        <Text size="sm" c="dimmed">
                          {i18n._(hint)}
                        </Text>
                      </Stack>
                    </Group>
                  </Radio.Card>
                );
              })}
            </SimpleGrid>
          </Radio.Group>

          {options.length > 0 && (
            <Radio.Group
              label={t`Choose a membership`}
              classNames={QUESTION_CLASS_NAMES}
              value={plan?.id ?? null}
              onChange={pickPlan}
            >
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md" mt="xs">
                {options.map((p) => {
                  const group = groupOfPlan(p);
                  const info = group && groups[group];
                  return (
                    <Radio.Card
                      key={p.id}
                      value={p.id}
                      radius="md"
                      p="md"
                      className={classes.option}
                      disabled={info?.status === GroupStatus.enum.full}
                    >
                      <Group wrap="nowrap" align="flex-start">
                        <Radio.Indicator />
                        <Stack gap={2}>
                          <Text fw={700}>{p.name}</Text>
                          <Text size="sm">{p.note}</Text>
                          {group && (
                            <Text size="sm" c="dimmed" className="tabular">
                              {groupTimes(group, sessions).join(' · ')}
                            </Text>
                          )}
                          <Text fw={600} mt={4} className="tabular">
                            <PriceAmount plan={p} />
                          </Text>
                          {info && info.status !== GroupStatus.enum.open && (
                            <Stack gap={4} align="flex-start" mt={4}>
                              <GroupStatusBadge status={info.status} />
                              {info.statusNote && (
                                <Text size="sm" c="dimmed">
                                  {info.statusNote}
                                </Text>
                              )}
                            </Stack>
                          )}
                        </Stack>
                      </Group>
                    </Radio.Card>
                  );
                })}
              </SimpleGrid>
            </Radio.Group>
          )}

          <Paper withBorder radius="lg" p="lg" className={classes.handoff} data-picked={plan ? true : undefined}>
            <Stack gap="md">
              {plan ? (
                <div>
                  <Text size="xs" fw={700} tt="uppercase" c="dimmed">
                    <Trans>Your pick</Trans>
                  </Text>
                  <Group justify="space-between" align="baseline" gap="xs">
                    <Title order={3}>{plan.name}</Title>
                    <Text fw={700} size="lg" className="tabular">
                      <PriceAmount plan={plan} />
                    </Text>
                  </Group>
                  <Text size="sm" c="dimmed">
                    <Trans>The board applies any discounts after you sign up.</Trans>
                  </Text>
                  {waitlist && (
                    <Alert color="yellow" variant="light" icon={<Clock />} mt="sm">
                      <Text size="sm">
                        <Trans>This group has a waiting list. The board lets you know when there is a spot.</Trans>
                      </Text>
                      {waitlist.statusNote && (
                        <Text size="sm" c="dimmed" mt={4}>
                          {waitlist.statusNote}
                        </Text>
                      )}
                    </Alert>
                  )}
                </div>
              ) : (
                <Text c="dimmed">
                  <Trans>Pick a plan above to see the price.</Trans>
                </Text>
              )}
              {plan && !joiner && (
                <Text c="dimmed">
                  <Trans>Pick who is joining above.</Trans>
                </Text>
              )}
              {child && <Text>{t`Parents sign up children under 18.`}</Text>}
              {plan && signupUrl && (
                <Text size="sm">
                  <Trans>Pick the same membership there.</Trans>
                </Text>
              )}
              {handoff}
            </Stack>
          </Paper>
        </Stack>
      </Container>
    </>
  );
};
