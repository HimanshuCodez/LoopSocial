import { Redirect, Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useApp } from '../../providers/AppProvider';
import { Loading, Page } from '../../components/ui';
export default function AuthenticatedLayout() {
  const { session, loading } = useApp();
  const path = usePathname();
  useEffect(() => {
    if (!session && path !== '/') void AsyncStorage.setItem('pending-route', path);
  }, [session, path]);
  if (loading)
    return (
      <Page>
        <Loading />
      </Page>
    );
  if (!session) return <Redirect href="/auth" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
