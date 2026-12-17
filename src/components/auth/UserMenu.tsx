import { Trans, useLingui } from '@lingui/react/macro';
import {
  ActionIcon,
  Alert,
  Avatar,
  Button,
  Divider,
  Group,
  Indicator,
  Skeleton,
  Stack,
  Text,
  VisuallyHidden,
  type FloatingPosition,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useState, type FC } from 'react';

import { useMemberSystem } from '~/cms/siteData';
import { NotificationSettings } from '~/components/notifications/NotificationSettings';
import {
  ArrowCounterClockwise,
  ArrowUpRight,
  FolderSimpleLock,
  IdentificationCard,
  PencilSimple,
  ResponsivePanel,
  SignIn,
  SignOut,
  User as UserIcon,
  UserPlus,
  Warning,
} from '~/components/ui';
import { useUnreadCount } from '~/notifications/queries';
import { useFriends } from '~/shuttlekaos/social';
import { useUi } from '~/stores/ui';
import { getSupabase } from '~/supabase/client';

import { AVATAR_IMAGE_PROPS, loadAvatarCropper } from './avatar';
import { authErrorMessage } from './errors';
import { useAuthReady, useIsAdmin, useProfile, useSessionEmail, useSessionUserId } from './hooks';
import { loadNameModal } from './name';
import { ProfileCard } from './ProfileCard';
import { loadFriendsModal, selectIncomingCount } from './shuttlekaos/friends';
import { ShuttleKaosSection } from './shuttlekaos/ShuttleKaosSection';

import classes from './UserMenu.module.css';

const AvatarCropper = lazy(loadAvatarCropper);
const NameModal = lazy(loadNameModal);
const FriendsModal = lazy(loadFriendsModal);

const EDITOR_PARAMS = { _splat: '' };
const PANEL_WIDTH = 340;

const signOut = async () => {
  const supabase = await getSupabase();
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
};

const LoggedOut: FC<{ close: () => void }> = ({ close }) => {
  const openLogin = useUi((s) => s.openLogin);
  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        <Trans>Log in to sign up for volunteer shifts. Board members can edit the site.</Trans>
      </Text>
      <Button
        leftSection={<SignIn />}
        onClick={() => {
          close();
          openLogin();
        }}
      >
        <Trans>Log in</Trans>
      </Button>
      <Button component={Link} to="/medlemskap/bli-medlem" variant="default" leftSection={<UserPlus />} onClick={close}>
        <Trans>Join the club</Trans>
      </Button>
    </Stack>
  );
};

type LoggedInProps = {
  close: () => void;
  onPickPhoto: (file: File) => void;
  onEditName: () => void;
  onOpenFriends: () => void;
};

