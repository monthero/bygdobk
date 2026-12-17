import { msg } from '@lingui/core/macro';

import { ShuttleKaosError } from '~/shuttlekaos/queries';
import type { Friends } from '~/shuttlekaos/social';
import { ShuttleKaosProblem } from '~/shuttlekaos/store';

const TOO_MANY = msg`That's a lot of friend requests for one day. Try again tomorrow.`;
const FAILED = msg`That didn't work. Try again.`;

export const friendErrorMessage = (error: unknown) =>
  error instanceof ShuttleKaosError && error.problem === ShuttleKaosProblem.enum.tooMany ? TOO_MANY : FAILED;

export const selectFriendCount = (friends: Friends) => friends.friends.length;

export const selectIncomingCount = (friends: Friends) => friends.incoming.length;

export const loadFriendsModal = () => import('./FriendsModal');
