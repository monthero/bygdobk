import { useLingui } from '@lingui/react/macro';
import { ActionIcon, Container, Text, Title } from '@mantine/core';
import { Link, useCanGoBack, useRouter } from '@tanstack/react-router';
import type { FC, ReactNode } from 'react';

import { ArrowLeft } from '~/components/ui';

import classes from './BrandHeader.module.css';

export const Wordmark: FC = () => (
  <>
    Shuttle<span className={classes.kaos}>Kaos</span>
  </>
);

export const BackButton: FC<{ size?: number; previous?: boolean }> = ({ size = 44, previous }) => {
  const { t } = useLingui();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const toPrevious = previous && canGoBack;
  return (
    <ActionIcon
      variant="default"
      radius="xl"
      size={size}
      aria-label={toPrevious ? t`Back` : t`Back to ShuttleKaos`}
      renderRoot={(props) => <Link {...props} to="/shuttlekaos" />}
      onClick={(event) => {
        if (!toPrevious) return;
        event.preventDefault();
        router.history.back();
      }}
    >
      <ArrowLeft />
    </ActionIcon>
  );
};

type Props = {
  title: ReactNode;
  eyebrow?: ReactNode;
  back?: boolean | 'previous';
  media?: ReactNode;
  actions?: ReactNode;
};

export const BrandHeader: FC<Props> = ({ title, eyebrow, back, media, actions }) => {
  return (
    <header className={classes.header} data-compact>
      <Container className={classes.inner}>
        <div className={classes.row}>
          {back && <BackButton previous={back === 'previous'} />}
          {media}
          <div className={classes.text}>
            <Text className={classes.eyebrow}>{eyebrow ?? <Wordmark />}</Text>
            <Title order={1} className={classes.title}>
              {title}
            </Title>
          </div>
        </div>
        {actions && <div className={classes.actions}>{actions}</div>}
      </Container>
    </header>
  );
};