const LoggedIn: FC<LoggedInProps> = ({ close, onPickPhoto, onEditName, onOpenFriends }) => {
  const { i18n } = useLingui();
  const email = useSessionEmail();
  const profile = useProfile();
  const isAdmin = useIsAdmin();
  const logout = useMutation({ mutationFn: signOut, onSuccess: close });
  const { accountUrl, adminUrl } = useMemberSystem();
  const user = profile.data;

  return (
    <Stack gap="sm">
      {user && (
        <ProfileCard
          user={user}
          onPickPhoto={(file) => {
            close();
            onPickPhoto(file);
          }}
          onEditName={() => {
            close();
            onEditName();
          }}
        />
      )}
      {accountUrl && (
        <Button
          component="a"
          href={accountUrl}
          target="_blank"
          rel="noopener"
          variant="default"
          leftSection={<IdentificationCard />}
          rightSection={<ArrowUpRight />}
          onClick={close}
        >
          <Trans>My membership</Trans>
        </Button>
      )}
      {user && (
        <>
          <Divider />
          <ShuttleKaosSection
            close={close}
            onOpenFriends={() => {
              close();
              onOpenFriends();
            }}
          />
          <Divider />
          <NotificationSettings />
        </>
      )}
      {profile.isPending && (
        <Group gap="sm" wrap="nowrap" aria-busy>
          <Skeleton circle height={56} />
          <Stack gap={6} flex={1}>
            <Skeleton height={12} width="60%" />
            <Skeleton height={10} width="80%" />
          </Stack>
        </Group>
      )}
      {profile.isError && (
        <>
          <Alert color="red" variant="light" icon={<Warning />}>
            <Trans>Logged in as {email}, but your profile didn't load.</Trans>
          </Alert>
          <Button
            variant="default"
            leftSection={<ArrowCounterClockwise />}
            loading={profile.isFetching}
            onClick={() => void profile.refetch()}
          >
            <Trans>Try again</Trans>
          </Button>
        </>
      )}
      {isAdmin && (
        <>
          <Divider />
          <Button
            variant="light"
            leftSection={<PencilSimple />}
            rightSection={<ArrowUpRight />}
            onClick={close}
            renderRoot={(props) => (
              <Link {...props} to="/admin/$" params={EDITOR_PARAMS} target="_blank" rel="noopener" />
            )}
          >
            <Trans>Edit site content</Trans>
          </Button>
          <Text size="xs" c="dimmed">
            <Trans>The editor has its own login.</Trans>
          </Text>
          {adminUrl && (
            <>
              <Button
                component="a"
                href={adminUrl}
                target="_blank"
                rel="noopener"
                variant="light"
                leftSection={<IdentificationCard />}
                rightSection={<ArrowUpRight />}
                onClick={close}
              >
                <Trans>Member admin</Trans>
              </Button>
              <Text size="xs" c="dimmed">
                <Trans>Memberships and payments live in the club's member system. It has its own login.</Trans>
              </Text>
            </>
          )}
          <Button
            variant="default"
            leftSection={<FolderSimpleLock />}
            onClick={close}
            renderRoot={(props) => <Link {...props} to="/styret" />}
          >
            <Trans>Board pages</Trans>
          </Button>
        </>
      )}
      <Divider />
      {logout.isError && (
        <Text size="sm" c="red">
          {i18n._(authErrorMessage(logout.error))}
        </Text>
      )}
      <Button
        variant="subtle"
        color="red"
        leftSection={<SignOut />}
        loading={logout.isPending}
        onClick={() => logout.mutate()}
      >
        <Trans>Log out</Trans>
      </Button>
    </Stack>
  );
};

export const AccountButton: FC<{ position?: FloatingPosition }> = ({ position }) => {
  const { t } = useLingui();
  const ready = useAuthReady();
  const userId = useSessionUserId();
  const email = useSessionEmail();
  const profile = useProfile();
  const unread = useUnreadCount();
  const friendRequests = useFriends({ select: selectIncomingCount }).data ?? 0;
  const hasNews = unread > 0 || friendRequests > 0;
  const name = profile.data?.name;
  const labelParts = [name ? t`Account menu for ${name}` : t`Account`];
  if (hasNews) labelParts.push(t`something new in ShuttleKaos`);
  const label = labelParts.join(', ');
  const [photo, setPhoto] = useState<File | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [friendsOpened, friendsModal] = useDisclosure(false);

  return (
    <>
      <ResponsivePanel
        width={PANEL_WIDTH}
        title={userId ? <Trans>Your account</Trans> : <Trans>Account</Trans>}
        closeLabel={t`Close account menu`}
        position={position}
        renderTarget={(props) =>
          userId ? (
            <ActionIcon
              variant="subtle"
              size="lg"
              radius="xl"
              loading={profile.isLoading}
              className={classes.account}
              {...props}
            >
              <VisuallyHidden>{label}</VisuallyHidden>
              <Indicator disabled={!hasNews} size={12} offset={2} color="blue" withBorder aria-hidden>
                <Avatar
                  src={profile.data?.avatarUrl}
                  name={name ?? email}
                  color="initials"
                  size={34}
                  imageProps={AVATAR_IMAGE_PROPS}
                />
              </Indicator>
            </ActionIcon>
          ) : (
            <ActionIcon variant="default" size="lg" radius="md" aria-label={label} loading={!ready} {...props}>
              <UserIcon />
            </ActionIcon>
          )
        }
      >
        {({ close }) =>
          userId ? (
            <LoggedIn
              close={close}
              onPickPhoto={setPhoto}
              onEditName={() => setEditingName(true)}
              onOpenFriends={friendsModal.open}
            />
          ) : (
            <LoggedOut close={close} />
          )
        }
      </ResponsivePanel>
      {photo && (
        <Suspense fallback={null}>
          <AvatarCropper file={photo} onClose={() => setPhoto(null)} />
        </Suspense>
      )}
      {editingName && profile.data && (
        <Suspense fallback={null}>
          <NameModal user={profile.data} onClose={() => setEditingName(false)} />
        </Suspense>
      )}
      {friendsOpened && userId && (
        <Suspense fallback={null}>
          <FriendsModal onClose={friendsModal.close} />
        </Suspense>
      )}
    </>
  );
};
