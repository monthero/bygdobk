import { Trans, useLingui } from '@lingui/react/macro';
import { Anchor, Button, Text, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import type { FC, ReactNode } from 'react';

import { useClub } from '~/cms/siteData';
import { SITE_NAME } from '~/components/seo/pageMeta';
import { ArrowUpRight, EnvelopeSimple, Gift, Globe } from '~/components/ui';

import { BRAND } from '../labels';
import { useKaosTitle } from '../useKaosTitle';
import { HowItWorks } from './HowItWorks';
import { PageHead } from './PageHead';

import classes from './AboutPage.module.css';

const Tile: FC<{ icon: ReactNode; title: ReactNode; children: ReactNode }> = ({ icon, title, children }) => (
  <section className={classes.tile}>
    <span className={classes.icon} aria-hidden>
      {icon}
    </span>
    <Title order={2} className={classes.title}>
      {title}
    </Title>
    <Text className={classes.text}>{children}</Text>
  </section>
);

export const AboutPage: FC = () => {
  const { t } = useLingui();
  const { email } = useClub();
  useKaosTitle(t({ message: 'About', comment: 'Browser tab title for the page that explains what ShuttleKaos is' }));

  return (
    <>
      <PageHead
        eyebrow={<Trans comment="Small label above the title of the About page">About {BRAND}</Trans>}
        title={<Trans comment="Title of the ShuttleKaos About page. Playful, short">More people on court</Trans>}
        sub={
          <Trans comment="ShuttleKaos About page: one line that says what the app does for a badminton session">
            {BRAND} mixes the teams, picks the matches and keeps the score. You just play.
          </Trans>
        }
      />

      <div className={classes.tiles}>
        <Tile icon={<Globe />} title={<Trans>From one club to all of them</Trans>}>
          <Trans comment="ShuttleKaos About page. Says who made it and that anyone, anywhere can use it">
            Made at {SITE_NAME} in Oslo. Use it in your hall, your school gym or your garden. Any club, no club, any
            country.
          </Trans>
        </Tile>
        <Tile
          icon={<Gift />}
          title={<Trans comment="ShuttleKaos About page: the app costs nothing">Free to use</Trans>}
        >
          <Trans comment="ShuttleKaos About page. The app is free, but sports halls can charge or have rules of their own">
            {BRAND} costs nothing. Halls have their own prices and rules.
          </Trans>
        </Tile>
      </div>

      <HowItWorks />

      <section className={classes.contact}>
        <div className={classes.contactText}>
          <Title order={2} className={classes.title}>
            <Trans comment="ShuttleKaos About page: heading above the contact links">Something missing?</Trans>
          </Title>
          <Text className={classes.text}>
            <Trans>Tell us what would make your sessions better, or what broke.</Trans>
          </Text>
        </div>
        <div className={classes.actions}>
          {email && (
            <Button
              component="a"
              href={`mailto:${email}`}
              variant="default"
              radius="xl"
              leftSection={<EnvelopeSimple />}
            >
              <Trans comment="Button that opens an email to the club">Write to us</Trans>
            </Button>
          )}
          <Anchor component={Link} to="/" size="sm" fw={700} className={classes.club}>
            {SITE_NAME}
            <ArrowUpRight aria-hidden />
          </Anchor>
          <Anchor component={Link} to="/personvern" size="sm" fw={700} className={classes.club}>
            <Trans>Privacy</Trans>
          </Anchor>
        </div>
      </section>
    </>
  );
};
