import type { FC, ReactNode } from 'react';

import classes from './StickyFooter.module.css';

export const StickyFooter: FC<{ children: ReactNode }> = ({ children }) => (
  <div className={classes.footer}>{children}</div>
);
