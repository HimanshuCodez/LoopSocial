import { Pressable, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { Avatar } from './Media';
import { T, go } from './ui';
import { useApp } from '../providers/AppProvider';
import type { Profile } from '../types';
export function PersonRow({
  profile,
  onPress,
  right,
}: {
  profile: Profile;
  onPress?: () => void;
  right?: React.ReactNode;
}) {
  const { colors } = useApp();
  return (
    <Pressable
      onPress={onPress || (() => go(`/user/${profile.id}`))}
      style={{
        flexDirection: 'row',
        gap: 13,
        paddingVertical: 14,
        paddingHorizontal: 22,
        alignItems: 'center',
        borderBottomColor: colors.line,
        borderBottomWidth: 1,
      }}
    >
      <Avatar profile={profile} />
      <View style={{ flex: 1 }}>
        <T weight="700">{profile.display_name || profile.username}</T>
        <T muted size={12}>
          @{profile.username}
          {profile.is_private ? ' · Private' : ''}
        </T>
      </View>
      {right || <ChevronRight size={18} color={colors.muted} />}
    </Pressable>
  );
}
