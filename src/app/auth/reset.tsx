import { useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { completeAuthLink } from '../../lib/authLink';
import { supabase } from '../../lib/supabase';
import { Button, ErrorBox, Field, Page, T, replace, useTask } from '../../components/ui';
export default function Reset() {
  const url = Linking.useURL();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [ready, setReady] = useState(false);
  const { run, busy } = useTask();
  useEffect(() => {
    if (url)
      void completeAuthLink(url)
        .then(() => setReady(true))
        .catch(setError);
  }, [url]);
  return (
    <Page title="New password" scroll avoidKeyboard>
      <T>Choose a password with at least 10 characters.</T>
      {error ? <ErrorBox error={error} /> : null}
      <Field label="New password" secureTextEntry value={password} onChangeText={setPassword} />
      <Button
        title="Save password"
        loading={busy}
        disabled={!ready || password.length < 10}
        onPress={() =>
          void run(async () => {
            const { error: failure } = await supabase.auth.updateUser({ password });
            if (failure) throw failure;
            replace('/');
          })
        }
      />
    </Page>
  );
}
