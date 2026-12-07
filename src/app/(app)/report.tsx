import { useState } from 'react';
import { useLocalSearchParams, router } from 'expo-router';
import { useAction } from '../../hooks/data';
import { Button, Field, Page, T, useTask } from '../../components/ui';
export default function Report() {
  const { id, type } = useLocalSearchParams<{ id: string; type: string }>();
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const action = useAction();
  const { run, busy } = useTask();
  return (
    <Page title={sent ? 'Thank you for speaking up.' : 'Help keep this a good place.'} back scroll>
      {sent ? (
        <>
          <T>Your report has been submitted for review.</T>
          <Button title="Done" onPress={() => router.back()} />
        </>
      ) : (
        <>
          <T muted>Tell us what happened. Your report is private.</T>
          <Field
            label="Reason for reporting"
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={1000}
            style={{ minHeight: 150 }}
          />
          <Button
            title="Submit report"
            disabled={reason.trim().length < 3}
            loading={busy}
            onPress={() =>
              void run(async () => {
                await action.mutateAsync({
                  name: 'report',
                  p_type: type,
                  p_target: id,
                  p_reason: reason,
                });
                setSent(true);
              })
            }
          />
        </>
      )}
    </Page>
  );
}
