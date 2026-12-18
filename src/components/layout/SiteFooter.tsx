import { Trans, useLingui } from '@lingui/react/macro';
import { Anchor, Container, Stack, Text } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { memo, useLayoutEffect, useRef, type FC } from 'react';

import { useClub, useMemberSystem } from '~/cms/siteData';
import { AddressLink, SocialLinks, ClubLogo } from '~/components/ui';
import { CLUB } from '~/data/club';
import { FooterMark, useSettings } from '~/stores/settings';

import { DARK_SCOPE } from './darkScopeProps';
import { ExperimentalMark } from './ExperimentalMark';
import { InstallLook } from './install';
import { InstallApp } from './InstallApp';
import { NAV } from './nav';
import { VariantMenu } from './VariantMenu';

import classes from './SiteFooter.module.css';

const WORDMARK = (CLUB.name.split(' ').at(0) ?? '').toLocaleUpperCase('nb');

const WORDMARK_VISIBLE = 0.66;

const WORDMARKS: ReadonlySet<FooterMark> = new Set([FooterMark.enum.wordmark, FooterMark.enum.wordmarkDots]);

const DOTS_ID = 'bk-wordmark-dots';
const DOTS_FILL = { fill: `url(#${DOTS_ID})` };
const DOT_PITCH = 7;
const DOT_RADIUS = 1.4;
const DOT_PITCH_MIN = 4;
const DOT_PITCH_PER_WIDTH = 0.0065;

const fitToInk = (svg: SVGSVGElement, text: SVGTextElement) => {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return;
  const style = getComputedStyle(text);
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const ink = context.measureText(WORDMARK);
  const left = -ink.actualBoundingBoxLeft;
  const top = -ink.actualBoundingBoxAscent;
  const width = ink.actualBoundingBoxRight - left;
  const height = ink.actualBoundingBoxDescent - top;
  svg.setAttribute('viewBox', `${left} ${top} ${width} ${height * WORDMARK_VISIBLE}`);
};

// dots keep their size on screen on wide pages and only shrink once the letters get small
const sizeDots = (svg: SVGSVGElement, pattern: SVGPatternElement) => {
  const { width } = svg.getBoundingClientRect();
  if (width <= 0) return;
  const pitch = Math.min(DOT_PITCH, Math.max(DOT_PITCH_MIN, width * DOT_PITCH_PER_WIDTH));
  pattern.setAttribute('patternTransform', `scale(${(svg.viewBox.baseVal.width * pitch) / (width * DOT_PITCH)})`);
};

const FittedWordmark: FC<{ dotted: boolean }> = ({ dotted }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const textRef = useRef<SVGTextElement>(null);
  const patternRef = useRef<SVGPatternElement>(null);

  useLayoutEffect(() => {
    const svg = svgRef.current;
    const text = textRef.current;
    if (!svg || !text) return;
    let live = true;
    const size = () => {
      if (patternRef.current) sizeDots(svg, patternRef.current);
    };
    const fit = () => {
      if (!live) return;
      fitToInk(svg, text);
      size();
    };
    fit();
    void document.fonts.ready.then(fit);
    const observer = new ResizeObserver(size);
    observer.observe(svg);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [dotted]);

  return (
    <Container size="lg" className={classes.wordmarkBox} aria-hidden>
      <svg
        ref={svgRef}
        viewBox="0 -170 1000 116"
        className={dotted ? `${classes.wordmark} ${classes.wordmarkDotted}` : classes.wordmark}
      >
        {dotted && (
          <pattern id={DOTS_ID} ref={patternRef} width={DOT_PITCH} height={DOT_PITCH} patternUnits="userSpaceOnUse">
            <circle cx={DOT_PITCH * 0.5} cy={DOT_PITCH * 0.5} r={DOT_RADIUS} className={classes.dot} />
          </pattern>
        )}
        <text ref={textRef} style={dotted ? DOTS_FILL : undefined}>
          {WORDMARK}
        </text>
      </svg>
    </Container>
  );
};

const Wordmark: FC<{ dotted: boolean }> = ({ dotted }) => {
  const font = useSettings((s) => s.font);
  return <FittedWordmark key={font} dotted={dotted} />;
};

const Decor: FC<{ mark: FooterMark }> = ({ mark }) => {
  switch (mark) {
    case FooterMark.enum.none:
      return null;
    case FooterMark.enum.outline:
      return <ClubLogo mark height={420} className={classes.outline} />;
    case FooterMark.enum.wordmark:
    case FooterMark.enum.wordmarkDots:
      return null;
    default:
      return <div className={`${classes.shuttle} ${classes[mark]}`} aria-hidden />;
  }
};

export const SiteFooter = memo(() => {
  const { i18n, t } = useLingui();
  const footerMark = useSettings((s) => s.footerMark);
  const club = useClub();
  const { accountUrl } = useMemberSystem();
  const { email } = club;

  return (
    <footer className={classes.footer} {...DARK_SCOPE}>
      <Decor mark={footerMark} />
      <Container size="lg" className={classes.grid}>
        <Stack gap={8} className={classes.brand}>
          <ClubLogo height={120} className={classes.logo} />
          <Text fw={700}>{CLUB.name}</Text>
          {club.venue && (
            <Text size="sm" c="dimmed">
              <AddressLink />
            </Text>
          )}
          {email && (
            <Text size="sm" c="dimmed">
              <Trans>
                Contact:{' '}
                <Anchor href={`mailto:${email}`} size="sm">
                  {email}
                </Anchor>
              </Trans>
            </Text>
          )}
          {club.orgNr && (
            <Text size="sm" c="dimmed">
              <Trans>Org. no. {club.orgNr}</Trans>
            </Text>
          )}
          <SocialLinks className={classes.social} />
        </Stack>

        <nav aria-label={t`Footer menu`} className={classes.links}>
          <Stack gap={6}>
            {NAV.map((item) => (
              <Anchor key={item.to} component={Link} to={item.to} size="sm" c="inherit">
                {i18n._(item.label)}
                {item.experimental && <ExperimentalMark />}
              </Anchor>
            ))}
            <Anchor component={Link} to="/medlemskap/bli-medlem" size="sm" c="inherit">
              <Trans>Join the club</Trans>
            </Anchor>
          </Stack>
        </nav>

        <Stack gap={6} className={classes.links}>
          {accountUrl && (
            <Anchor href={accountUrl} target="_blank" rel="noopener" size="sm" c="inherit">
              <Trans>My membership</Trans>
            </Anchor>
          )}
          <Anchor component={Link} to="/klubben" hash="varsling" size="sm" c="inherit">
            <Trans>Report a concern</Trans>
          </Anchor>
          <Anchor component={Link} to="/personvern" size="sm" c="inherit">
            <Trans>Privacy</Trans>
          </Anchor>
          <InstallApp look={InstallLook.enum.link} />
        </Stack>

        <Stack gap={8} className={classes.variants}>
          <Text size="sm" fw={600}>
            <Trans>Try a style</Trans>
          </Text>
          <Text size="xs" c="dimmed">
            <Trans>Switch color, shape, size, menu and width to compare design variants.</Trans>
          </Text>
          <VariantMenu />
          <Anchor component={Link} to="/studie/404" size="sm">
            <Trans>404 ideas</Trans>
          </Anchor>
        </Stack>
      </Container>
      {WORDMARKS.has(footerMark) && <Wordmark dotted={footerMark === FooterMark.enum.wordmarkDots} />}
    </footer>
  );
});
