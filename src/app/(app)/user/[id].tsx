import { useLocalSearchParams } from 'expo-router';
import { ProfileScreen } from '../../../components/ProfileScreen';
export default function User() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProfileScreen id={id} back />;
}
