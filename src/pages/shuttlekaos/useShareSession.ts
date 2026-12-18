import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';

import { notifyDone, notifyFailed } from '~/pages/board/format';

import { sessionUrl } from './labels';

export const CAN_SHARE = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

const LIVE = {
  label: msg`Share the live scores`,
  copied: msg`Link copied. Anyone with it can follow along.`,
};

const RESULTS = {
  label: msg`Share the results`,
  copied: msg`Link copied. Anyone with it can see the results.`,
};

export const useShareSession = (finished = false) => {
  const { t, i18n } = useLingui();
  const text = finished ? RESULTS : LIVE;
  const share = (code: string, title: string) => {
    const url = sessionUrl(code);
    if (CAN_SHARE) {
      void navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    navigator.clipboard.writeText(url).then(
      () => notifyDone(i18n._(text.copied)),
      () => notifyFailed(t`Could not copy the link`),
    );
  };
  return { share, label: i18n._(text.label) };
};
