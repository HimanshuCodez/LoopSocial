import { useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { completeAuthLink } from '../../lib/authLink';
import { ErrorBox, Loading, Page, replace } from '../../components/ui';
export default function Callback() {
  const url = Linking.useURL();
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (url)
      void completeAuthLink(url)
        .then(() => replace('/edit-profile'))
        .catch(setError);
  }, [url]);
  return (
    <Page title="Verifying your email">
      {error ? <ErrorBox error={error} retry={() => replace('/auth')} /> : <Loading />}
    </Page>
  );
}
