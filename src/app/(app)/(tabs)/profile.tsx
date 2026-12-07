import { ProfileScreen } from '../../../components/ProfileScreen';
import { useApp } from '../../../providers/AppProvider';
export default function Profile() {
  const { session } = useApp();
  return <ProfileScreen id={session!.user.id} />;
}
